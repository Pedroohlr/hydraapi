"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirUsuario } from "@/lib/guarda";
import {
  SENHA_MAX_BYTES,
  SENHA_MIN,
  bytesSenha,
  criarSessao,
  encerrarSessao,
  getSessao,
  hashSenha,
  verificarSenha,
} from "@/lib/auth";
import { consumirLimite } from "@/lib/limite-taxa";
import { registrarAuditoria } from "@/lib/auditoria";
import { enviarSenhaAlterada, enviarVerificacaoEmail } from "@/lib/email";
import { invalidarTokens } from "@/lib/tokens-conta";
import { log } from "@/lib/log";

export type ResultadoConta = { ok: true; mensagem: string } | { ok: false; erro: string } | undefined;

const MIN = 60 * 1000;

function esperar(segundos: number) {
  const min = Math.max(1, Math.ceil(segundos / 60));
  return min === 1 ? "1 minuto" : `${min} minutos`;
}

// ---------------------------------------------------------------------------

const esquemaNome = z.string().trim().min(2, "Diga seu nome.").max(80, "Nome longo demais.");

export async function atualizarNome(_a: ResultadoConta, formData: FormData): Promise<ResultadoConta> {
  const usuario = await exigirUsuario();
  const parse = esquemaNome.safeParse(formData.get("nome"));
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };
  await prisma.usuario.update({ where: { id: usuario.id }, data: { nome: parse.data } });
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: "Nome atualizado." };
}

// ---------------------------------------------------------------------------

export async function reenviarVerificacao(): Promise<ResultadoConta> {
  const usuario = await exigirUsuario();
  if (usuario.emailVerificadoEm) return { ok: true, mensagem: "Seu e-mail já está confirmado." };
  const limite = await consumirLimite(`verificacao:usuario:${usuario.id}`, 3, 60 * MIN);
  if (limite.excedeu) {
    return { ok: false, erro: `Você já pediu alguns links. Tente de novo em ${esperar(limite.retryAfter)}.` };
  }
  const enviado = await enviarVerificacaoEmail({ id: usuario.id, email: usuario.email, nome: usuario.nome });
  if (!enviado && process.env.NODE_ENV === "production") {
    return { ok: false, erro: "Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos." };
  }
  return { ok: true, mensagem: `Enviamos um novo link para ${usuario.email}. Ele vale por 48 horas.` };
}

// ---------------------------------------------------------------------------

const esquemaTroca = z
  .object({
    atual: z.string().min(1, "Digite sua senha atual.").max(256),
    nova: z
      .string()
      .min(SENHA_MIN, `A nova senha precisa de pelo menos ${SENHA_MIN} caracteres.`)
      .refine((s) => bytesSenha(s) <= SENHA_MAX_BYTES, `A nova senha pode ter no máximo ${SENHA_MAX_BYTES} caracteres.`),
    confirmacao: z.string(),
  })
  .refine((d) => d.nova === d.confirmacao, { message: "As senhas novas não conferem." })
  .refine((d) => d.nova !== d.atual, { message: "A nova senha precisa ser diferente da atual." });

export async function trocarSenha(_a: ResultadoConta, formData: FormData): Promise<ResultadoConta> {
  const usuario = await exigirUsuario();
  const parse = esquemaTroca.safeParse({
    atual: formData.get("atual"),
    nova: formData.get("nova"),
    confirmacao: formData.get("confirmacao"),
  });
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };

  const limite = await consumirLimite(`trocar-senha:usuario:${usuario.id}`, 5, 15 * MIN);
  if (limite.excedeu) {
    return { ok: false, erro: `Muitas tentativas. Tente de novo em ${esperar(limite.retryAfter)}.` };
  }
  if (!(await verificarSenha(parse.data.atual, usuario.senhaHash))) {
    return { ok: false, erro: "Senha atual incorreta." };
  }

  const atualizado = await prisma.usuario.update({
    where: { id: usuario.id },
    data: { senhaHash: await hashSenha(parse.data.nova), sessaoVersao: { increment: 1 } },
  });
  await invalidarTokens(usuario.id, "RECUPERAR_SENHA");

  // Os outros dispositivos caem (versão nova); este continua logado.
  const sessao = await getSessao();
  await criarSessao(atualizado, { ini: sessao?.ini });

  log.info("conta.senha_trocada", { usuarioId: usuario.id });
  const destinatario = { email: atualizado.email, nome: atualizado.nome };
  after(() => enviarSenhaAlterada(destinatario));
  return { ok: true, mensagem: "Senha alterada. Os outros dispositivos foram desconectados." };
}

// ---------------------------------------------------------------------------

export async function sairDosOutrosDispositivos(): Promise<ResultadoConta> {
  const usuario = await exigirUsuario();
  const atualizado = await prisma.usuario.update({
    where: { id: usuario.id },
    data: { sessaoVersao: { increment: 1 } },
  });
  const sessao = await getSessao();
  await criarSessao(atualizado, { ini: sessao?.ini });
  log.info("conta.sair_de_todos", { usuarioId: usuario.id });
  return { ok: true, mensagem: "Pronto. Todas as outras sessões foram encerradas." };
}

// ---------------------------------------------------------------------------

/**
 * "Excluir" = anonimizar. Pedidos, pagamentos e lançamentos ficam (obrigação
 * contábil e integridade do ledger — as FKs são Restrict), mas sem dado
 * pessoal: nome, e-mail, senha e IPs somem, chaves de API são revogadas e a
 * conta fica bloqueada e sem sessão.
 */
export async function excluirConta(_a: ResultadoConta, formData: FormData): Promise<ResultadoConta> {
  const usuario = await exigirUsuario();

  if (usuario.dono) {
    return { ok: false, erro: "A conta dona da instalação não pode ser excluída por aqui." };
  }

  const limite = await consumirLimite(`excluir:usuario:${usuario.id}`, 5, 15 * MIN);
  if (limite.excedeu) {
    return { ok: false, erro: `Muitas tentativas. Tente de novo em ${esperar(limite.retryAfter)}.` };
  }

  const emailConfirmado = String(formData.get("email") ?? "").trim().toLowerCase();
  if (emailConfirmado !== usuario.email.toLowerCase()) {
    return { ok: false, erro: "O e-mail digitado não é o desta conta." };
  }
  if (!(await verificarSenha(String(formData.get("senha") ?? ""), usuario.senhaHash))) {
    return { ok: false, erro: "Senha incorreta." };
  }
  if (usuario.saldoCentavos > 0 && formData.get("cienteSaldo") !== "on") {
    return { ok: false, erro: "Confirme que está ciente de que o saldo restante será perdido." };
  }

  const senhaDescartavel = await hashSenha(randomBytes(32).toString("hex"));
  const agora = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuario.id },
      data: {
        nome: "Conta excluída",
        email: `excluida-${usuario.id}@conta-excluida.invalid`,
        senhaHash: senhaDescartavel,
        emailVerificadoEm: null,
        bloqueadoEm: agora,
        motivoBloqueio: "Conta excluída pelo titular.",
        sessaoVersao: { increment: 1 },
        ipCadastro: null,
        ultimoIp: null,
        referrer: null,
      },
    });
    await tx.chaveApi.updateMany({
      where: { usuarioId: usuario.id, revogadaEm: null },
      data: { revogadaEm: agora },
    });
    await tx.tokenUsuario.deleteMany({ where: { usuarioId: usuario.id } });
    await registrarAuditoria(
      {
        autorId: usuario.id,
        acao: "conta.excluida",
        alvoTipo: "usuario",
        alvoId: usuario.id,
        detalhes: { saldoCentavosNaExclusao: usuario.saldoCentavos, papel: usuario.papel },
      },
      tx,
    );
  });

  log.info("conta.excluida", { usuarioId: usuario.id, saldoCentavos: usuario.saldoCentavos });
  await encerrarSessao();
  redirect("/entrar?conta=excluida");
}
