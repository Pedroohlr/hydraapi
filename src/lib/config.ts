import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Como o painel roda local, a chave da API fica num arquivo JSON dentro de
 * `.data/` (ignorado pelo git) pra poder ser trocada pela própria interface.
 * Se o arquivo não existir, cai pra variável de ambiente.
 */

const DIR_DADOS = path.join(process.cwd(), ".data");
const ARQUIVO_CONFIG = path.join(DIR_DADOS, "config.json");

export const API_BASE = process.env.MEUSMS_API_BASE || "https://meusms.com/api/v1";

type ConfigSalva = { apiKey?: string };

async function lerArquivo(): Promise<ConfigSalva> {
  try {
    return JSON.parse(await readFile(ARQUIVO_CONFIG, "utf8")) as ConfigSalva;
  } catch {
    return {};
  }
}

export async function obterApiKey(): Promise<string | null> {
  const { apiKey } = await lerArquivo();
  if (apiKey?.trim()) return apiKey.trim();
  const doAmbiente = process.env.MEUSMS_API_KEY?.trim();
  return doAmbiente || null;
}

export async function salvarApiKey(apiKey: string): Promise<void> {
  await mkdir(DIR_DADOS, { recursive: true });
  await writeFile(
    ARQUIVO_CONFIG,
    JSON.stringify({ apiKey: apiKey.trim() }, null, 2),
    "utf8",
  );
}

export async function apagarApiKey(): Promise<void> {
  await mkdir(DIR_DADOS, { recursive: true });
  await writeFile(ARQUIVO_CONFIG, JSON.stringify({}, null, 2), "utf8");
}

/** De onde veio a chave em uso — a UI mostra isso em Configurações. */
export async function origemApiKey(): Promise<"arquivo" | "ambiente" | "nenhuma"> {
  const { apiKey } = await lerArquivo();
  if (apiKey?.trim()) return "arquivo";
  if (process.env.MEUSMS_API_KEY?.trim()) return "ambiente";
  return "nenhuma";
}

/** Mostra só o começo e o fim da chave, pra confirmar qual está ativa. */
export function mascararChave(chave: string): string {
  if (chave.length <= 10) return "•".repeat(chave.length);
  return `${chave.slice(0, 5)}${"•".repeat(12)}${chave.slice(-4)}`;
}
