import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { prisma } from "./prisma";
import type { ModoApi, Usuario } from "@prisma/client";

/**
 * Chave de API do cliente. Diferente de senha, chave de API tem entropia alta
 * de propósito (24 bytes aleatórios) — por isso o hash aqui é SHA-256 (rápido,
 * pra consulta não pesar a cada chamada), não bcrypt. bcrypt é pra senha
 * curta e de baixa entropia, onde o custo computacional é a defesa; aqui a
 * defesa já é o tamanho da chave.
 */

const PREFIXO = "hyd_live_";
/** Chaves do sandbox: mesmos endpoints, nada de dinheiro real. */
const PREFIXO_TESTE = "hyd_test_";

export const ESCOPOS = ["leitura", "compra"] as const;
export type Escopo = (typeof ESCOPOS)[number];
export const MAX_IPS_POR_CHAVE = 20;
/** Teto do limite diário configurável (R$ 100.000). */
export const MAX_LIMITE_DIARIO_CENTAVOS = 10_000_000;

export type OpcoesChave = {
  modo?: ModoApi;
  escopos?: Escopo[];
  limiteDiarioCentavos?: number | null;
  ipsPermitidos?: string[];
};

/** O que a API precisa saber da chave que autenticou a chamada. */
export type ChaveAutenticada = {
  id: string;
  modo: ModoApi;
  escopos: string[];
  limiteDiarioCentavos: number | null;
  ipsPermitidos: string[];
};

/** Máximo de chaves ATIVAS (não revogadas) por conta. */
export const MAX_CHAVES_ATIVAS = 10;

/** Tamanho máximo do nome da chave. */
export const MAX_NOME_CHAVE = 60;

/** `ultimoUsoEm` é gravado no máximo uma vez por minuto por chave. */
const INTERVALO_ULTIMO_USO_MS = 60_000;

function hash(chave: string): string {
  return createHash("sha256").update(chave).digest("hex");
}

/** Gera a chave em texto puro — só existe aqui, nunca mais depois disso. */
function gerarChaveBruta(modo: ModoApi = "LIVE"): string {
  return (modo === "TESTE" ? PREFIXO_TESTE : PREFIXO) + randomBytes(24).toString("base64url");
}

/* ----------------------------------------------------------- IPs permitidos */

function ipv4ParaNumero(ip: string): number | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const parte of p) {
    if (!/^\d{1,3}$/.test(parte)) return null;
    const v = Number(parte);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

/** Aceita IPv4, IPv4/CIDR (ex.: 203.0.113.0/24) e IPv6 exato. */
export function normalizarIpPermitido(bruto: string): string | null {
  const v = bruto.trim().toLowerCase();
  if (!v) return null;
  const [ip, mascara] = v.split("/");
  if (ipv4ParaNumero(ip) !== null) {
    if (mascara === undefined) return ip;
    const m = Number(mascara);
    return Number.isInteger(m) && m >= 8 && m <= 32 ? `${ip}/${m}` : null;
  }
  if (/^[0-9a-f:]+$/.test(ip) && ip.includes(":") && mascara === undefined) return ip;
  return null;
}

export function ipPermitido(ip: string, lista: string[]): boolean {
  if (lista.length === 0) return true;
  const alvo = ip.trim().toLowerCase().replace(/^::ffff:/, "");
  const num = ipv4ParaNumero(alvo);
  return lista.some((item) => {
    const [base, mascara] = item.split("/");
    if (mascara === undefined) return base === alvo;
    const b = ipv4ParaNumero(base);
    if (b === null || num === null) return false;
    const bits = Number(mascara);
    const m = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return ((b & m) >>> 0) === ((num & m) >>> 0);
  });
}

export class LimiteDeChaves extends Error {
  constructor() {
    super(
      `Você já tem ${MAX_CHAVES_ATIVAS} chaves ativas. Revogue uma que não usa mais para gerar outra.`,
    );
    this.name = "LimiteDeChaves";
  }
}

export type ResultadoCriarChave =
  | { ok: true; id: string; nome: string; prefixo: string; chave: string }
  | { ok: false; erro: string };

/**
 * Cria uma chave respeitando o limite de chaves ativas. O lock por usuário
 * (advisory lock da transação) impede que dois cliques simultâneos passem
 * juntos pela contagem.
 */
export async function criarChaveApiLimitada(
  usuarioId: string,
  nomeBruto: string,
  opcoes: OpcoesChave = {},
): Promise<ResultadoCriarChave> {
  const nome = nomeBruto.trim().slice(0, MAX_NOME_CHAVE) || "Chave padrão";
  const modo = opcoes.modo ?? "LIVE";
  const escopos = opcoes.escopos?.length ? [...new Set(opcoes.escopos)] : [...ESCOPOS];
  const bruta = gerarChaveBruta(modo);

  try {
    const registro = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"chave-api:" + usuarioId}))`;
      const ativas = await tx.chaveApi.count({ where: { usuarioId, revogadaEm: null } });
      if (ativas >= MAX_CHAVES_ATIVAS) throw new LimiteDeChaves();
      return tx.chaveApi.create({
        data: {
          usuarioId,
          nome,
          chaveHash: hash(bruta),
          prefixo: bruta.slice(0, PREFIXO.length + 6),
          modo,
          escopos,
          limiteDiarioCentavos: opcoes.limiteDiarioCentavos ?? null,
          ipsPermitidos: opcoes.ipsPermitidos ?? [],
        },
      });
    });
    // Única vez que a chave em texto puro existe fora da memória do cliente.
    return { ok: true, id: registro.id, nome: registro.nome, prefixo: registro.prefixo, chave: bruta };
  } catch (erro) {
    if (erro instanceof LimiteDeChaves) return { ok: false, erro: erro.message };
    throw erro;
  }
}

/**
 * Compatibilidade com chamadores antigos: mesma forma de retorno de antes,
 * mas respeitando o limite (lança `LimiteDeChaves`).
 */
export async function criarChaveApi(usuarioId: string, nome: string) {
  const r = await criarChaveApiLimitada(usuarioId, nome);
  if (!r.ok) throw new LimiteDeChaves();
  return r;
}

/** Revoga a chave; devolve `false` se não existia, era de outro ou já estava revogada. */
export async function revogarChaveApi(usuarioId: string, chaveId: string): Promise<boolean> {
  const r = await prisma.chaveApi.updateMany({
    where: { id: chaveId, usuarioId, revogadaEm: null },
    data: { revogadaEm: new Date() },
  });
  return r.count > 0;
}

export async function listarChavesApi(usuarioId: string) {
  return prisma.chaveApi.findMany({
    where: { usuarioId },
    orderBy: [{ revogadaEm: { sort: "desc", nulls: "first" } }, { criadoEm: "desc" }],
    select: {
      id: true,
      nome: true,
      prefixo: true,
      criadoEm: true,
      ultimoUsoEm: true,
      revogadaEm: true,
      modo: true,
      escopos: true,
      limiteDiarioCentavos: true,
      ipsPermitidos: true,
    },
  });
}

/**
 * Autentica uma chamada da API pública pelo header `X-Api-Key` (aceita também
 * `Authorization: Bearer <chave>`). Atualiza `ultimoUsoEm` best-effort e no
 * máximo uma vez por minuto — sem isso, cada chamada viraria uma escrita.
 */
export async function autenticarApiKey(
  req: Request,
): Promise<{ usuario: Usuario; chave: ChaveAutenticada } | null> {
  const chave = extrairChave(req);
  if (!chave || !(chave.startsWith(PREFIXO) || chave.startsWith(PREFIXO_TESTE)) || chave.length > 200) return null;

  const registro = await prisma.chaveApi.findUnique({
    where: { chaveHash: hash(chave) },
    include: { usuario: true },
  });
  if (!registro || registro.revogadaEm) return null;

  const agora = Date.now();
  if (!registro.ultimoUsoEm || agora - registro.ultimoUsoEm.getTime() >= INTERVALO_ULTIMO_USO_MS) {
    const limite = new Date(agora - INTERVALO_ULTIMO_USO_MS);
    prisma.chaveApi
      .updateMany({
        where: {
          id: registro.id,
          OR: [{ ultimoUsoEm: null }, { ultimoUsoEm: { lt: limite } }],
        },
        data: { ultimoUsoEm: new Date(agora) },
      })
      .catch(() => undefined);
  }

  return {
    usuario: registro.usuario,
    chave: {
      id: registro.id,
      modo: registro.modo,
      escopos: registro.escopos,
      limiteDiarioCentavos: registro.limiteDiarioCentavos,
      ipsPermitidos: registro.ipsPermitidos,
    },
  };
}

function extrairChave(req: Request): string | null {
  const direta = req.headers.get("x-api-key")?.trim();
  if (direta) return direta;
  const auth = req.headers.get("authorization")?.trim();
  const m = auth?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}
