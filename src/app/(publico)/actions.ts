"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  criarSessao,
  encerrarSessao,
  hashPrecisaAtualizar,
  hashSenha,
  ipCliente,
  verificarSenha,
} from "@/lib/auth";
import { consumirLimite } from "@/lib/limite-taxa";
import {
  enviarNovoAcesso,
  enviarRecuperacaoSenha,
  enviarSenhaAlterada,
  enviarVerificacaoEmail,
} from "@/lib/email";
import { consumirToken, invalidarTokens } from "@/lib/tokens-conta";
import { log } from "@/lib/log";
import { ATUALIZACAO_LEGAL } from "@/lib/empresa";
import {
  destinoSeguro,
  esquemaEmail,
  esquemaSenhaNova,
  lerOrigemCadastro,
  minutosAte,
  verificarTurnstile,
} from "./seguranca";

export type ResultadoAuth = { erro: string; email?: string } | undefined;
export type ResultadoRecuperacao = { erro: string } | { ok: true } | undefined;

const MIN = 60 * 1000;
const ERRO_TURNSTILE = "Não conseguimos confirmar que você é humano. Tente de novo.";

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------

const esquemaCadastro = z.object({
  nome: z.string().trim().min(2, "Diga seu nome.").max(80, "Nome longo demais."),
  email: esquemaEmail,
  senha: esquemaSenhaNova,
});

export async function cadastrar(
  _anterior: ResultadoAuth,
  formData: FormData,
): Promise<ResultadoAuth> {
  const emailDigitado = String(formData.get("email") ?? "").slice(0, 254);
  const parse = esquemaCadastro.safeParse({
    nome: formData.get("nome"),
    email: formData.get("email"),
    senha: formData.get("senha"),
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message, email: emailDigitado };
  const { nome, email, senha } = parse.data;
  if (formData.get("aceiteTermos") !== "on") {
    return {
      erro: "Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.",
      email: emailDigitado,
    };
  }

  const ip = await ipCliente();
  const limite = await consumirLimite(`cadastro:ip:${ip}`, 5, 60 * MIN);
  if (limite.excedeu) {
    return {
      erro: `Muitos cadastros a partir desta rede. Tente de novo em ${minutosAte(limite.retryAfter)}.`,
      email: emailDigitado,
    };
  }
  if (!(await verificarTurnstile(formData, ip))) return { erro: ERRO_TURNSTILE, email: emailDigitado };

  // Mensagem propositalmente vaga: não confirma de forma explícita que o
  // e-mail tem conta (o limite por IP acima segura varredura em massa).
  const ERRO_EXISTENTE =
    "Não foi possível criar a conta com esse e-mail. Se você já tem cadastro, entre ou recupere sua senha.";
  if (await prisma.usuario.findUnique({ where: { email }, select: { id: true } })) {
    return { erro: ERRO_EXISTENTE, email: emailDigitado };
  }

  const origem = await lerOrigemCadastro();
  let usuario;
  try {
    usuario = await prisma.usuario.create({
      data: {
        nome,
        email,
        senhaHash: await hashSenha(senha),
        // Admin nunca nasce do cadastro público: só via scripts/criar-admin.ts.
        papel: "CLIENTE",
        ...origem,
        ipCadastro: ip,
        ultimoLoginEm: new Date(),
        ultimoIp: ip,
        // Opt-in de marketing (LGPD): só com a caixa marcada, com a data.
        ...(formData.get("aceiteNovidades") === "on" ? { emailMarketing: true, emailMarketingEm: new Date() } : {}),
      },
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      return { erro: ERRO_EXISTENTE, email: emailDigitado };
    }
    throw erro;
  }

  // Registro do aceite (versão vigente dos documentos legais) no log.
  log.info("conta.cadastro", {
    usuarioId: usuario.id,
    utmSource: origem.utmSource,
    aceiteTermos: ATUALIZACAO_LEGAL.iso,
  });
  const destinatario = { id: usuario.id, email: usuario.email, nome: usuario.nome };
  after(() => enviarVerificacaoEmail(destinatario));

  await criarSessao(usuario);
  redirect("/app");
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

const esquemaLogin = z.object({
  email: esquemaEmail,
  senha: z.string().min(1, "Digite sua senha.").max(256, "E-mail ou senha incorretos."),
  voltar: z.string().max(512).optional(),
});

export async function entrar(
  _anterior: ResultadoAuth,
  formData: FormData,
): Promise<ResultadoAuth> {
  const emailDigitado = String(formData.get("email") ?? "").slice(0, 254);
  const parse = esquemaLogin.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
    voltar: formData.get("voltar") || undefined,
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message, email: emailDigitado };
  const { email, senha, voltar } = parse.data;

  const ip = await ipCliente();
  const [porIp, porEmail] = await Promise.all([
    consumirLimite(`login:ip:${ip}`, 20, 15 * MIN),
    consumirLimite(`login:email:${email}`, 8, 15 * MIN),
  ]);
  if (porIp.excedeu || porEmail.excedeu) {
    const espera = Math.max(porIp.retryAfter, porEmail.retryAfter);
    log.warn("auth.login_limite", { ip, porIp: porIp.excedeu, porEmail: porEmail.excedeu });
    return {
      erro: `Muitas tentativas. Por segurança, tente de novo em ${minutosAte(espera)}.`,
      email: emailDigitado,
    };
  }
  if (!(await verificarTurnstile(formData, ip))) return { erro: ERRO_TURNSTILE, email: emailDigitado };

  const usuario = await prisma.usuario.findUnique({ where: { email } });
  // Sempre roda o bcrypt (contra um hash fictício quando não há usuário):
  // o tempo de resposta não pode revelar quais e-mails têm conta.
  const senhaOk = await verificarSenha(senha, usuario?.senhaHash);

  // Mensagem única para e-mail inexistente e senha errada.
  if (!usuario || !senhaOk) {
    return { erro: "E-mail ou senha incorretos.", email: emailDigitado };
  }

  await prisma.usuario.update({
    where: { id: usuario.id },
    data: {
      ultimoLoginEm: new Date(),
      ultimoIp: ip,
      // Hash antigo (custo 10) é regravado com custo 12 sem o cliente notar.
      ...(hashPrecisaAtualizar(usuario.senhaHash) ? { senhaHash: await hashSenha(senha) } : {}),
    },
  });

  // Entrada de um IP diferente do último: avisa o titular (sem bloquear).
  if (usuario.ultimoIp && usuario.ultimoIp !== ip && ip !== "desconhecido" && !usuario.email.endsWith(".invalid")) {
    const userAgent = (await headers()).get("user-agent");
    const aviso = { usuarioId: usuario.id, ip, userAgent };
    after(() => enviarNovoAcesso(aviso));
  }

  await criarSessao(usuario);
  redirect(destinoSeguro(voltar, usuario.papel === "ADMIN" ? "/admin" : "/app"));
}

export async function sair() {
  await encerrarSessao();
  redirect("/entrar");
}

// ---------------------------------------------------------------------------
// Recuperação de senha
// ---------------------------------------------------------------------------

/**
 * Resposta SEMPRE igual (exista ou não a conta) e o envio vai para depois da
 * resposta (`after`), para nem o tempo denunciar.
 */
export async function solicitarRecuperacao(
  _anterior: ResultadoRecuperacao,
  formData: FormData,
): Promise<ResultadoRecuperacao> {
  const parse = esquemaEmail.safeParse(formData.get("email"));
  if (!parse.success) return { erro: parse.error.issues[0]!.message };
  const email = parse.data;

  const ip = await ipCliente();
  const porIp = await consumirLimite(`recuperar:ip:${ip}`, 5, 15 * MIN);
  if (porIp.excedeu) {
    return { erro: `Muitas solicitações. Tente de novo em ${minutosAte(porIp.retryAfter)}.` };
  }
  if (!(await verificarTurnstile(formData, ip))) return { erro: ERRO_TURNSTILE };

  after(async () => {
    try {
      // Limite por e-mail aplicado em silêncio: evita usar o formulário para
      // lotar a caixa de alguém, sem revelar nada a quem pediu.
      const porEmail = await consumirLimite(`recuperar:email:${email}`, 3, 60 * MIN);
      if (porEmail.excedeu) return;
      const usuario = await prisma.usuario.findUnique({
        where: { email },
        select: { id: true, email: true, nome: true },
      });
      if (!usuario) return;
      await enviarRecuperacaoSenha(usuario);
    } catch (erro) {
      log.error("auth.recuperacao_falhou", { erro });
    }
  });

  return { ok: true };
}

const esquemaRedefinir = z
  .object({
    token: z.string().min(1, "Link inválido."),
    senha: esquemaSenhaNova,
    confirmacao: z.string(),
  })
  .refine((d) => d.senha === d.confirmacao, { message: "As senhas não conferem." });

export async function redefinirSenha(
  _anterior: ResultadoAuth,
  formData: FormData,
): Promise<ResultadoAuth> {
  const parse = esquemaRedefinir.safeParse({
    token: formData.get("token"),
    senha: formData.get("senha"),
    confirmacao: formData.get("confirmacao"),
  });
  // Valida a senha ANTES de consumir o token: senha fraca não queima o link.
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const ip = await ipCliente();
  const limite = await consumirLimite(`redefinir:ip:${ip}`, 10, 15 * MIN);
  if (limite.excedeu) {
    return { erro: `Muitas tentativas. Tente de novo em ${minutosAte(limite.retryAfter)}.` };
  }

  const consumo = await consumirToken("RECUPERAR_SENHA", parse.data.token);
  if (!consumo) {
    return { erro: "Este link é inválido, expirou ou já foi usado. Peça um novo." };
  }

  const atual = await prisma.usuario.findUnique({ where: { id: consumo.usuarioId } });
  if (!atual) return { erro: "Este link é inválido, expirou ou já foi usado. Peça um novo." };

  const usuario = await prisma.usuario.update({
    where: { id: atual.id },
    data: {
      senhaHash: await hashSenha(parse.data.senha),
      // Derruba todas as sessões abertas (inclusive a de quem invadiu).
      sessaoVersao: { increment: 1 },
      // Recebeu o link no e-mail: isso prova que o e-mail é dele.
      emailVerificadoEm: atual.emailVerificadoEm ?? new Date(),
    },
  });
  await invalidarTokens(usuario.id, "RECUPERAR_SENHA");
  log.info("conta.senha_redefinida", { usuarioId: usuario.id });

  const destinatario = { id: usuario.id, email: usuario.email, nome: usuario.nome };
  after(() => enviarSenhaAlterada(destinatario));

  redirect("/entrar?senha=redefinida");
}
