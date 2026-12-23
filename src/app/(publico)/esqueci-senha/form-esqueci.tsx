"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import { Button, Input, Label, TextField } from "@heroui/react";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";
import { Turnstile } from "@/components/conta-turnstile";
import { solicitarRecuperacao, type ResultadoRecuperacao } from "../actions";

export function FormEsqueci({ siteKey }: { siteKey: string | null }) {
  const [estado, acao, enviando] = useActionState<ResultadoRecuperacao, FormData>(
    solicitarRecuperacao,
    undefined,
  );

  if (estado && "ok" in estado) {
    return (
      <CartaoAuth titulo="Verifique seu e-mail">
        <AlertaForm status="success">
          Se houver uma conta com esse e-mail, enviamos um link para redefinir a senha. Ele vale por
          1 hora.
        </AlertaForm>
        <p className="text-muted text-sm">
          Não chegou? Confira a caixa de spam ou promoções e aguarde alguns minutos antes de pedir de novo.
        </p>
        <NextLink href="/entrar" className="button button--secondary w-full">
          Voltar para o login
        </NextLink>
      </CartaoAuth>
    );
  }

  return (
    <CartaoAuth
      titulo="Recuperar senha"
      descricao="Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha."
    >
      <form action={acao} className="space-y-4">
        <TextField name="email" type="email" isRequired fullWidth autoComplete="email">
          <Label>E-mail</Label>
          <Input placeholder="voce@exemplo.com" inputMode="email" />
        </TextField>

        {siteKey && <Turnstile siteKey={siteKey} reiniciar={estado} />}

        {estado && "erro" in estado && <AlertaForm>{estado.erro}</AlertaForm>}

        <Button type="submit" variant="primary" fullWidth isPending={enviando}>
          {enviando ? "Enviando…" : "Enviar link"}
        </Button>
      </form>

      <p className="text-muted text-sm text-center">
        Lembrou?{" "}
        <NextLink href="/entrar" className="text-foreground hover:underline">
          Entrar
        </NextLink>
      </p>
    </CartaoAuth>
  );
}
