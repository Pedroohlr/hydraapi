import type { Metadata } from "next";
import NextLink from "next/link";
import { tokenValido } from "@/lib/tokens-conta";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";
import { FormRedefinir } from "./form-redefinir";

export const metadata: Metadata = {
  title: "Nova senha",
  // O token vai na URL: não vazar para sites externos via Referer.
  referrer: "no-referrer",
};

export default async function RedefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const valido = token ? await tokenValido("RECUPERAR_SENHA", token) : null;

  if (!token || !valido) {
    return (
      <CartaoAuth titulo="Link inválido">
        <AlertaForm status="warning">
          Este link de redefinição é inválido, expirou ou já foi usado. Os links valem por 1 hora e só
          funcionam uma vez.
        </AlertaForm>
        <NextLink href="/esqueci-senha" className="button button--primary w-full">
          Pedir um novo link
        </NextLink>
      </CartaoAuth>
    );
  }

  return <FormRedefinir token={token} />;
}
