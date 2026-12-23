import type { Metadata } from "next";
import { connection } from "next/server";
import { FormEsqueci } from "./form-esqueci";
import { siteKeyTurnstile } from "../seguranca";

export const metadata: Metadata = {
  title: "Recuperar senha",
};

export default async function EsqueciSenhaPage() {
  // Chave do Turnstile lida em runtime, não no build.
  await connection();
  return <FormEsqueci siteKey={siteKeyTurnstile()} />;
}
