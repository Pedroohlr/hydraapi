import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { usuarioAtual } from "@/lib/guarda";
import { FormEntrar } from "./form-entrar";
import { destinoSeguro, siteKeyTurnstile } from "../seguranca";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Acesse sua conta.",
};

export default async function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<{ voltar?: string; senha?: string; conta?: string }>;
}) {
  const { voltar, senha, conta } = await searchParams;

  // Quem já tem sessão VÁLIDA (conferida no banco, incluindo a versão) vai
  // direto. Feito aqui e não no proxy: o proxy não enxerga sessão revogada e
  // criaria um loop /entrar ⇄ /app.
  const usuario = await usuarioAtual();
  if (usuario) redirect(destinoSeguro(voltar, usuario.papel === "ADMIN" ? "/admin" : "/app"));

  // `voltar` é lido no servidor de propósito: useSearchParams num client
  // component exigiria Suspense.
  return (
    <FormEntrar
      voltar={voltar ?? ""}
      aviso={
        senha === "redefinida"
          ? "Senha redefinida. Entre com a nova senha."
          : conta === "excluida"
            ? "Sua conta foi excluída. Obrigado por ter usado nossos serviços."
            : null
      }
      siteKey={siteKeyTurnstile()}
    />
  );
}
