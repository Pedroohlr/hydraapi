import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { usuarioAtual } from "@/lib/guarda";
import { FormCadastrar } from "./form-cadastrar";
import { siteKeyTurnstile } from "../seguranca";

export const metadata: Metadata = {
  title: "Criar conta",
  description: "Crie sua conta e receba SMS de verificação sem expor seu número.",
};

export default async function CadastrarPage() {
  const usuario = await usuarioAtual();
  if (usuario) redirect(usuario.papel === "ADMIN" ? "/admin" : "/app");

  return <FormCadastrar siteKey={siteKeyTurnstile()} />;
}
