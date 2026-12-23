"use client";

import { useActionState } from "react";
import { Alert, Button, Description, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { salvarConfig, type Resultado } from "@/app/(admin)/admin/actions";

export function FormConfig({
  markupPadrao,
  recargaMinima,
  recargaMaxima,
  nomeLoja,
}: {
  markupPadrao: string;
  recargaMinima: string;
  recargaMaxima: string;
  nomeLoja: string;
}) {
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    salvarConfig,
    undefined,
  );

  return (
    <form action={acao} className="space-y-4">
      <TextField name="nomeLoja" defaultValue={nomeLoja} isRequired fullWidth className="max-w-sm">
        <Label>Nome da loja</Label>
        <Input />
        <Description>Aparece na sidebar do cliente e na descrição da cobrança.</Description>
      </TextField>

      <TextField
        name="markupPadrao"
        defaultValue={markupPadrao}
        isRequired
        fullWidth
        className="max-w-xs"
        inputMode="decimal"
      >
        <Label>Markup padrão (%)</Label>
        <Input placeholder="60" />
        <Description>
          Aplicado a todo serviço sem regra própria. Muda o preço de venda na hora.
        </Description>
      </TextField>

      <div className="flex flex-wrap gap-4">
        <TextField
          name="recargaMinima"
          defaultValue={recargaMinima}
          isRequired
          className="max-w-[180px]"
          inputMode="decimal"
        >
          <Label>Recarga mínima (R$)</Label>
          <Input placeholder="10,00" />
        </TextField>

        <TextField
          name="recargaMaxima"
          defaultValue={recargaMaxima}
          isRequired
          className="max-w-[180px]"
          inputMode="decimal"
        >
          <Label>Recarga máxima (R$)</Label>
          <Input placeholder="5000,00" />
        </TextField>
      </div>

      {estado && (
        <Alert status={estado.ok ? "success" : "danger"}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.ok ? estado.mensagem : estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button type="submit" variant="primary" isPending={enviando}>
        <Icon icon="lucide:save" className="size-4" />
        {enviando ? "Salvando…" : "Salvar configurações"}
      </Button>
    </form>
  );
}
