"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import { Button, Description, Input, Label, TextField } from "@heroui/react";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";
import { Turnstile } from "@/components/conta-turnstile";
import { cadastrar, type ResultadoAuth } from "../actions";

export function FormCadastrar({ siteKey }: { siteKey: string | null }) {
  const [estado, acao, enviando] = useActionState<ResultadoAuth, FormData>(cadastrar, undefined);

  return (
    <CartaoAuth titulo="Criar conta" descricao="Leva menos de um minuto.">
      <form action={acao} className="space-y-4">
        <TextField name="nome" isRequired fullWidth autoComplete="name" maxLength={80}>
          <Label>Nome</Label>
          <Input placeholder="Como quer ser chamado" />
        </TextField>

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
          <Description>Enviaremos um link para confirmar.</Description>
        </TextField>

        <TextField
          name="senha"
          type="password"
          isRequired
          fullWidth
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
        >
          <Label>Senha</Label>
          <Input />
          <Description>De 8 a 72 caracteres.</Description>
        </TextField>

        {siteKey && <Turnstile siteKey={siteKey} reiniciar={estado} />}

        {estado?.erro && <AlertaForm>{estado.erro}</AlertaForm>}

        <Button type="submit" variant="primary" fullWidth isPending={enviando}>
          {enviando ? "Criando conta…" : "Criar conta"}
        </Button>
      </form>

      <p className="text-muted text-sm text-center">
        Já tem conta?{" "}
        <NextLink href="/entrar" className="text-foreground hover:underline">
          Entrar
        </NextLink>
      </p>
    </CartaoAuth>
  );
}
