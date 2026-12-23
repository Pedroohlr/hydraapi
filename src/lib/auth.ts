import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import type { Papel } from "@prisma/client";

const encoder = new TextEncoder();

// Em função, não no topo do módulo: `next build` roda com NODE_ENV=production
// e o segredo só existe em runtime — um throw no topo quebraria o build.
function segredo() {
  const chave = process.env.JWT_SECRET;
  if (!chave && process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET precisa estar definido em produção");
  }
  return encoder.encode(chave ?? "dev-secret-nao-use-em-producao");
}

export type Sessao = {
  sub: string;
  papel: Papel;
  email: string;
};

export async function hashSenha(senha: string) {
  return bcrypt.hash(senha, 10);
}

export async function verificarSenha(senha: string, hash: string) {
  return bcrypt.compare(senha, hash);
}

export async function criarSessao(payload: Sessao) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(segredo());

  const store = await cookies();
  store.set("sessao", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function encerrarSessao() {
  const store = await cookies();
  store.delete("sessao");
}

export async function getSessao(): Promise<Sessao | null> {
  const store = await cookies();
  const token = store.get("sessao")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, segredo());
    return payload as unknown as Sessao;
  } catch {
    return null;
  }
}
