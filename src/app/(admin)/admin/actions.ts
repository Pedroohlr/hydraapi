"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirAdmin } from "@/lib/guarda";
import { creditar, debitar, SaldoInsuficiente } from "@/lib/carteira";
import { registrarAuditoria } from "@/lib/auditoria";
import { CHAVES_CONFIG, lerTodaConfig } from "@/lib/precos";
import { paraCentavos, formatarCentavos } from "@/lib/formato";
import { ehServidor, SERVIDORES } from "@/lib/dominio";
import { listarServicos, mensagemDeErro } from "@/lib/meusms";
import { estornarManual } from "@/lib/pedidos";
import { fecharTicket, reabrirTicket, responderTicket } from "@/lib/suporte";
import {
  avisarLancamento,
  enviarAvisoTicket,
  enviarContaReativada,
  enviarContaSuspensa,
  enviarCredito,
  enviarTicketEncerrado,
} from "@/lib/email";
import { PRODUTOS_COM_BACKEND, chaveStatusProduto, type IdProduto } from "@/lib/produtos";
import { log } from "@/lib/log";
import { CHAVES_LIMITES, PADROES_LIMITES, TETO_AJUSTE_CENTAVOS } from "./constantes";

/**
 * Server actions do admin. Regras que valem para TODAS:
 *  - `exigirAdmin()` na primeira linha (action é alcançável por POST direto);
 *  - toda mudança registra `registrarAuditoria` (financeiro: na mesma tx);
 *  - ninguém age sobre o `dono` da instalação nem sobre si mesmo em
 *    bloqueio/papel.
 */

export type Resultado = { ok: true; mensagem: string } | { ok: false; erro: string };

const falha = (erro: string): Resultado => ({ ok: false, erro });

/* --------------------------------------------------------------------- proxy */

export async function salvarCustoProxy(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();

  const custoCentavos = paraCentavos(String(formData.get("custoPorGb") ?? ""));
  if (custoCentavos === null || custoCentavos <= 0) return falha("Custo por GB inválido.");

  // `servidor: null` não casa em @@unique pelo upsert do Prisma.
  const existente = await prisma.precoServico.findFirst({
    where: { tipo: "PROXY", produto: "residential", servidor: null },
  });
  await prisma.$transaction(async (tx) => {
    if (existente) {
      await tx.precoServico.update({
        where: { id: existente.id },
        data: { custoManualCentavos: custoCentavos, ativo: true },
      });
    } else {
      await tx.precoServico.create({
        data: { tipo: "PROXY", produto: "residential", servidor: null, custoManualCentavos: custoCentavos, ativo: true },
      });
    }
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: "proxy.custo",
        alvoTipo: "preco",
        alvoId: existente?.id ?? "proxy:residential",
        detalhes: { antes: existente?.custoManualCentavos ?? null, depois: custoCentavos },
      },
      tx,
    );
  });

  revalidatePath("/admin/config");
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: "Custo do proxy salvo." };
}

/* ------------------------------------------------------------------ preços */

const esquemaRegra = z.object({
  produto: z.string().trim().min(1, "Informe o serviço.").max(80, "Serviço inválido."),
  servidor: z.string().trim(),
  modo: z.enum(["markup", "fixo"], { message: "Escolha markup ou preço fixo." }),
  valor: z.string().trim().max(20),
  minimo: z.string().trim().max(20).optional(),
  ativo: z.string().optional(),
});

function resumoRegra(r: {
  markupPct: Prisma.Decimal | number | null;
  precoFixoCentavos: number | null;
  minimoCentavos: number | null;
  ativo: boolean;
} | null) {
  if (!r) return null;
  return {
    markupPct: r.markupPct === null ? null : Number(r.markupPct),
    precoFixoCentavos: r.precoFixoCentavos,
    minimoCentavos: r.minimoCentavos,
    ativo: r.ativo,
  };
}

export async function salvarRegraPreco(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();

  const parse = esquemaRegra.safeParse({
    produto: formData.get("produto"),
    servidor: formData.get("servidor") ?? "",
    modo: formData.get("modo"),
    valor: formData.get("valor"),
    minimo: formData.get("minimo") ?? "",
    ativo: formData.get("ativo") ?? undefined,
  });
  if (!parse.success) return falha(parse.error.issues[0]!.message);

  const { produto, modo, valor, minimo } = parse.data;

  let servidor: number | null = null;
  if (parse.data.servidor !== "") {
    const n = Number(parse.data.servidor);
    if (!ehServidor(n)) return falha("Servidor inválido.");
    servidor = n;
  }

  let markupPct: number | null = null;
  let precoFixoCentavos: number | null = null;

  if (modo === "markup") {
    const pct = Number(valor.replace(",", "."));
    if (!Number.isFinite(pct)) return falha("Markup inválido.");
    if (pct < 0) return falha("Markup não pode ser negativo.");
    if (pct > 9999) return falha("Markup absurdo — confira o valor.");
    markupPct = pct;
  } else {
    const centavos = paraCentavos(valor);
    if (centavos === null || centavos <= 0) return falha("Preço fixo inválido.");
    precoFixoCentavos = centavos;
  }

  const minimoCentavos = minimo ? paraCentavos(minimo) : null;

  const dados = {
    markupPct,
    precoFixoCentavos,
    minimoCentavos: minimoCentavos && minimoCentavos > 0 ? minimoCentavos : null,
    ativo: parse.data.ativo === "on" || parse.data.ativo === "true",
  };

  const existente = await prisma.precoServico.findFirst({
    where: { tipo: "NUMERO_VIRTUAL", produto, servidor },
  });

  await prisma.$transaction(async (tx) => {
    const salvo = existente
      ? await tx.precoServico.update({ where: { id: existente.id }, data: dados })
      : await tx.precoServico.create({ data: { tipo: "NUMERO_VIRTUAL", produto, servidor, ...dados } });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: existente ? "preco.editar" : "preco.criar",
        alvoTipo: "preco",
        alvoId: salvo.id,
        detalhes: { produto, servidor, antes: resumoRegra(existente), depois: resumoRegra(salvo) },
      },
      tx,
    );
  });

  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
  return {
    ok: true,
    mensagem: `Preço de ${produto}${servidor ? ` (servidor ${servidor})` : ""} salvo.`,
  };
}

/**
 * Cria uma regra geral (markup padrão) para todo produto do catálogo do
 * fornecedor que ainda não tem NENHUMA regra.
 */
export async function ativarCatalogoCompleto(): Promise<Resultado> {
  const admin = await exigirAdmin();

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
    return falha(
      falhas.length
        ? `Não deu para falar com o fornecedor: ${falhas.join(" · ")}`
        : "O catálogo do fornecedor veio vazio.",
    );
  }

  const existentes = await prisma.precoServico.findMany({
    where: { tipo: "NUMERO_VIRTUAL" },
    select: { produto: true },
    distinct: ["produto"],
  });
  const jaTemRegra = new Set(existentes.map((r) => r.produto));
  const novos = [...produtos].filter((p) => !jaTemRegra.has(p));

  if (novos.length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.precoServico.createMany({
        data: novos.map((produto) => ({
          tipo: "NUMERO_VIRTUAL" as const,
          produto,
          servidor: null,
          ativo: true,
        })),
      });
      await registrarAuditoria(
        {
          autorId: admin.id,
          acao: "preco.ativar_catalogo",
          alvoTipo: "preco",
          detalhes: { quantidade: novos.length, produtos: novos.slice(0, 200) },
        },
        tx,
      );
    });
  }

  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");

  const plural = novos.length === 1 ? "" : "s";
  const mensagem =
    novos.length > 0
      ? `${novos.length} serviço${plural} novo${plural} à venda com o markup padrão, de ${produtos.size} no catálogo do fornecedor.`
      : `Catálogo do fornecedor tem ${produtos.size} serviços — todos já tinham regra própria.`;

  return {
    ok: true,
    mensagem: falhas.length ? `${mensagem} Alguns servidores falharam: ${falhas.join(" · ")}.` : mensagem,
  };
}

export async function alternarRegra(id: string): Promise<void> {
  const admin = await exigirAdmin();
  const regra = await prisma.precoServico.findUnique({ where: { id } });
  if (!regra) return;
  await prisma.$transaction(async (tx) => {
    await tx.precoServico.update({ where: { id }, data: { ativo: !regra.ativo } });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: regra.ativo ? "preco.desativar" : "preco.ativar",
        alvoTipo: "preco",
        alvoId: id,
        detalhes: { produto: regra.produto, servidor: regra.servidor },
      },
      tx,
    );
  });
  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
}

export async function apagarRegra(id: string): Promise<void> {
  const admin = await exigirAdmin();
  const regra = await prisma.precoServico.findUnique({ where: { id } });
  if (!regra) return;
  await prisma.$transaction(async (tx) => {
    await tx.precoServico.delete({ where: { id } });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: "preco.apagar",
        alvoTipo: "preco",
        alvoId: id,
        detalhes: { produto: regra.produto, servidor: regra.servidor, antes: resumoRegra(regra) },
      },
      tx,
    );
  });
  revalidatePath("/admin/precos");
  revalidatePath("/app", "layout");
}

/* ------------------------------------------------------------- configuração */

const decimalPositivo = (msg: string) =>
  z
    .string()
    .trim()
    .transform((s) => Number(s.replace(",", ".")))
    .pipe(z.number({ message: msg }).finite(msg).min(0, msg));

const esquemaConfig = z.object({
  markupPadrao: decimalPositivo("Markup padrão inválido.").pipe(
    z.number().max(9999, "Markup absurdo — confira o valor."),
  ),
  recargaMinima: z.string(),
  recargaMaxima: z.string(),
  nomeLoja: z.string().trim().min(2, "Informe o nome da loja.").max(40, "Nome da loja muito longo."),
});

export async function salvarConfig(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();

  const parse = esquemaConfig.safeParse({
    markupPadrao: String(formData.get("markupPadrao") ?? ""),
    recargaMinima: String(formData.get("recargaMinima") ?? ""),
    recargaMaxima: String(formData.get("recargaMaxima") ?? ""),
    nomeLoja: String(formData.get("nomeLoja") ?? ""),
  });
  if (!parse.success) return falha(parse.error.issues[0]!.message);

  const minimo = paraCentavos(parse.data.recargaMinima);
  const maximo = paraCentavos(parse.data.recargaMaxima);
  if (minimo === null || minimo < 100) return falha("Recarga mínima inválida (mínimo R$ 1,00).");
  if (maximo === null || maximo <= minimo) return falha("A recarga máxima precisa ser maior que a mínima.");

  const novos: Record<string, string> = {
    [CHAVES_CONFIG.markupPadraoPct]: String(parse.data.markupPadrao),
    [CHAVES_CONFIG.recargaMinimaCentavos]: String(minimo),
    [CHAVES_CONFIG.recargaMaximaCentavos]: String(maximo),
    [CHAVES_CONFIG.nomeLoja]: parse.data.nomeLoja,
  };
  await gravarConfigAuditada(admin.id, novos);

  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: "Configurações salvas." };
}

const inteiro = (rotulo: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `${rotulo}: use um número inteiro.`)
    .transform(Number)
    .pipe(z.number().int().min(min, `${rotulo}: mínimo ${min}.`).max(max, `${rotulo}: máximo ${max}.`));

const centavosCampo = (rotulo: string, minCentavos: number, maxCentavos: number) =>
  z
    .string()
    .transform((s, ctx) => {
      const c = paraCentavos(s);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: `${rotulo}: valor inválido.` });
        return z.NEVER;
      }
      return c;
    })
    .pipe(
      z
        .number()
        .min(minCentavos, `${rotulo}: mínimo ${formatarCentavos(minCentavos)}.`)
        .max(maxCentavos, `${rotulo}: máximo ${formatarCentavos(maxCentavos)}.`),
    );

const esquemaLimites = z
  .object({
    limiteNumerosAtivos: inteiro("Números simultâneos", 1, 100),
    limiteComprasDia: inteiro("Compras por dia", 1, 10_000),
    limiteRecargaDia: centavosCampo("Recarga por dia", 1_000, 10_000_000),
    limiteRecargaDiaContaNova: centavosCampo("Recarga por dia (conta nova)", 1_000, 10_000_000),
    diasContaNova: inteiro("Dias de conta nova", 0, 365),
  })
  .refine((d) => d.limiteRecargaDiaContaNova <= d.limiteRecargaDia, {
    message: "O limite da conta nova não pode ser maior que o limite geral.",
  });

export async function salvarLimites(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();
  const parse = esquemaLimites.safeParse({
    limiteNumerosAtivos: String(formData.get("limiteNumerosAtivos") ?? ""),
    limiteComprasDia: String(formData.get("limiteComprasDia") ?? ""),
    limiteRecargaDia: String(formData.get("limiteRecargaDia") ?? ""),
    limiteRecargaDiaContaNova: String(formData.get("limiteRecargaDiaContaNova") ?? ""),
    diasContaNova: String(formData.get("diasContaNova") ?? ""),
  });
  if (!parse.success) return falha(parse.error.issues[0]!.message);

  const d = parse.data;
  await gravarConfigAuditada(admin.id, {
    [CHAVES_LIMITES.limiteNumerosAtivos]: String(d.limiteNumerosAtivos),
    [CHAVES_LIMITES.limiteComprasDia]: String(d.limiteComprasDia),
    [CHAVES_LIMITES.limiteRecargaDiaCentavos]: String(d.limiteRecargaDia),
    [CHAVES_LIMITES.limiteRecargaDiaContaNovaCentavos]: String(d.limiteRecargaDiaContaNova),
    [CHAVES_LIMITES.diasContaNova]: String(d.diasContaNova),
  });

  revalidatePath("/admin/config");
  return { ok: true, mensagem: "Limites salvos." };
}

/** Grava só o que mudou e audita o diff (antes → depois). */
async function gravarConfigAuditada(autorId: string, novos: Record<string, string>) {
  const atual = await lerTodaConfig();
  const mudancas: Record<string, { antes: string | null; depois: string }> = {};
  for (const [chave, valor] of Object.entries(novos)) {
    const antes = atual[chave] ?? PADROES_LIMITES[chave] ?? null;
    if (antes !== valor) mudancas[chave] = { antes, depois: valor };
  }
  if (Object.keys(mudancas).length === 0) return;
  await prisma.$transaction(async (tx) => {
    for (const [chave, { depois }] of Object.entries(mudancas)) {
      await tx.config.upsert({ where: { chave }, create: { chave, valor: depois }, update: { valor: depois } });
    }
    await registrarAuditoria(
      { autorId, acao: "config.alterar", alvoTipo: "config", detalhes: mudancas },
      tx,
    );
  });
}

export async function alterarStatusProduto(
  produto: string,
  status: "ativo" | "em_breve",
): Promise<Resultado> {
  const admin = await exigirAdmin();
  const ids: IdProduto[] = ["numeros", "proxies", "contas", "email"];
  if (!ids.includes(produto as IdProduto)) return falha("Produto inválido.");
  const id = produto as IdProduto;
  if (status === "ativo" && !PRODUTOS_COM_BACKEND.includes(id)) {
    return falha("Este produto ainda não tem venda implementada.");
  }
  const chave = chaveStatusProduto(id);
  const antes = await prisma.config.findUnique({ where: { chave } });
  await prisma.$transaction(async (tx) => {
    await tx.config.upsert({ where: { chave }, create: { chave, valor: status }, update: { valor: status } });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: "produto.status",
        alvoTipo: "produto",
        alvoId: id,
        detalhes: { antes: antes?.valor ?? null, depois: status },
      },
      tx,
    );
  });
  revalidatePath("/", "layout");
  // Saiu de "em breve": avisa a lista de espera (uma vez por pessoa).
  if (status === "ativo" && antes?.valor !== "ativo") {
    after(async () => {
      const r = await avisarLancamento(id);
      log.info("admin.lancamento_avisado", { produto: id, ...r });
    });
    return { ok: true, mensagem: "Produto ativado na loja. A lista de espera está sendo avisada por e-mail." };
  }
  return { ok: true, mensagem: status === "ativo" ? "Produto ativado na loja." : "Produto marcado como em breve." };
}

/* ----------------------------------------------------------------- clientes */

const esquemaAjuste = z.object({
  usuarioId: z.string().min(1, "Cliente não informado."),
  sentido: z.enum(["creditar", "debitar"]),
  motivo: z
    .string()
    .trim()
    .min(5, "Explique o motivo do ajuste (mínimo 5 caracteres).")
    .max(200, "Motivo muito longo (máximo 200 caracteres)."),
});

export async function ajustarSaldo(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();

  const parse = esquemaAjuste.safeParse({
    usuarioId: String(formData.get("usuarioId") ?? ""),
    sentido: String(formData.get("sentido") ?? ""),
    motivo: String(formData.get("motivo") ?? ""),
  });
  if (!parse.success) return falha(parse.error.issues[0]!.message);
  const { usuarioId, sentido, motivo } = parse.data;

  const centavos = paraCentavos(String(formData.get("valor") ?? ""));
  if (centavos === null || centavos <= 0) return falha("Valor inválido.");
  if (centavos > TETO_AJUSTE_CENTAVOS) {
    return falha(`O teto por ajuste é ${formatarCentavos(TETO_AJUSTE_CENTAVOS)}. Divida em mais de um ajuste, cada um com motivo.`);
  }

  const alvo = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { id: true } });
  if (!alvo) return falha("Cliente não encontrado.");

  try {
    await prisma.$transaction(async (tx) => {
      const mov = {
        usuarioId,
        tipo: "AJUSTE" as const,
        centavos,
        descricao: `Ajuste: ${motivo}`,
        autorId: admin.id,
      };
      const lancamento = sentido === "debitar" ? await debitar(mov, tx) : await creditar(mov, tx);
      await registrarAuditoria(
        {
          autorId: admin.id,
          acao: sentido === "debitar" ? "saldo.debitar" : "saldo.creditar",
          alvoTipo: "usuario",
          alvoId: usuarioId,
          detalhes: { centavos, motivo, lancamentoId: lancamento.id, saldoDepois: lancamento.saldoDepoisCentavos },
        },
        tx,
      );
    });
  } catch (erro) {
    if (erro instanceof SaldoInsuficiente) {
      return falha(`Saldo insuficiente para debitar: o cliente tem ${formatarCentavos(erro.disponivelCentavos)}.`);
    }
    log.error("admin.ajuste_saldo_falhou", { usuarioId, erro: String(erro) });
    return falha("Não deu para ajustar o saldo. Nada foi alterado.");
  }

  if (sentido === "creditar") after(() => enviarCredito({ usuarioId, centavos, motivo }));

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
  return {
    ok: true,
    mensagem: `Saldo ${sentido === "debitar" ? "debitado" : "creditado"}: ${formatarCentavos(centavos)}.${
      sentido === "creditar" ? " O cliente recebe um e-mail com o motivo." : ""
    }`,
  };
}

/** Carrega o alvo e aplica as proteções comuns de bloqueio/papel. */
async function alvoProtegido(adminId: string, usuarioId: string) {
  const alvo = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!alvo) return { erro: "Usuário não encontrado." } as const;
  if (alvo.id === adminId) return { erro: "Você não pode fazer isso com a sua própria conta." } as const;
  if (alvo.dono) return { erro: "A conta do dono da instalação não pode ser alterada por aqui." } as const;
  return { alvo } as const;
}

export async function bloquearUsuario(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();
  const usuarioId = String(formData.get("usuarioId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim();
  if (motivo.length < 5) return falha("Escreva o motivo da suspensão (mínimo 5 caracteres).");
  if (motivo.length > 300) return falha("Motivo muito longo (máximo 300 caracteres).");

  const r = await alvoProtegido(admin.id, usuarioId);
  if ("erro" in r) return falha(r.erro!);
  if (r.alvo.bloqueadoEm) return falha("A conta já está suspensa.");

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { bloqueadoEm: new Date(), motivoBloqueio: motivo, sessaoVersao: { increment: 1 } },
    });
    await registrarAuditoria(
      { autorId: admin.id, acao: "usuario.bloquear", alvoTipo: "usuario", alvoId: usuarioId, detalhes: { motivo } },
      tx,
    );
  });

  // E-mail é melhor esforço (nunca lança) e não segura a resposta.
  void enviarContaSuspensa({ usuarioId, motivo });

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
  return {
    ok: true,
    mensagem: "Conta suspensa. O cliente é avisado por e-mail.",
  };
}

export async function desbloquearUsuario(usuarioId: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  const r = await alvoProtegido(admin.id, usuarioId);
  if ("erro" in r) return falha(r.erro!);
  if (!r.alvo.bloqueadoEm) return falha("A conta não está suspensa.");

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { bloqueadoEm: null, motivoBloqueio: null, sessaoVersao: { increment: 1 } },
    });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: "usuario.desbloquear",
        alvoTipo: "usuario",
        alvoId: usuarioId,
        detalhes: { motivoAnterior: r.alvo.motivoBloqueio },
      },
      tx,
    );
  });

  after(() => enviarContaReativada(usuarioId));

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
  return { ok: true, mensagem: "Conta reativada. O cliente é avisado por e-mail." };
}

export async function alternarPapel(usuarioId: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  const r = await alvoProtegido(admin.id, usuarioId);
  if ("erro" in r) return falha(r.erro!);

  const novo = r.alvo.papel === "ADMIN" ? "CLIENTE" : "ADMIN";
  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { papel: novo, sessaoVersao: { increment: 1 } },
    });
    await registrarAuditoria(
      {
        autorId: admin.id,
        acao: novo === "ADMIN" ? "usuario.promover" : "usuario.rebaixar",
        alvoTipo: "usuario",
        alvoId: usuarioId,
        detalhes: { antes: r.alvo.papel, depois: novo },
      },
      tx,
    );
  });

  revalidatePath(`/admin/usuarios/${usuarioId}`);
  revalidatePath("/admin/usuarios");
  return { ok: true, mensagem: novo === "ADMIN" ? "Agora é administrador." : "Acesso de administrador removido." };
}

/* ----------------------------------------------------------------- pedidos */

export async function estornarPedidoManual(
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();
  const pedidoId = String(formData.get("pedidoId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim();
  if (!pedidoId) return falha("Pedido não informado.");
  if (motivo.length < 5) return falha("Escreva o motivo do estorno (mínimo 5 caracteres).");
  if (motivo.length > 200) return falha("Motivo muito longo (máximo 200 caracteres).");

  // `estornarManual` credita, marca o pedido e registra a auditoria numa tx só.
  let r: { ok: boolean; erro?: string };
  try {
    r = await estornarManual(pedidoId, admin.id, motivo);
  } catch (erro) {
    log.error("admin.estorno_manual_falhou", { pedidoId, erro: String(erro) });
    return falha("Não deu para estornar. Nada foi alterado.");
  }
  if (!r.ok) return falha(r.erro ?? "Não deu para estornar.");

  revalidatePath(`/admin/pedidos/${pedidoId}`);
  revalidatePath("/admin/pedidos");
  return { ok: true, mensagem: "Valor devolvido à carteira do cliente." };
}

/* ----------------------------------------------------------------- suporte */

const esquemaResposta = z
  .string()
  .trim()
  .min(2, "Escreva uma resposta.")
  .max(5000, "Resposta muito longa (máximo 5.000 caracteres).");

export async function responderTicketAdminAction(
  ticketId: string,
  _anterior: Resultado | undefined,
  formData: FormData,
): Promise<Resultado> {
  const admin = await exigirAdmin();
  const parse = esquemaResposta.safeParse(String(formData.get("texto") ?? ""));
  if (!parse.success) return falha(parse.error.issues[0]!.message);

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, usuarioId: true, assunto: true },
  });
  if (!ticket) return falha("Ticket não encontrado.");

  await responderTicket(ticketId, parse.data, true);
  await registrarAuditoria({
    autorId: admin.id,
    acao: "ticket.responder",
    alvoTipo: "ticket",
    alvoId: ticketId,
    detalhes: { tamanho: parse.data.length },
  });
  void enviarAvisoTicket({ usuarioId: ticket.usuarioId, ticketId, assunto: ticket.assunto, trecho: parse.data });

  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin", "layout");
  return { ok: true, mensagem: "Resposta enviada. O cliente é avisado por e-mail." };
}

export async function fecharTicketAdminAction(ticketId: string): Promise<void> {
  const admin = await exigirAdmin();
  await fecharTicket(ticketId);
  await registrarAuditoria({ autorId: admin.id, acao: "ticket.fechar", alvoTipo: "ticket", alvoId: ticketId });
  after(() => enviarTicketEncerrado(ticketId));
  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin", "layout");
}

export async function reabrirTicketAdminAction(ticketId: string): Promise<void> {
  const admin = await exigirAdmin();
  await reabrirTicket(ticketId);
  await registrarAuditoria({ autorId: admin.id, acao: "ticket.reabrir", alvoTipo: "ticket", alvoId: ticketId });
  revalidatePath(`/admin/suporte/${ticketId}`);
  revalidatePath("/admin", "layout");
}
