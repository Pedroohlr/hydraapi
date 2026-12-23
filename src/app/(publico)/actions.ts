"use server";

import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { criarSessao, encerrarSessao, hashSenha, verificarSenha } from "@/lib/auth";

export type ResultadoAuth = { erro: string } | undefined;

const esquemaCadastro = z.object({
  nome: z.string().trim().min(2, "Diga seu nome."),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  senha: z.string().min(8, "A senha precisa de pelo menos 8 caracteres."),
});

export async function cadastrar(
  _anterior: ResultadoAuth,
  formData: FormData,
): Promise<ResultadoAuth> {
  const parse = esquemaCadastro.safeParse({
    nome: formData.get("nome"),
    email: formData.get("email"),
    senha: formData.get("senha"),
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const { nome, email, senha } = parse.data;

  if (await prisma.usuario.findUnique({ where: { email } })) {
    return { erro: "Já existe uma conta com esse e-mail." };
  }

  // O primeiro cadastro do sistema é o dono: sem isso não haveria como
  // entrar no admin numa instalação nova.
  const primeiro = (await prisma.usuario.count()) === 0;

  const usuario = await prisma.usuario.create({
    data: {
      nome,
      email,
      senhaHash: await hashSenha(senha),
      papel: primeiro ? "ADMIN" : "CLIENTE",
      // A verificação é pedida depois, não bloqueia o uso.
      tokenVerificacao: randomBytes(24).toString("hex"),
    },
  });

  await criarSessao({ sub: usuario.id, papel: usuario.papel, email: usuario.email });
  redirect(primeiro ? "/admin" : "/app");
}

const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  senha: z.string().min(1, "Digite sua senha."),
  voltar: z.string().optional(),
});

export async function entrar(
  _anterior: ResultadoAuth,
  formData: FormData,
): Promise<ResultadoAuth> {
  const parse = esquemaLogin.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
    voltar: formData.get("voltar") || undefined,
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const { email, senha, voltar } = parse.data;
  const usuario = await prisma.usuario.findUnique({ where: { email } });

  // Mensagem única para e-mail inexistente e senha errada: dizer qual dos
  // dois falhou entrega quais e-mails têm conta.
  if (!usuario || !(await verificarSenha(senha, usuario.senhaHash))) {
    return { erro: "E-mail ou senha incorretos." };
  }

  await criarSessao({ sub: usuario.id, papel: usuario.papel, email: usuario.email });

  const destino =
    voltar && voltar.startsWith("/") && !voltar.startsWith("//")
      ? voltar
      : usuario.papel === "ADMIN"
        ? "/admin"
        : "/app";
  redirect(destino);
}

export async function sair() {
  await encerrarSessao();
  redirect("/entrar");
}
