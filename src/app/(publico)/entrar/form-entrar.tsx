"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import { Alert, Button, Card, Input, Label, TextField } from "@heroui/react";
import { entrar, type ResultadoAuth } from "../actions";

export function FormEntrar({ voltar }: { voltar: string }) {
  const [estado, acao, enviando] = useActionState<ResultadoAuth, FormData>(entrar, undefined);

  return (
    <Card className="w-full max-w-sm p-8 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Entrar</h1>
        <p className="text-muted text-sm">Acesse sua conta para comprar números.</p>
      </div>

      <form action={acao} className="space-y-4">
        {voltar && <input type="hidden" name="voltar" value={voltar} />}

        <TextField name="email" type="email" isRequired fullWidth autoComplete="email">
          <Label>E-mail</Label>
          <Input placeholder="voce@exemplo.com" />
        </TextField>

        <TextField
          name="senha"
          type="password"
          isRequired
          fullWidth
          autoComplete="current-password"
        >
          <Label>Senha</Label>
          <Input />
        </TextField>

        {estado?.erro && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{estado.erro}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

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
    </Card>
  );
}
