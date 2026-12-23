import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { SENHA_MAX_BYTES, SENHA_MIN, bytesSenha } from "@/lib/auth";
import { log } from "@/lib/log";

/** Helpers das telas públicas de autenticação (não são actions). */

export const esquemaSenhaNova = z
  .string()
  .min(SENHA_MIN, `A senha precisa de pelo menos ${SENHA_MIN} caracteres.`)
  .refine(
    (s) => bytesSenha(s) <= SENHA_MAX_BYTES,
    `A senha pode ter no máximo ${SENHA_MAX_BYTES} caracteres (acentos e emojis contam mais).`,
  );

export const esquemaEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "E-mail longo demais.")
  .email("E-mail inválido.");

/**
 * Para onde ir depois do login. Só caminhos internos de /app ou /admin: o
 * parse com `new URL` contra uma origem fictícia pega `//evil.com`,
 * `/\evil.com`, tabs/quebras escondidas e esquemas (`javascript:`).
 */
export function destinoSeguro(voltar: string | null | undefined, padrao: string): string {
  if (!voltar || voltar.length > 512 || !voltar.startsWith("/") || voltar.includes("\\")) {
    return padrao;
  }
  try {
    const base = "https://interno.invalid";
    const url = new URL(voltar, base);
    if (url.origin !== base) return padrao;
    if (!/^\/(app|admin)(\/|$)/.test(url.pathname)) return padrao;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return padrao;
  }
}

export function minutosAte(segundos: number) {
  const min = Math.max(1, Math.ceil(segundos / 60));
  return min === 1 ? "1 minuto" : `${min} minutos`;
}

// ---------------------------------------------------------------------------
// Turnstile (Cloudflare) — opcional, só com as duas chaves definidas.
// ---------------------------------------------------------------------------

export function siteKeyTurnstile(): string | null {
  const site = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return site && process.env.TURNSTILE_SECRET_KEY ? site : null;
}

/**
 * true = passou (ou Turnstile desligado). Falha da Cloudflare (rede/timeout)
 * deixa passar com aviso no log: os limites por IP/e-mail continuam valendo
 * e uma queda deles não pode trancar todo mundo fora.
 */
export async function verificarTurnstile(formData: FormData, ip: string): Promise<boolean> {
  const segredo = process.env.TURNSTILE_SECRET_KEY;
  if (!segredo || !siteKeyTurnstile()) return true;
  const resposta = formData.get("cf-turnstile-response");
  if (typeof resposta !== "string" || !resposta) return false;
  try {
    const corpo = new URLSearchParams({ secret: segredo, response: resposta });
    if (ip !== "desconhecido") corpo.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: corpo,
      signal: AbortSignal.timeout(5000),
    });
    const dados = (await r.json()) as { success?: boolean };
    return dados.success === true;
  } catch (erro) {
    log.warn("turnstile.indisponivel", { erro });
    return true;
  }
}

// ---------------------------------------------------------------------------
// Origem do cadastro — cookie `hydra_utm` gravado pela landing.
// ---------------------------------------------------------------------------

const esquemaUtm = z.object({
  utm_source: z.string().optional(),
  utm_medium: z.string().optional(),
  utm_campaign: z.string().optional(),
  referrer: z.string().optional(),
});

function limpar(v: string | undefined, max = 200) {
  const t = v?.trim();
  return t ? t.slice(0, max) : null;
}

export async function lerOrigemCadastro() {
  const vazio = { utmSource: null, utmMedium: null, utmCampaign: null, referrer: null };
  try {
    const bruto = (await cookies()).get("hydra_utm")?.value;
    if (!bruto) return vazio;
    let json: unknown;
    try {
      json = JSON.parse(bruto);
    } catch {
      json = JSON.parse(decodeURIComponent(bruto));
    }
    const r = esquemaUtm.safeParse(json);
    if (!r.success) return vazio;
    return {
      utmSource: limpar(r.data.utm_source),
      utmMedium: limpar(r.data.utm_medium),
      utmCampaign: limpar(r.data.utm_campaign),
      referrer: limpar(r.data.referrer, 500),
    };
  } catch {
    return vazio;
  }
}
