"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import { Alert, Button, Card, Description, Input, Label, TextField } from "@heroui/react";
import { cadastrar, type ResultadoAuth } from "../actions";

export default function CadastrarPage() {
  const [estado, acao, enviando] = useActionState<ResultadoAuth, FormData>(cadastrar, undefined);

  return (
    <Card className="w-full max-w-sm p-8 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Criar conta</h1>
        <p className="text-muted text-sm">Leva menos de um minuto. Sem confirmação por e-mail.</p>
      </div>

      <form action={acao} className="space-y-4">
        <TextField name="nome" isRequired fullWidth autoComplete="name">
          <Label>Nome</Label>
          <Input placeholder="Como quer ser chamado" />
        </TextField>

        <TextField name="email" type="email" isRequired fullWidth autoComplete="email">
          <Label>E-mail</Label>
          <Input placeholder="voce@exemplo.com" />
        </TextField>

        <TextField name="senha" type="password" isRequired fullWidth autoComplete="new-password">
          <Label>Senha</Label>
          <Input />
          <Description>Pelo menos 8 caracteres.</Description>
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
          {enviando ? "Criando…" : "Criar conta"}
        </Button>
      </form>

      <p className="text-muted text-sm text-center">
        Já tem conta?{" "}
        <NextLink href="/entrar" className="text-foreground hover:underline">
          Entrar
        </NextLink>
      </p>
    </Card>
  );
}
