"use client";

import { useActionState } from "react";
import { Alert, Button, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { salvarCustoProxy } from "@/app/(admin)/admin/actions";
import type { Resultado } from "@/app/(admin)/admin/actions";

export function FormCustoProxy({ custoAtual }: { custoAtual: string }) {
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    salvarCustoProxy,
    undefined,
  );

  return (
    <form action={acao} className="flex flex-wrap items-end gap-3">
      <TextField
        name="custoPorGb"
        defaultValue={custoAtual}
        isRequired
        className="max-w-[180px]"
        inputMode="decimal"
      >
        <Label>Custo por GB (R$)</Label>
        <Input placeholder="2,00" />
      </TextField>

      <Button type="submit" variant="secondary" isPending={enviando}>
        <Icon icon="lucide:save" className="size-4" />
        {enviando ? "Salvando…" : "Salvar"}
      </Button>

      {estado && (
        <Alert status={estado.ok ? "success" : "danger"} className="w-full">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.ok ? estado.mensagem : estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </form>
  );
}
