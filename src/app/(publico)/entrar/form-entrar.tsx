"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import { Button, Input, Label, TextField } from "@heroui/react";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";
import { Turnstile } from "@/components/conta-turnstile";
import { entrar, type ResultadoAuth } from "../actions";

export function FormEntrar({
  voltar,
  aviso,
  siteKey,
}: {
  voltar: string;
  aviso: string | null;
  siteKey: string | null;
}) {
  const [estado, acao, enviando] = useActionState<ResultadoAuth, FormData>(entrar, undefined);

  return (
    <CartaoAuth titulo="Entrar" descricao="Acesse sua conta para comprar números.">
      {aviso && !estado && <AlertaForm status="success">{aviso}</AlertaForm>}

      <form action={acao} className="space-y-4">
        {voltar && <input type="hidden" name="voltar" value={voltar} />}

        <TextField
          name="email"
          type="email"
          isRequired
          fullWidth
          autoComplete="email"
          defaultValue={estado?.email}
        >
          <Label>E-mail</Label>
          <Input placeholder="voce@exemplo.com" inputMode="email" />
        </TextField>

        <TextField name="senha" type="password" isRequired fullWidth autoComplete="current-password">
          <div className="flex items-baseline justify-between">
            <Label>Senha</Label>
            <NextLink href="/esqueci-senha" className="text-xs text-muted hover:text-foreground hover:underline">
              Esqueci minha senha
            </NextLink>
          </div>
          <Input />
        </TextField>

        {siteKey && <Turnstile siteKey={siteKey} reiniciar={estado} />}

        {estado?.erro && <AlertaForm>{estado.erro}</AlertaForm>}

        <Button type="submit" variant="primary" fullWidth isPending={enviando}>
          {enviando ? "Entrando…" : "Entrar"}
        </Button>
      </form>

      <p className="text-muted text-sm text-center">
        Não tem conta?{" "}
        <NextLink href="/cadastrar" className="text-foreground hover:underline">
          Criar conta
        </NextLink>
      </p>
    </CartaoAuth>
  );
}
