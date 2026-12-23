import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ModoApi, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { log } from "./log";

/**
 * Webhooks para o cliente da API. Quando algo acontece num número ou na
 * carteira, criamos uma `EntregaWebhook` por endpoint inscrito e tentamos
 * entregar na hora; o que falhar é reenviado pelo cron com backoff.
 *
 * Contrato (documentado em /docs e nos SDKs):
 *   POST <url do cliente>
 *   Content-Type: application/json
 *   Hydra-Event: numero.sms_recebido
 *   Hydra-Delivery: <id da entrega>
 *   Hydra-Signature: t=<unix>,v1=<hex(HMAC_SHA256(segredo, `${t}.${corpo}`))>
 *   corpo: { id: "evt_...", tipo, criado_em, modo: "live"|"teste", data: {...} }
 *
 * O cliente responde 2xx em até 10 s. Qualquer outra coisa conta como falha.
 */

export const EVENTOS_WEBHOOK = [
  "numero.sms_recebido",
  "numero.estornado",
  "numero.encerrado",
  "carteira.recarga_confirmada",
] as const;
export type EventoWebhook = (typeof EVENTOS_WEBHOOK)[number] | "webhook.teste";

export const DESCRICAO_EVENTOS: Record<(typeof EVENTOS_WEBHOOK)[number], string> = {
  "numero.sms_recebido": "O primeiro SMS chegou num número (vem com o código).",
  "numero.estornado": "O valor de um número voltou para o saldo (sem SMS, cancelado, falha).",
  "numero.encerrado": "O número chegou a um estado final (concluído, cancelado, expirado, recusado).",
  "carteira.recarga_confirmada": "Uma recarga foi paga e o saldo entrou.",
};

export const MAX_ENDPOINTS = 5;
/** Tentativas: imediata + 6 reenvios (1 min, 5 min, 30 min, 2 h, 6 h, 12 h). */
const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000];
/** Endpoint é desativado depois de tantas entregas falhas seguidas. */
const TETO_FALHAS_SEGUIDAS = 50;
const TIMEOUT_MS = 10_000;

/* -------------------------------------------------------------- segredo */

function chaveCifra() {
  return createHash("sha256").update(`webhook:${process.env.JWT_SECRET || "dev-sem-segredo"}`).digest();
}

export function gerarSegredo(): string {
  return "whsec_" + randomBytes(24).toString("base64url");
}

export function cifrarSegredo(segredo: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chaveCifra(), iv);
  const dados = Buffer.concat([c.update(segredo, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), dados].map((b) => b.toString("base64url")).join(".");
}

export function decifrarSegredo(cifrado: string): string {
  const [iv, tag, dados] = cifrado.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", chaveCifra(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(dados), d.final()]).toString("utf8");
}

export function assinar(segredo: string, corpo: string, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", segredo).update(`${timestamp}.${corpo}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

/* ------------------------------------------------------------ validação URL */

function ipPrivado(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  return (
    v6 === "::1" ||
    v6 === "::" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe80") ||
    v6.startsWith("::ffff:127.") ||
    v6.startsWith("::ffff:10.") ||
    v6.startsWith("::ffff:192.168.")
  );
}

/**
 * Só https, sem credenciais na URL e nunca para IP interno (evita SSRF:
 * alguém cadastrar http://hydra_db:5432 e usar nossos servidores para sondar
 * a rede interna). Checado ao cadastrar e de novo a cada entrega (DNS muda).
 */
export async function validarUrlWebhook(bruta: string): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  let url: URL;
  try {
    url = new URL(bruta.trim());
  } catch {
    return { ok: false, erro: "URL inválida." };
  }
  if (url.protocol !== "https:") return { ok: false, erro: "A URL precisa começar com https://." };
  if (url.username || url.password) return { ok: false, erro: "Não coloque usuário/senha na URL." };
  if (url.href.length > 500) return { ok: false, erro: "URL longa demais." };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, erro: "A URL precisa ser pública." };
  }
  try {
    const enderecos = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (enderecos.length === 0 || enderecos.some((e) => ipPrivado(e.address))) {
      return { ok: false, erro: "A URL aponta para um endereço interno ou não resolve." };
    }
  } catch {
    return { ok: false, erro: "Não foi possível resolver o domínio da URL." };
  }
  return { ok: true, url: url.href };
}

/* ---------------------------------------------------------------- emissão */

/**
 * Registra um evento para todos os endpoints ativos do usuário inscritos no
 * tipo e no modo, e tenta entregar já. Nunca lança (chamado no meio de fluxos
 * de dinheiro).
 */
export async function emitirEvento(
  usuarioId: string,
  tipo: EventoWebhook,
  data: Record<string, unknown>,
  modo: ModoApi = "LIVE",
  somenteEndpointId?: string,
): Promise<void> {
  try {
    const endpoints = await prisma.endpointWebhook.findMany({
      where: {
        usuarioId,
        ativo: true,
        modo,
        ...(somenteEndpointId ? { id: somenteEndpointId } : {}),
        ...(tipo === "webhook.teste" ? {} : { eventos: { has: tipo } }),
      },
      select: { id: true },
    });
    if (endpoints.length === 0) return;
    const eventoId = "evt_" + randomBytes(12).toString("base64url");
    const payload = {
      id: eventoId,
      tipo,
      criado_em: new Date().toISOString(),
      modo: modo === "TESTE" ? "teste" : "live",
      data,
    };
    const entregas = await Promise.all(
      endpoints.map((e) =>
        prisma.entregaWebhook.create({
          data: { endpointId: e.id, eventoId, tipo, payload: payload as Prisma.InputJsonValue },
          select: { id: true },
        }),
      ),
    );
    await Promise.all(entregas.map((e) => entregar(e.id)));
  } catch (erro) {
    log.error("webhook.emitir_falhou", { usuarioId, tipo, erro });
  }
}

/** Uma tentativa de entrega. Atualiza status, backoff e o contador do endpoint. */
export async function entregar(entregaId: string): Promise<boolean> {
  const e = await prisma.entregaWebhook.findUnique({ where: { id: entregaId }, include: { endpoint: true } });
  if (!e || e.status === "ENTREGUE") return e?.status === "ENTREGUE";

  const corpo = JSON.stringify(e.payload);
  const inicio = Date.now();
  let status: number | null = null;
  let erro: string | null = null;

  const valida = await validarUrlWebhook(e.endpoint.url);
  if (!valida.ok) {
    erro = valida.erro;
  } else {
    try {
      const segredo = decifrarSegredo(e.endpoint.segredoCifrado);
      const r = await fetch(valida.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Hydra-Webhooks/1.0",
          "Hydra-Event": e.tipo,
          "Hydra-Delivery": e.id,
          "Hydra-Signature": assinar(segredo, corpo),
        },
        body: corpo,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = r.status;
      if (r.status < 200 || r.status >= 300) erro = `HTTP ${r.status}`;
      await r.body?.cancel().catch(() => undefined);
    } catch (falha) {
      erro = falha instanceof Error ? (falha.name === "TimeoutError" ? "Tempo esgotado (10 s)" : falha.message) : String(falha);
    }
  }

  const tentativas = e.tentativas + 1;
  const ok = erro === null;
  const esgotou = !ok && tentativas > BACKOFF_MS.length;
  await prisma.entregaWebhook.update({
    where: { id: e.id },
    data: {
      tentativas,
      ultimoStatusHttp: status,
      ultimoErro: erro?.slice(0, 300) ?? null,
      duracaoMs: Date.now() - inicio,
      status: ok ? "ENTREGUE" : esgotou ? "FALHOU" : "PENDENTE",
      entregueEm: ok ? new Date() : null,
      proximaTentativaEm: ok || esgotou ? e.proximaTentativaEm : new Date(Date.now() + BACKOFF_MS[tentativas - 1]),
    },
  });

  if (ok) {
    if (e.endpoint.falhasSeguidas > 0) {
      await prisma.endpointWebhook.update({ where: { id: e.endpointId }, data: { falhasSeguidas: 0 } });
    }
  } else {
    const atualizado = await prisma.endpointWebhook.update({
      where: { id: e.endpointId },
      data: { falhasSeguidas: { increment: 1 } },
      select: { falhasSeguidas: true, ativo: true, usuarioId: true, url: true },
    });
    if (atualizado.ativo && atualizado.falhasSeguidas >= TETO_FALHAS_SEGUIDAS) {
      await prisma.endpointWebhook.update({
        where: { id: e.endpointId },
        data: { ativo: false, desativadoEm: new Date() },
      });
      log.warn("webhook.endpoint_desativado", { endpointId: e.endpointId, usuarioId: atualizado.usuarioId });
    }
  }
  return ok;
}

/** Cron: reenvia o que está vencido (até 50 por rodada). */
export async function processarEntregasPendentes(): Promise<{ tentadas: number; entregues: number }> {
  const vencidas = await prisma.entregaWebhook.findMany({
    where: { status: "PENDENTE", proximaTentativaEm: { lte: new Date() }, endpoint: { ativo: true } },
    orderBy: { proximaTentativaEm: "asc" },
    select: { id: true },
    take: 50,
  });
  let entregues = 0;
  for (let i = 0; i < vencidas.length; i += 10) {
    const r = await Promise.all(vencidas.slice(i, i + 10).map((v) => entregar(v.id).catch(() => false)));
    entregues += r.filter(Boolean).length;
  }
  // Histórico de 30 dias basta para o painel.
  await prisma.entregaWebhook
    .deleteMany({ where: { criadoEm: { lt: new Date(Date.now() - 30 * 24 * 3_600_000) } } })
    .catch(() => undefined);
  return { tentadas: vencidas.length, entregues };
}
