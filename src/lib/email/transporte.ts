import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { log } from "../log";

/**
 * Entrega crua de e-mail. Provedor preferido: Resend (API HTTP, sem SMTP).
 * Alternativa: qualquer SMTP. Nada aqui lança — devolve o resultado.
 *
 *  - RESEND_API_KEY      → https://api.resend.com
 *  - SMTP_HOST (+ USER/PASS/PORT/SECURE) → nodemailer
 *
 * Remetente: EMAIL_REMETENTE ("Hydra <nao-responda@hydrapi.store>"). O
 * domínio precisa estar verificado no provedor (SPF + DKIM).
 */

export type Provedor = "resend" | "smtp";

export type Mensagem = {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  /** Cabeçalhos extras (List-Unsubscribe etc.). */
  cabecalhos?: Record<string, string>;
  /** Etiqueta para métricas no provedor. */
  modelo?: string;
  /** Evita envio duplicado em reenvio (Resend guarda por 24 h). */
  idempotencia?: string;
  /** Imagens inline (base64), referenciadas no HTML por cid:<contentId>. */
  anexos?: { nome: string; base64: string; contentId: string }[];
};

export type Resultado = { ok: true; provedor: Provedor; id: string | null } | { ok: false; provedor: Provedor | null; erro: string };

export function provedorEmail(): Provedor | null {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST) return "smtp";
  return null;
}

function hostDoSite(): string {
  try {
    return new URL(process.env.APP_URL || "").hostname || "localhost";
  } catch {
    return "localhost";
  }
}

export function remetente(loja: string): string {
  const env = process.env.EMAIL_REMETENTE?.trim() || process.env.SMTP_USER?.trim();
  if (env) return env.includes("<") ? env : `${loja} <${env}>`;
  return `${loja} <nao-responda@${hostDoSite()}>`;
}

export function responderPara(): string | undefined {
  const c = process.env.CONTATO_EMAIL?.trim();
  return c && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? c : undefined;
}

/* --------------------------------------------------------------- resend */

const RESEND = "https://api.resend.com";

function corpoResend(msg: Mensagem, de: string) {
  return {
    from: de,
    to: [msg.para],
    subject: msg.assunto,
    html: msg.html,
    text: msg.texto,
    ...(responderPara() ? { reply_to: responderPara() } : {}),
    ...(msg.cabecalhos ? { headers: msg.cabecalhos } : {}),
    ...(msg.modelo ? { tags: [{ name: "modelo", value: msg.modelo.replace(/[^A-Za-z0-9_-]/g, "_") }] } : {}),
    ...(msg.anexos?.length
      ? { attachments: msg.anexos.map((a) => ({ filename: a.nome, content: a.base64, content_id: a.contentId })) }
      : {}),
  };
}

async function chamarResend(caminho: string, corpo: unknown, idempotencia?: string): Promise<Response> {
  const tentar = () =>
    fetch(`${RESEND}${caminho}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(idempotencia ? { "Idempotency-Key": idempotencia.slice(0, 256) } : {}),
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(12_000),
    });
  let r = await tentar();
  // 429 (limite de 2 req/s no plano padrão) e 5xx: uma nova tentativa.
  if (r.status === 429 || r.status >= 500) {
    await new Promise((ok) => setTimeout(ok, r.status === 429 ? 1100 : 600));
    r = await tentar();
  }
  return r;
}

async function erroResend(r: Response): Promise<string> {
  try {
    const j = (await r.json()) as { message?: string; name?: string };
    return `${r.status} ${j.name ?? ""} ${j.message ?? ""}`.trim();
  } catch {
    return `HTTP ${r.status}`;
  }
}

/* ----------------------------------------------------------------- smtp */

let transporte: Transporter | null = null;

function smtp(): Transporter {
  if (transporte) return transporte;
  const porta = Number(process.env.SMTP_PORT || 587);
  const seguro = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : porta === 465;
  transporte = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: porta,
    secure: seguro,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporte;
}

/* ---------------------------------------------------------------- envio */

export async function entregarCru(msg: Mensagem, loja: string): Promise<Resultado> {
  const provedor = provedorEmail();
  if (!provedor) return { ok: false, provedor: null, erro: "sem_provedor" };
  const de = remetente(loja);
  try {
    if (provedor === "resend") {
      const r = await chamarResend("/emails", corpoResend(msg, de), msg.idempotencia);
      if (!r.ok) return { ok: false, provedor, erro: await erroResend(r) };
      const j = (await r.json().catch(() => ({}))) as { id?: string };
      return { ok: true, provedor, id: j.id ?? null };
    }
    const info = await smtp().sendMail({
      from: de,
      to: msg.para,
      replyTo: responderPara(),
      subject: msg.assunto,
      text: msg.texto,
      html: msg.html,
      headers: msg.cabecalhos,
      attachments: msg.anexos?.map((a) => ({ filename: a.nome, content: Buffer.from(a.base64, "base64"), cid: a.contentId })),
    });
    return { ok: true, provedor, id: info.messageId ?? null };
  } catch (erro) {
    return { ok: false, provedor, erro: erro instanceof Error ? erro.message : String(erro) };
  }
}

/**
 * Envio em massa (lista de espera, campanhas). Resend: endpoint de lote, até
 * 100 por chamada. SMTP: um a um. Devolve um resultado por mensagem, na ordem.
 */
export async function entregarLoteCru(msgs: Mensagem[], loja: string): Promise<Resultado[]> {
  const provedor = provedorEmail();
  if (!provedor) return msgs.map(() => ({ ok: false, provedor: null, erro: "sem_provedor" }));
  if (provedor === "smtp") {
    const out: Resultado[] = [];
    for (const m of msgs) out.push(await entregarCru(m, loja));
    return out;
  }
  const de = remetente(loja);
  const out: Resultado[] = [];
  for (let i = 0; i < msgs.length; i += 100) {
    const fatia = msgs.slice(i, i + 100);
    try {
      // O lote não aceita tags nem anexos; o resto do corpo é igual.
      const corpo = fatia.map((m) => {
        const { tags: _tags, attachments: _anexos, ...resto } = corpoResend(m, de) as ReturnType<typeof corpoResend> & {
          tags?: unknown;
          attachments?: unknown;
        };
        void _tags;
        void _anexos;
        return resto;
      });
      const r = await chamarResend("/emails/batch", corpo);
      if (!r.ok) {
        const erro = await erroResend(r);
        out.push(...fatia.map(() => ({ ok: false as const, provedor, erro })));
      } else {
        const j = (await r.json().catch(() => ({}))) as { data?: { id?: string }[] };
        out.push(...fatia.map((_, k) => ({ ok: true as const, provedor, id: j.data?.[k]?.id ?? null })));
      }
    } catch (erro) {
      const e = erro instanceof Error ? erro.message : String(erro);
      out.push(...fatia.map(() => ({ ok: false as const, provedor, erro: e })));
    }
    if (i + 100 < msgs.length) await new Promise((ok) => setTimeout(ok, 600));
  }
  return out;
}

export function logarSemProvedor(msg: Mensagem) {
  if (process.env.NODE_ENV === "production") {
    log.warn("email.sem_provedor", { modelo: msg.modelo, assunto: msg.assunto });
  } else {
    // Em dev o link precisa aparecer em algum lugar para testar o fluxo.
    log.info("email.simulado", { para: msg.para, assunto: msg.assunto, texto: msg.texto });
  }
}
