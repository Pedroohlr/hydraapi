import type { Metadata } from "next";
import NextLink from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { conferirDescadastro } from "@/lib/email";
import { log } from "@/lib/log";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";

export const metadata: Metadata = {
  title: "Cancelar inscrição",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

async function descadastrar(formData: FormData) {
  "use server";
  const u = String(formData.get("u") ?? "");
  const t = String(formData.get("t") ?? "");
  if (!conferirDescadastro(u, t)) redirect("/descadastrar?erro=1");
  await prisma.usuario.updateMany({
    where: { id: u, emailMarketing: true },
    data: { emailMarketing: false, emailMarketingEm: new Date() },
  });
  log.info("email.descadastro", { usuarioId: u, via: "pagina" });
  redirect("/descadastrar?feito=1");
}

/**
 * Descadastro de e-mails de marketing. Pede um clique de confirmação (POST)
 * em vez de agir no GET: antivírus e pré-visualizadores abrem links sozinhos.
 */
export default async function DescadastrarPage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; t?: string; feito?: string; erro?: string }>;
}) {
  const { u, t, feito, erro } = await searchParams;

  if (feito) {
    return (
      <CartaoAuth titulo="Inscrição cancelada">
        <AlertaForm status="success">
          Você não vai mais receber novidades e promoções. Recibos e avisos importantes da sua conta continuam
          chegando normalmente.
        </AlertaForm>
        <p className="text-sm text-muted">Mudou de ideia? Reative em Minha conta → Notificações.</p>
        <NextLink href="/app/conta" className="button button--secondary w-full">
          Ir para Minha conta
        </NextLink>
      </CartaoAuth>
    );
  }

  if (erro || !conferirDescadastro(u, t)) {
    return (
      <CartaoAuth titulo="Link inválido">
        <AlertaForm status="warning">
          Este link de descadastro não é válido. Você pode desligar os e-mails de novidades em Minha conta →
          Notificações.
        </AlertaForm>
        <NextLink href="/app/conta" className="button button--primary w-full">
          Ir para Minha conta
        </NextLink>
      </CartaoAuth>
    );
  }

  return (
    <CartaoAuth titulo="Cancelar inscrição">
      <p className="text-sm text-muted">
        Confirme para parar de receber novidades e promoções por e-mail. Recibos, estornos e avisos de segurança
        continuam sendo enviados.
      </p>
      <form action={descadastrar} className="space-y-3">
        <input type="hidden" name="u" value={u} />
        <input type="hidden" name="t" value={t} />
        <button type="submit" className="button button--primary w-full">
          Não quero mais receber
        </button>
      </form>
    </CartaoAuth>
  );
}
