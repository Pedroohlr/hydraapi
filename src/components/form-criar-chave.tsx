"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { criarChaveApiAction, type ResultadoChaveApi } from "@/app/(cliente)/app/actions";
import { TextoCopiavel } from "@/components/copiar";

export function FormCriarChave() {
  const [estado, acao, enviando] = useActionState<ResultadoChaveApi, FormData>(
    criarChaveApiAction,
    undefined,
  );
  const [nome, setNome] = useState("");

  return (
    <div className="space-y-3">
      <form action={acao} className="flex flex-wrap items-end gap-2">
        <TextField name="nome" value={nome} onChange={setNome} className="max-w-xs">
          <Label>Nome da chave (opcional)</Label>
          <Input placeholder="Produção, teste, integração X…" />
        </TextField>
        <Button type="submit" variant="primary" isPending={enviando}>
          <Icon icon="lucide:plus" className="size-4" />
          {enviando ? "Gerando…" : "Gerar chave"}
        </Button>
      </form>

      {estado?.ok && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Guarde essa chave agora</Alert.Title>
            <Alert.Description>
              Ela só aparece essa vez — se perder, precisa gerar outra.
              <TextoCopiavel texto={estado.chave} className="mono text-sm mt-2 block w-fit" />
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </div>
  );
}
