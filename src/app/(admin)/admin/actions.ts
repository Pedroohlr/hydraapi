"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirAdmin } from "@/lib/guarda";
import { creditar, debitar } from "@/lib/carteira";
import { CHAVES_CONFIG, gravarConfig, paraCentavos } from "@/lib/precos";
import { ehServidor, SERVIDORES } from "@/lib/dominio";
import { listarServicos, mensagemDeErro } from "@/lib/meusms";
import { fecharTicket, reabrirTicket, responderTicket } from "@/lib/suporte";

export type Resultado = { ok: true; mensagem: string } | { ok: false; erro: string };

/* --------------------------------------------------------------------- proxy */

/**
 * Custo por GB do proxy residencial. Diferente do número, o Webshare não tem
 * catálogo com preço ao vivo — é um valor que o admin configura olhando o
 * próprio plano contratado lá, guardado em `custoManualCentavos`.
 */
export async function salvarCustoProxy(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  await exigirAdmin();

  const custoCentavos = paraCentavos(String(formData.get("custoPorGb") ?? ""));
  if (custoCentavos === null || custoCentavos <= 0) {
    return { ok: false, erro: "Custo por GB inválido." };
  }

  // `servidor: null` não casa em @@unique pelo upsert do Prisma (mesma
  // ressalva de salvarRegraPreco), então a regra é tratada à mão.
  const existente = await prisma.precoServico.findFirst({
    where: { tipo: "PROXY", produto: "residential", servidor: null },
  });
  if (existente) {
    await prisma.precoServico.update({
      where: { id: existente.id },
      data: { custoManualCentavos: custoCentavos, ativo: true },
    });
  } else {
    await prisma.precoServico.create({
      data: {
        tipo: "PROXY",
        produto: "residential",
        servidor: null,
        custoManualCentavos: custoCentavos,
        ativo: true,
      },
    });
  }

  revalidatePath("/admin/config");
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: "Custo do proxy salvo." };
}

/* ------------------------------------------------------------------ preços */

const esquemaRegra = z.object({
  produto: z.string().trim().min(1, "Informe o serviço."),
  // "" = regra geral do produto, válida para todos os servidores.
  servidor: z.string().trim(),
  modo: z.enum(["markup", "fixo"]),
  valor: z.string().trim(),
  minimo: z.string().trim().optional(),
  ativo: z.string().optional(),
});

export async function salvarRegraPreco(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  await exigirAdmin();

  const parse = esquemaRegra.safeParse({
    produto: formData.get("produto"),
    servidor: formData.get("servidor") ?? "",
    modo: formData.get("modo"),
    valor: formData.get("valor"),
    minimo: formData.get("minimo") ?? "",
    ativo: formData.get("ativo") ?? undefined,
  });
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };

  const { produto, modo, valor, minimo } = parse.data;

  let servidor: number | null = null;
  if (parse.data.servidor !== "") {
    const n = Number(parse.data.servidor);
    if (!ehServidor(n)) return { ok: false, erro: "Servidor inválido." };
    servidor = n;
  }

  let markupPct: number | null = null;
  let precoFixoCentavos: number | null = null;

  if (modo === "markup") {
    const pct = Number(valor.replace(",", "."));
    if (!Number.isFinite(pct)) return { ok: false, erro: "Markup inválido." };
    if (pct < 0) return { ok: false, erro: "Markup não pode ser negativo." };
    if (pct > 9999) return { ok: false, erro: "Markup absurdo — confira o valor." };
    markupPct = pct;
  } else {
    const centavos = paraCentavos(valor);
    if (centavos === null || centavos <= 0) return { ok: false, erro: "Preço fixo inválido." };
    precoFixoCentavos = centavos;
  }

  const minimoCentavos = minimo ? paraCentavos(minimo) : null;

  const dados = {
    markupPct,
    precoFixoCentavos,
    minimoCentavos: minimoCentavos && minimoCentavos > 0 ? minimoCentavos : null,
    ativo: parse.data.ativo === "on" || parse.data.ativo === "true",
  };

  // `servidor: null` não casa em @@unique pelo upsert do Prisma, então a
  // regra geral é tratada à mão.
  if (servidor === null) {
    const existente = await prisma.precoServico.findFirst({
      where: { tipo: "NUMERO_VIRTUAL", produto, servidor: null },
    });
    if (existente) {
      await prisma.precoServico.update({ where: { id: existente.id }, data: dados });
    } else {
      await prisma.precoServico.create({ data: { tipo: "NUMERO_VIRTUAL", produto, servidor: null, ...dados } });
    }
  } else {
    await prisma.precoServico.upsert({
      where: { tipo_produto_servidor: { tipo: "NUMERO_VIRTUAL", produto, servidor } },
      create: { tipo: "NUMERO_VIRTUAL", produto, servidor, ...dados },
      update: dados,
    });
  }

  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
  return {
    ok: true,
    mensagem: `Preço de ${produto}${servidor ? ` (servidor ${servidor})` : ""} salvo.`,
  };
}

/**
 * Cria uma regra geral (markup padrão, todos os servidores) pra todo produto
 * do catálogo do fornecedor que ainda não tem NENHUMA regra — não mexe em
 * produto que o admin já configurou (ativo ou desativado de propósito).
 */
export async function ativarCatalogoCompleto(): Promise<Resultado> {
  await exigirAdmin();

  const produtos = new Set<string>();
  const falhas: string[] = [];
  await Promise.all(
    SERVIDORES.map(async (servidor) => {
      try {
        const servicos = await listarServicos(servidor);
        for (const s of servicos) produtos.add(s.product);
      } catch (e) {
        falhas.push(`servidor ${servidor}: ${mensagemDeErro(e)}`);
      }
    }),
  );

  if (produtos.size === 0) {
    return {
      ok: false,
      erro: falhas.length
        ? `Não deu para falar com o fornecedor: ${falhas.join(" · ")}`
        : "O catálogo do fornecedor veio vazio.",
    };
  }

  const existentes = await prisma.precoServico.findMany({
    where: { tipo: "NUMERO_VIRTUAL" },
    select: { produto: true },
  });
  const jaTemRegra = new Set(existentes.map((r) => r.produto));
  const novos = [...produtos].filter((p) => !jaTemRegra.has(p));

  if (novos.length > 0) {
    await prisma.precoServico.createMany({
      data: novos.map((produto) => ({
        tipo: "NUMERO_VIRTUAL" as const,
        produto,
        servidor: null,
        markupPct: null,
        precoFixoCentavos: null,
        minimoCentavos: null,
        ativo: true,
      })),
    });
  }

  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");

  const mensagem =
    novos.length > 0
      ? `${novos.length} serviço${novos.length === 1 ? "" : "s"} novo${novos.length === 1 ? "" : "s"} ${
          novos.length === 1 ? "entrou" : "entraram"
        } à venda com o markup padrão, de ${produtos.size} no catálogo do fornecedor.`
      : `Catálogo do fornecedor tem ${produtos.size} serviços — todos já tinham regra própria.`;

  return {
    ok: true,
    mensagem: falhas.length ? `${mensagem} Alguns servidores falharam: ${falhas.join(" · ")}.` : mensagem,
  };
}

export async function alternarRegra(id: string): Promise<void> {
  await exigirAdmin();
  const regra = await prisma.precoServico.findUnique({ where: { id } });
  if (!regra) return;
  await prisma.precoServico.update({ where: { id }, data: { ativo: !regra.ativo } });
  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
}

export async function apagarRegra(id: string): Promise<void> {
  await exigirAdmin();
  await prisma.precoServico.delete({ where: { id } });
  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
}

/* ------------------------------------------------------------- configuração */

export async function salvarConfig(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  await exigirAdmin();

  const markup = Number(String(formData.get("markupPadrao") ?? "").replace(",", "."));
  if (!Number.isFinite(markup) || markup < 0) {
    return { ok: false, erro: "Markup padrão inválido." };
  }

  const minimo = paraCentavos(String(formData.get("recargaMinima") ?? ""));
  const maximo = paraCentavos(String(formData.get("recargaMaxima") ?? ""));
  if (minimo === null || minimo <= 0) return { ok: false, erro: "Recarga mínima inválida." };
  if (maximo === null || maximo <= minimo) {
    return { ok: false, erro: "A recarga máxima precisa ser maior que a mínima." };
  }

  const nome = String(formData.get("nomeLoja") ?? "").trim();
  if (nome.length < 2) return { ok: false, erro: "Informe o nome da loja." };

  await Promise.all([
    gravarConfig(CHAVES_CONFIG.markupPadraoPct, String(markup)),
    gravarConfig(CHAVES_CONFIG.recargaMinimaCentavos, String(minimo)),
    gravarConfig(CHAVES_CONFIG.recargaMaximaCentavos, String(maximo)),
    gravarConfig(CHAVES_CONFIG.nomeLoja, nome),
  ]);

  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: "Configurações salvas." };
}

/* ----------------------------------------------------------------- clientes */

export async function ajustarSaldo(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();

  const usuarioId = String(formData.get("usuarioId") ?? "");
  const centavos = paraCentavos(String(formData.get("valor") ?? ""));
  const motivo = String(formData.get("motivo") ?? "").trim();
  const sentido = String(formData.get("sentido") ?? "creditar");

  if (!usuarioId) return { ok: false, erro: "Cliente não informado." };
  if (centavos === null || centavos <= 0) return { ok: false, erro: "Valor inválido." };
  if (motivo.length < 3) return { ok: false, erro: "Explique o motivo do ajuste." };

  const alvo = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!alvo) return { ok: false, erro: "Cliente não encontrado." };

  try {
    if (sentido === "debitar") {
      await debitar({
        usuarioId,
        tipo: "AJUSTE",
        centavos,
        descricao: `Ajuste: ${motivo}`,
        autorId: admin.id,
      });
    } else {
      await creditar({
        usuarioId,
        tipo: "AJUSTE",
        centavos,
        descricao: `Ajuste: ${motivo}`,
        autorId: admin.id,
      });
    }
  } catch (erro) {
    return {
      ok: false,
      erro: erro instanceof Error ? erro.message : "Não deu para ajustar o saldo.",
    };
  }

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
  return {
    ok: true,
    mensagem: `Saldo ${sentido === "debitar" ? "debitado" : "creditado"} com sucesso.`,
  };
}

export async function alternarBloqueio(usuarioId: string, motivo?: string): Promise<void> {
  const admin = await exigirAdmin();
  const alvo = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!alvo) return;

  // Um admin não se bloqueia por acidente.
  if (alvo.id === admin.id) return;

  await prisma.usuario.update({
    where: { id: usuarioId },
    data: alvo.bloqueadoEm
      ? { bloqueadoEm: null, motivoBloqueio: null }
      : { bloqueadoEm: new Date(), motivoBloqueio: motivo || "Conta suspensa pelo suporte." },
  });

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
}

export async function alternarPapel(usuarioId: string): Promise<void> {
  const admin = await exigirAdmin();
  const alvo = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!alvo || alvo.id === admin.id) return;

  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { papel: alvo.papel === "ADMIN" ? "CLIENTE" : "ADMIN" },
  });

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
}

/* ----------------------------------------------------------------- suporte */

export async function responderTicketAdminAction(
  ticketId: string,
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  await exigirAdmin();

  const texto = String(formData.get("texto") ?? "").trim();
  if (texto.length < 2) return { ok: false, erro: "Escreva uma resposta." };

  await responderTicket(ticketId, texto, true);
  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin/suporte");
  return { ok: true, mensagem: "Resposta enviada." };
}

export async function fecharTicketAdminAction(ticketId: string): Promise<void> {
  await exigirAdmin();
  await fecharTicket(ticketId);
  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin/suporte");
}

export async function reabrirTicketAdminAction(ticketId: string): Promise<void> {
  await exigirAdmin();
  await reabrirTicket(ticketId);
  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin/suporte");
}
