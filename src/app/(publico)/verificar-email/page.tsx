import type { Metadata } from "next";
import NextLink from "next/link";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { consumirToken } from "@/lib/tokens-conta";
import { log } from "@/lib/log";
import { enviarBoasVindas } from "@/lib/email";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";

export const metadata: Metadata = {
  title: "Confirmar e-mail",
  referrer: "no-referrer",
};

/**
 * Confirma no GET: o link chega por e-mail e o pior que um "pré-clique" de
 * antivírus pode fazer é confirmar um e-mail que de fato recebeu o link.
 */
export default async function VerificarEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const consumo = token ? await consumirToken("VERIFICAR_EMAIL", token) : null;

  if (consumo) {
    const { count } = await prisma.usuario.updateMany({
      where: { id: consumo.usuarioId, emailVerificadoEm: null },
      data: { emailVerificadoEm: new Date() },
    });
    log.info("conta.email_verificado", { usuarioId: consumo.usuarioId });
    // Boas-vindas só na primeira confirmação (não em troca de e-mail).
    if (count === 1) {
      const id = consumo.usuarioId;
      after(() => enviarBoasVindas(id));
    }
  }

  return consumo ? (
    <CartaoAuth titulo="E-mail confirmado">
      <AlertaForm status="success">Pronto! Seu e-mail foi confirmado e as recargas estão liberadas.</AlertaForm>
      <NextLink href="/app" className="button button--primary w-full">
        Ir para o painel
      </NextLink>
    </CartaoAuth>
  ) : (
    <CartaoAuth titulo="Link inválido">
      <AlertaForm status="warning">
        Este link de confirmação é inválido, expirou ou já foi usado. Se você já confirmou, está tudo
        certo. Senão, peça um novo link em Minha conta.
      </AlertaForm>
      <NextLink href="/app/conta" className="button button--primary w-full">
        Ir para Minha conta
      </NextLink>
    </CartaoAuth>
  );
}
