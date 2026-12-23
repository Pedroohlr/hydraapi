import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import type { Papel } from "@prisma/client";

/**
 * Sessão = JWT HS256 num cookie httpOnly. O JWT só diz QUEM é; papel,
 * bloqueio e saldo são sempre relidos do banco (`guarda.ts`). A revogação é
 * por `sessaoVersao`: o número vai dentro do token e `usuarioAtual` recusa
 * token com versão diferente da do banco ("sair de todos", troca de senha,
 * bloqueio, troca de papel).
 *
 * Este módulo NÃO importa Prisma nem `server-only`: o `proxy.ts` usa as
 * mesmas funções de leitura/renovação do token.
 */

const encoder = new TextEncoder();
const ALGORITMO = "HS256";

/** Validade do token. Renovação deslizante: reemitido após metade disso. */
export const VALIDADE_SESSAO_SEG = 60 * 60 * 24 * 14;
export const RENOVAR_APOS_SEG = VALIDADE_SESSAO_SEG / 2;
/** Teto absoluto desde o login: depois disso, só entrando de novo. */
export const VIDA_MAXIMA_SESSAO_SEG = 60 * 60 * 24 * 90;

const producao = process.env.NODE_ENV === "production";

/** `__Host-` exige Secure + Path=/ + sem Domain — impede cookie de subdomínio sobrescrever. */
export const NOME_COOKIE_SESSAO = producao ? "__Host-sessao" : "sessao";

export const CUSTO_BCRYPT = 12;
export const SENHA_MIN = 8;
/** bcrypt ignora tudo depois do 72º byte — senha maior daria falsa sensação de força. */
export const SENHA_MAX_BYTES = 72;

/**
 * Hash bcrypt (custo 12) de um valor aleatório descartado. Usado quando o
 * e-mail não existe, para o login levar o mesmo tempo nos dois casos e não
 * revelar quais e-mails têm conta.
 */
const HASH_FICTICIO = "$2b$12$VjpjCX8/s9m.q63Zy9VQ3Onapwgua8TBcLgIHscE5pTXy9.0Fm2I.";

/**
 * Em função, não no topo do módulo: `next build` roda com NODE_ENV=production
 * e o segredo só existe em runtime. Falha fechada: sem segredo em produção
 * não há sessão válida (leitura devolve null, emissão lança).
 */
function segredo(): Uint8Array | null {
  const chave = process.env.JWT_SECRET;
  if (chave) return encoder.encode(chave);
  if (producao) {
    console.error(
      JSON.stringify({ t: new Date().toISOString(), nivel: "error", evento: "auth.sem_jwt_secret" }),
    );
    return null;
  }
  return encoder.encode("dev-secret-nao-use-em-producao");
}

export type Sessao = {
  sub: string;
  papel: Papel;
  email: string;
  /** `Usuario.sessaoVersao` no momento da emissão. */
  ver: number;
  /** Epoch (s) do login original — limita a renovação deslizante. */
  ini: number;
  iat?: number;
  exp?: number;
};

export type DadosSessao = {
  id: string;
  papel: Papel;
  email: string;
  sessaoVersao: number;
};

export function bytesSenha(senha: string) {
  return encoder.encode(senha).length;
}

export async function hashSenha(senha: string) {
  return bcrypt.hash(senha, CUSTO_BCRYPT);
}

/**
 * Compara em tempo constante em relação à existência do usuário: sem hash,
 * compara contra o hash fictício e devolve false.
 */
export async function verificarSenha(senha: string, hash: string | null | undefined) {
  if (bytesSenha(senha) > 256) {
    await bcrypt.compare("x", HASH_FICTICIO);
    return false;
  }
  if (!hash) {
    await bcrypt.compare(senha, HASH_FICTICIO);
    return false;
  }
  try {
    return await bcrypt.compare(senha, hash);
  } catch {
    return false;
  }
}

/** Hash antigo (custo < 12) — vale regravar no próximo login bem-sucedido. */
export function hashPrecisaAtualizar(hash: string) {
  try {
    return bcrypt.getRounds(hash) < CUSTO_BCRYPT;
  } catch {
    return false;
  }
}

export function opcoesCookieSessao() {
  return {
    httpOnly: true,
    secure: producao,
    sameSite: "lax" as const,
    path: "/",
    maxAge: VALIDADE_SESSAO_SEG,
  };
}

/** Assina o token. Lança sem JWT_SECRET em produção. */
export async function assinarSessao(dados: Omit<Sessao, "iat" | "exp">) {
  const chave = segredo();
  if (!chave) throw new Error("JWT_SECRET precisa estar definido em produção");
  return new SignJWT({ papel: dados.papel, email: dados.email, ver: dados.ver, ini: dados.ini })
    .setProtectedHeader({ alg: ALGORITMO, typ: "JWT" })
    .setSubject(dados.sub)
    .setIssuedAt()
    .setExpirationTime(`${VALIDADE_SESSAO_SEG}s`)
    .sign(chave);
}

/** Valida assinatura, algoritmo, expiração e formato. Nunca lança. */
export async function lerTokenSessao(token: string | undefined | null): Promise<Sessao | null> {
  if (!token) return null;
  const chave = segredo();
  if (!chave) return null;
  try {
    const { payload } = await jwtVerify(token, chave, { algorithms: [ALGORITMO] });
    if (
      typeof payload.sub !== "string" ||
      (payload.papel !== "CLIENTE" && payload.papel !== "ADMIN") ||
      typeof payload.email !== "string" ||
      typeof payload.ver !== "number" ||
      typeof payload.iat !== "number"
    ) {
      return null;
    }
    const ini = typeof payload.ini === "number" ? payload.ini : payload.iat;
    if (Date.now() / 1000 - ini > VIDA_MAXIMA_SESSAO_SEG) return null;
    return {
      sub: payload.sub,
      papel: payload.papel,
      email: payload.email,
      ver: payload.ver,
      ini,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/** Passou da metade da validade e ainda dentro do teto absoluto? */
export function sessaoDeveRenovar(sessao: Sessao) {
  if (!sessao.iat) return false;
  const agora = Date.now() / 1000;
  return agora - sessao.iat > RENOVAR_APOS_SEG && agora - sessao.ini < VIDA_MAXIMA_SESSAO_SEG;
}

/**
 * Emite a sessão no cookie. Só funciona em Server Action / Route Handler.
 * `ini` preservado quando é só reemissão (ex.: troca de senha no próprio
 * dispositivo), para o teto absoluto continuar valendo.
 */
export async function criarSessao(usuario: DadosSessao, opcoes?: { ini?: number }) {
  const token = await assinarSessao({
    sub: usuario.id,
    papel: usuario.papel,
    email: usuario.email,
    ver: usuario.sessaoVersao,
    ini: opcoes?.ini ?? Math.floor(Date.now() / 1000),
  });
  const store = await cookies();
  store.set(NOME_COOKIE_SESSAO, token, opcoesCookieSessao());
}

export async function encerrarSessao() {
  const store = await cookies();
  // `__Host-` só é apagado com os mesmos atributos (Secure, Path=/).
  store.set(NOME_COOKIE_SESSAO, "", { ...opcoesCookieSessao(), maxAge: 0 });
}

export async function getSessao(): Promise<Sessao | null> {
  const store = await cookies();
  return lerTokenSessao(store.get(NOME_COOKIE_SESSAO)?.value);
}

/**
 * IP do cliente. Por padrão o primeiro de `x-forwarded-for` (o proxy reverso
 * do Easypanel/Traefik preenche). Atrás de Cloudflare, defina
 * `IP_HEADER=cf-connecting-ip` — o primeiro IP do XFF pode ser forjado pelo
 * cliente quando o proxy só acrescenta ao cabeçalho existente.
 */
export async function ipCliente(): Promise<string> {
  const h = await headers();
  const preferido = process.env.IP_HEADER?.trim().toLowerCase();
  if (preferido) {
    const v = h.get(preferido)?.split(",")[0]?.trim();
    if (v) return v.slice(0, 64);
  }
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff.slice(0, 64);
  const real = h.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  return "desconhecido";
}
