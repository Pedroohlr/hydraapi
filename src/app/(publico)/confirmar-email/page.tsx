import type { Metadata } from "next";
import NextLink from "next/link";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { consumirToken } from "@/lib/tokens-conta";
import { log } from "@/lib/log";
import { registrarAuditoria } from "@/lib/auditoria";
import { enviarEmailAlterado } from "@/lib/email";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";

export const metadata: Metadata = {
  title: "Confirmar novo e-mail",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

type Resultado = { ok: true; novoEmail: string } | { ok: false; motivo: "invalido" | "em_uso" };

async function concluirTroca(token: string | undefined): Promise<Resultado> {
  const consumo = token ? await consumirToken("TROCAR_EMAIL", token) : null;
  if (!consumo?.dados) return { ok: false, motivo: "invalido" };
  const novoEmail = consumo.dados.toLowerCase();

  const antes = await prisma.usuario.findUnique({
    where: { id: consumo.usuarioId },
    select: { id: true, email: true, nome: true, bloqueadoEm: true },
  });
  if (!antes || antes.email.endsWith(".invalid")) return { ok: false, motivo: "invalido" };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: antes.id },
        data: {
          email: novoEmail,
          emailVerificadoEm: new Date(),
          // O JWT carrega o e-mail: derruba todas as sessões, entra de novo.
          sessaoVersao: { increment: 1 },
        },
      });
      await tx.tokenUsuario.deleteMany({ where: { usuarioId: antes.id, usadoEm: null } });
      await registrarAuditoria(
        { autorId: antes.id, acao: "conta.email_trocado", alvoTipo: "usuario", alvoId: antes.id, detalhes: {} },
        tx,
      );
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      return { ok: false, motivo: "em_uso" };
    }
    throw erro;
  }

  log.info("conta.email_trocado", { usuarioId: antes.id });
  const aviso = { usuarioId: antes.id, nome: antes.nome, emailAntigo: antes.email, novoEmail };
  after(() => enviarEmailAlterado(aviso));
  return { ok: true, novoEmail };
}

/**
 * Conclui a troca de e-mail pelo link enviado ao endereço NOVO. Confirma no
 * GET pelo mesmo motivo de /verificar-email: só quem recebeu o link no novo
 * endereço consegue chegar aqui.
 */
export default async function ConfirmarEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const r = await concluirTroca(token);

  if (r.ok) {
    return (
      <CartaoAuth titulo="E-mail alterado">
        <AlertaForm status="success">
          Pronto! Sua conta agora usa {r.novoEmail}. Por segurança, entre novamente com o novo e-mail.
        </AlertaForm>
        <NextLink href="/entrar" className="button button--primary w-full">
          Entrar
        </NextLink>
      </CartaoAuth>
    );
  }

  return (
    <CartaoAuth titulo="Não foi possível trocar o e-mail">
      <AlertaForm status="warning">
        {r.motivo === "em_uso"
          ? "Esse e-mail passou a ser usado por outra conta. Peça a troca de novo com outro endereço."
          : "Este link é inválido, expirou ou já foi usado. Peça uma nova troca em Minha conta."}
      </AlertaForm>
      <NextLink href="/app/conta" className="button button--primary w-full">
        Ir para Minha conta
      </NextLink>
    </CartaoAuth>
  );
}
