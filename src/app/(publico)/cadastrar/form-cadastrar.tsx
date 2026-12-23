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

        <div className="flex items-start gap-2.5 text-sm">
          <input
            id="aceiteTermos"
            name="aceiteTermos"
            type="checkbox"
            value="on"
            required
            className="mt-0.5 size-4 shrink-0 accent-[var(--accent)] cursor-pointer"
          />
          <label htmlFor="aceiteTermos" className="text-muted leading-snug cursor-pointer">
            Li e aceito os{" "}
            <NextLink href="/termos" target="_blank" rel="noopener" className="text-foreground underline underline-offset-2">
              Termos de Uso
            </NextLink>{" "}
            e a{" "}
            <NextLink href="/privacidade" target="_blank" rel="noopener" className="text-foreground underline underline-offset-2">
              Política de Privacidade
            </NextLink>
            .
          </label>
        </div>

        <div className="flex items-start gap-2.5 text-sm -mt-1">
          <input
            id="aceiteNovidades"
            name="aceiteNovidades"
            type="checkbox"
            value="on"
            className="mt-0.5 size-4 shrink-0 accent-[var(--accent)] cursor-pointer"
          />
          <label htmlFor="aceiteNovidades" className="text-muted leading-snug cursor-pointer">
            Quero receber novidades e promoções por e-mail (opcional).
          </label>
        </div>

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
