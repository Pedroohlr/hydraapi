"use client";

import { useActionState } from "react";
import { Alert, Button, Input, Label, TextArea, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { criarTicketAction, type ResultadoTicket } from "@/app/(cliente)/app/actions";

export function FormNovoTicket() {
  const [estado, acao, enviando] = useActionState<ResultadoTicket, FormData>(
    criarTicketAction,
    undefined,
  );

  return (
    <form action={acao} className="space-y-4">
      <TextField name="assunto" isRequired fullWidth className="max-w-md">
        <Label>Assunto</Label>
        <Input placeholder="Número não recebeu o código, dúvida na cobrança…" />
      </TextField>

      <TextField name="mensagem" isRequired fullWidth>
        <Label>Mensagem</Label>
        <TextArea placeholder="Conta o que aconteceu, com o máximo de detalhe que der." rows={5} />
      </TextField>

      {estado?.erro && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button type="submit" variant="primary" isPending={enviando}>
        <Icon icon="lucide:send" className="size-4" />
        {enviando ? "Abrindo…" : "Abrir ticket"}
      </Button>
    </form>
  );
}
