"use client";

import { useActionState } from "react";
import { Button, Description, Input, Label, TextField } from "@heroui/react";
import { AlertaForm, CartaoAuth } from "@/components/conta-ui";
import { redefinirSenha, type ResultadoAuth } from "../actions";

export function FormRedefinir({ token }: { token: string }) {
  const [estado, acao, enviando] = useActionState<ResultadoAuth, FormData>(redefinirSenha, undefined);

  return (
    <CartaoAuth
      titulo="Escolha uma nova senha"
      descricao="Ao salvar, você sai de todos os dispositivos e entra de novo com a nova senha."
    >
      <form action={acao} className="space-y-4">
        <input type="hidden" name="token" value={token} />

        <TextField
          name="senha"
          type="password"
          isRequired
          fullWidth
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
        >
          <Label>Nova senha</Label>
          <Input />
          <Description>De 8 a 72 caracteres.</Description>
        </TextField>

        <TextField name="confirmacao" type="password" isRequired fullWidth autoComplete="new-password">
          <Label>Repita a nova senha</Label>
          <Input />
        </TextField>

        {estado?.erro && <AlertaForm>{estado.erro}</AlertaForm>}

        <Button type="submit" variant="primary" fullWidth isPending={enviando}>
          {enviando ? "Salvando…" : "Salvar nova senha"}
        </Button>
      </form>
    </CartaoAuth>
  );
}
