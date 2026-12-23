"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { enviarChaveApi } from "@/lib/email";
import { exigirUsuario } from "@/lib/guarda";
import {
  ESCOPOS,
  MAX_IPS_POR_CHAVE,
  MAX_LIMITE_DIARIO_CENTAVOS,
  MAX_NOME_CHAVE,
  criarChaveApiLimitada,
  normalizarIpPermitido,
  revogarChaveApi,
  type Escopo,
} from "@/lib/chave-api";
import {
  EVENTOS_WEBHOOK,
  MAX_ENDPOINTS,
  cifrarSegredo,
  emitirEvento,
  entregar,
  gerarSegredo,
  validarUrlWebhook,
} from "@/lib/webhooks";
import { paraCentavos, formatarCentavos } from "@/lib/formato";
import { consumirLimite } from "@/lib/limite-taxa";
import { log } from "@/lib/log";

/* ================================================================= chaves */

export type ResultadoNovaChave =
  | { ok: true; chave: string; nome: string; id: string; teste: boolean }
  | { ok: false; erro: string }
  | undefined;

export async function gerarChaveApi(
  _anterior: ResultadoNovaChave,
  formData: FormData,
): Promise<ResultadoNovaChave> {
  const usuario = await exigirUsuario();
  const nome = String(formData.get("nome") ?? "").trim();
  if (nome.length > MAX_NOME_CHAVE) {
    return { ok: false, erro: `O nome pode ter no máximo ${MAX_NOME_CHAVE} caracteres.` };
  }

  const modo = formData.get("modo") === "TESTE" ? "TESTE" : "LIVE";
  const escopos = formData.getAll("escopos").map(String).filter((e): e is Escopo => (ESCOPOS as readonly string[]).includes(e));
  if (escopos.length === 0) return { ok: false, erro: "Escolha pelo menos uma permissão (leitura ou compra)." };
  if (escopos.includes("compra") && !escopos.includes("leitura")) escopos.push("leitura");

  let limiteDiarioCentavos: number | null = null;
  const limiteBruto = String(formData.get("limiteDiario") ?? "").trim();
  if (limiteBruto) {
    limiteDiarioCentavos = paraCentavos(limiteBruto);
    if (limiteDiarioCentavos === null || limiteDiarioCentavos < 100 || limiteDiarioCentavos > MAX_LIMITE_DIARIO_CENTAVOS) {
      return { ok: false, erro: `Limite diário inválido: use um valor entre R$ 1,00 e ${formatarCentavos(MAX_LIMITE_DIARIO_CENTAVOS)}.` };
    }
  }

  const ipsBrutos = String(formData.get("ips") ?? "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (ipsBrutos.length > MAX_IPS_POR_CHAVE) return { ok: false, erro: `Informe no máximo ${MAX_IPS_POR_CHAVE} IPs.` };
  const ips: string[] = [];
  for (const bruto of ipsBrutos) {
    const ip = normalizarIpPermitido(bruto);
    if (!ip) return { ok: false, erro: `IP inválido: “${bruto.slice(0, 50)}”. Use IPv4, IPv4/CIDR (ex.: 203.0.113.0/24) ou IPv6.` };
    ips.push(ip);
  }

  try {
    const r = await criarChaveApiLimitada(usuario.id, nome, {
      modo,
      escopos,
      limiteDiarioCentavos,
      ipsPermitidos: [...new Set(ips)],
    });
    if (!r.ok) return r;
    log.info("chave_api.criada", { usuario_id: usuario.id, chave_id: r.id, modo, escopos });
    const info = { nome: r.nome, prefixo: r.prefixo };
    if (modo === "LIVE") after(() => enviarChaveApi(usuario.id, info, "criada"));
    revalidatePath("/app/api");
    return { ok: true, chave: r.chave, nome: r.nome, id: r.id, teste: modo === "TESTE" };
  } catch (erro) {
    log.error("chave_api.criar_falhou", { usuario_id: usuario.id, erro });
    return { ok: false, erro: "Não foi possível gerar a chave agora. Tente de novo." };
  }
}

export async function revogarChave(chaveId: string): Promise<{ ok: boolean; erro?: string }> {
  const usuario = await exigirUsuario();
  try {
    const revogou = await revogarChaveApi(usuario.id, chaveId);
    if (revogou) {
      log.info("chave_api.revogada", { usuario_id: usuario.id, chave_id: chaveId });
      const chave = await prisma.chaveApi.findFirst({
        where: { id: chaveId, usuarioId: usuario.id },
        select: { nome: true, prefixo: true, modo: true },
      });
      if (chave && chave.modo === "LIVE") after(() => enviarChaveApi(usuario.id, chave, "revogada"));
    }
    revalidatePath("/app/api");
    return revogou ? { ok: true } : { ok: false, erro: "Chave não encontrada ou já revogada." };
  } catch (erro) {
    log.error("chave_api.revogar_falhou", { usuario_id: usuario.id, erro });
    return { ok: false, erro: "Não foi possível revogar agora. Tente de novo." };
  }
}

/* =============================================================== webhooks */

export type ResultadoWebhook =
  | { ok: true; mensagem: string; segredo?: string; id?: string }
  | { ok: false; erro: string }
  | undefined;

export async function criarWebhook(_a: ResultadoWebhook, formData: FormData): Promise<ResultadoWebhook> {
  const usuario = await exigirUsuario();
  const limite = await consumirLimite(`webhook-criar:${usuario.id}`, 10, 60 * 60_000);
  if (limite.excedeu) return { ok: false, erro: "Muitas tentativas. Aguarde alguns minutos." };

  const valida = await validarUrlWebhook(String(formData.get("url") ?? ""));
  if (!valida.ok) return { ok: false, erro: valida.erro };
  const eventos = formData.getAll("eventos").map(String).filter((e) => (EVENTOS_WEBHOOK as readonly string[]).includes(e));
  if (eventos.length === 0) return { ok: false, erro: "Escolha pelo menos um evento." };
  const modo = formData.get("modo") === "TESTE" ? "TESTE" : "LIVE";
  const descricao = String(formData.get("descricao") ?? "").trim().slice(0, 80) || null;

  const total = await prisma.endpointWebhook.count({ where: { usuarioId: usuario.id } });
  if (total >= MAX_ENDPOINTS) return { ok: false, erro: `Limite de ${MAX_ENDPOINTS} webhooks por conta. Apague um para criar outro.` };

  const segredo = gerarSegredo();
  const e = await prisma.endpointWebhook.create({
    data: { usuarioId: usuario.id, url: valida.url, descricao, eventos, modo, segredoCifrado: cifrarSegredo(segredo) },
  });
  log.info("webhook.criado", { usuario_id: usuario.id, endpoint_id: e.id, modo });
  revalidatePath("/app/api");
  return { ok: true, mensagem: "Webhook criado.", segredo, id: e.id };
}

async function doUsuario(id: string) {
  const usuario = await exigirUsuario();
  const e = await prisma.endpointWebhook.findFirst({ where: { id: String(id), usuarioId: usuario.id } });
  return { usuario, e };
}

export async function excluirWebhook(id: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const { e } = await doUsuario(id);
  if (!e) return { ok: false, erro: "Webhook não encontrado." };
  await prisma.endpointWebhook.delete({ where: { id: e.id } });
  revalidatePath("/app/api");
  return { ok: true, mensagem: "Webhook apagado." };
}

export async function alternarWebhook(id: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const { e } = await doUsuario(id);
  if (!e) return { ok: false, erro: "Webhook não encontrado." };
  await prisma.endpointWebhook.update({
    where: { id: e.id },
    data: e.ativo ? { ativo: false } : { ativo: true, falhasSeguidas: 0, desativadoEm: null },
  });
  revalidatePath("/app/api");
  return { ok: true, mensagem: e.ativo ? "Webhook pausado." : "Webhook reativado." };
}

export async function testarWebhook(id: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const { usuario, e } = await doUsuario(id);
  if (!e) return { ok: false, erro: "Webhook não encontrado." };
  if (!e.ativo) return { ok: false, erro: "Reative o webhook antes de testar." };
  const limite = await consumirLimite(`webhook-teste:${usuario.id}`, 10, 10 * 60_000);
  if (limite.excedeu) return { ok: false, erro: "Muitos testes seguidos. Aguarde alguns minutos." };
  const antes = new Date();
  await emitirEvento(usuario.id, "webhook.teste", { mensagem: "Evento de teste enviado pelo painel." }, e.modo, e.id);
  const ultima = await prisma.entregaWebhook.findFirst({
    where: { endpointId: e.id, tipo: "webhook.teste", criadoEm: { gte: antes } },
    orderBy: { criadoEm: "desc" },
  });
  revalidatePath("/app/api");
  if (!ultima) return { ok: false, erro: "Não foi possível enviar o teste." };
  return ultima.status === "ENTREGUE"
    ? { ok: true, mensagem: `Entregue: seu servidor respondeu ${ultima.ultimoStatusHttp} em ${ultima.duracaoMs} ms.` }
    : { ok: false, erro: `Falhou: ${ultima.ultimoErro ?? "sem resposta"}. Vamos tentar de novo automaticamente.` };
}

export async function rotacionarSegredo(id: string): Promise<{ ok: true; mensagem: string; segredo: string } | { ok: false; erro: string }> {
  const { e } = await doUsuario(id);
  if (!e) return { ok: false, erro: "Webhook não encontrado." };
  const segredo = gerarSegredo();
  await prisma.endpointWebhook.update({ where: { id: e.id }, data: { segredoCifrado: cifrarSegredo(segredo) } });
  revalidatePath("/app/api");
  return { ok: true, mensagem: "Novo segredo gerado. O antigo deixou de valer.", segredo };
}

export async function reenviarEntrega(entregaId: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const usuario = await exigirUsuario();
  const ent = await prisma.entregaWebhook.findFirst({
    where: { id: String(entregaId), endpoint: { usuarioId: usuario.id } },
  });
  if (!ent) return { ok: false, erro: "Entrega não encontrada." };
  await prisma.entregaWebhook.update({
    where: { id: ent.id },
    data: { status: "PENDENTE", proximaTentativaEm: new Date() },
  });
  const ok = await entregar(ent.id);
  revalidatePath("/app/api");
  return ok ? { ok: true, mensagem: "Reenviado com sucesso." } : { ok: false, erro: "O reenvio falhou. Veja o erro na lista." };
}
