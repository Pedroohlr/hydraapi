import { HydraWebhookError } from "./erros.js";
import { obterCrypto } from "./cripto.js";
import type { EventoWebhook } from "./tipos.js";

export interface OpcoesVerificacao {
  /** Diferença máxima, em segundos, entre o `t` da assinatura e agora (padrão 300). 0 desliga. */
  toleranciaSeg?: number;
  /** Relógio atual em segundos Unix (para testes). */
  agoraSeg?: number;
}

const codificador = new TextEncoder();

function paraBytes(corpo: string | Uint8Array | ArrayBuffer): Uint8Array {
  if (typeof corpo === "string") return codificador.encode(corpo);
  if (corpo instanceof Uint8Array) return corpo;
  if (corpo instanceof ArrayBuffer) return new Uint8Array(corpo);
  throw new HydraWebhookError("corpo_invalido", "Passe o corpo BRUTO da requisição (string, Uint8Array ou ArrayBuffer).");
}

function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação em tempo constante (para o mesmo tamanho). */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `t=1700000000,v1=abc...[,v1=def...]` → { t, assinaturas }. */
function lerCabecalho(cabecalho: string): { t: number; v1: string[] } | null {
  let t: number | null = null;
  const v1: string[] = [];
  for (const parte of cabecalho.split(",")) {
    const i = parte.indexOf("=");
    if (i <= 0) continue;
    const k = parte.slice(0, i).trim();
    const v = parte.slice(i + 1).trim();
    if (k === "t" && /^\d+$/.test(v)) t = Number(v);
    else if (k === "v1" && /^[0-9a-f]+$/i.test(v)) v1.push(v.toLowerCase());
  }
  return t === null || v1.length === 0 ? null : { t, v1 };
}

/**
 * Confere o header `Hydra-Signature` de um webhook e devolve o evento já
 * parseado. Lança `HydraWebhookError` se a assinatura não bater ou estiver
 * fora da tolerância de tempo (proteção contra replay).
 *
 * Use SEMPRE o corpo bruto, exatamente como chegou (antes de qualquer
 * `JSON.parse`): reserializar muda bytes e invalida a assinatura.
 * Funciona em Node 18+, navegadores e runtimes edge (WebCrypto).
 */
export async function verificarWebhook(
  corpoBruto: string | Uint8Array | ArrayBuffer,
  cabecalhoAssinatura: string | null | undefined,
  segredo: string,
  opcoes: OpcoesVerificacao = {},
): Promise<EventoWebhook> {
  if (!segredo) throw new HydraWebhookError("assinatura_invalida", "Segredo do webhook (whsec_...) não informado.");
  if (!cabecalhoAssinatura) throw new HydraWebhookError("assinatura_ausente", "Header Hydra-Signature ausente.");
  const lido = lerCabecalho(cabecalhoAssinatura);
  if (!lido) throw new HydraWebhookError("assinatura_invalida", "Header Hydra-Signature malformado.");

  const tolerancia = opcoes.toleranciaSeg ?? 300;
  const agora = opcoes.agoraSeg ?? Math.floor(Date.now() / 1000);
  if (tolerancia > 0 && Math.abs(agora - lido.t) > tolerancia) {
    throw new HydraWebhookError("timestamp_expirado", "Assinatura fora da janela de tempo permitida.");
  }

  const corpo = paraBytes(corpoBruto);
  const prefixo = codificador.encode(`${lido.t}.`);
  const mensagem = new Uint8Array(prefixo.length + corpo.length);
  mensagem.set(prefixo, 0);
  mensagem.set(corpo, prefixo.length);

  const { subtle } = await obterCrypto();
  const chave = await subtle.importKey("raw", codificador.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const esperado = hex(await subtle.sign("HMAC", chave, mensagem));

  let ok = false;
  for (const v of lido.v1) ok = iguais(esperado, v) || ok;
  if (!ok) throw new HydraWebhookError("assinatura_invalida", "Assinatura do webhook não confere.");

  try {
    return JSON.parse(new TextDecoder().decode(corpo)) as EventoWebhook;
  } catch {
    throw new HydraWebhookError("corpo_invalido", "Corpo do webhook não é um JSON válido.");
  }
}
