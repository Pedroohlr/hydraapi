import "server-only";

/**
 * Chave do fornecedor (meusms): SÓ por variável de ambiente. Antes existia um
 * `.data/config.json` com prioridade sobre o env — um arquivo esquecido na
 * imagem de deploy sobrescreveria a chave de produção, e trocar a chave por
 * outra conta faria todo pedido ativo virar 404 e cair em estorno em massa.
 */

export const API_BASE = process.env.MEUSMS_API_BASE || "https://meusms.com/api/v1";

export async function obterApiKey(): Promise<string | null> {
  return process.env.MEUSMS_API_KEY?.trim() || null;
}

/** Mostra só o começo e o fim da chave, pra confirmar qual está ativa. */
export function mascararChave(chave: string): string {
  if (chave.length <= 10) return "•".repeat(chave.length);
  return `${chave.slice(0, 5)}${"•".repeat(12)}${chave.slice(-4)}`;
}
