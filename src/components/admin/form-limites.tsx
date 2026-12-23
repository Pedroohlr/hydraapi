"use client";

import { useActionState } from "react";
import { Alert, Button, Description, Input, Label, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { salvarLimites, type Resultado } from "@/app/(admin)/admin/actions";

export type ValoresLimites = {
  limiteNumerosAtivos: string;
  limiteComprasDia: string;
  limiteRecargaDia: string;
  limiteRecargaDiaContaNova: string;
  diasContaNova: string;
};

/** Limites de uso e antifraude (chaves Config lidas pelo núcleo de compra/recarga). */
export function FormLimites({ valores }: { valores: ValoresLimites }) {
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(async (anterior, fd) => {
    const r = await salvarLimites(anterior, fd);
    if (r.ok) toast.success(r.mensagem);
    return r;
  }, undefined);

  return (
    <form action={acao} className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <TextField name="limiteNumerosAtivos" defaultValue={valores.limiteNumerosAtivos} isRequired inputMode="numeric">
          <Label>Números ativos ao mesmo tempo</Label>
          <Input />
          <Description>Por conta. Padrão: 5.</Description>
        </TextField>
        <TextField name="limiteComprasDia" defaultValue={valores.limiteComprasDia} isRequired inputMode="numeric">
          <Label>Compras por dia</Label>
          <Input />
          <Description>Por conta, dia de Brasília. Padrão: 50.</Description>
        </TextField>
        <TextField name="limiteRecargaDia" defaultValue={valores.limiteRecargaDia} isRequired inputMode="decimal">
          <Label>Recarga máxima por dia (R$)</Label>
          <Input />
          <Description>Soma das recargas da conta no dia. Padrão: R$ 2.000,00.</Description>
        </TextField>
        <TextField
          name="limiteRecargaDiaContaNova"
          defaultValue={valores.limiteRecargaDiaContaNova}
          isRequired
          inputMode="decimal"
        >
          <Label>Recarga máxima por dia — conta nova (R$)</Label>
          <Input />
          <Description>Vale durante os primeiros dias da conta. Padrão: R$ 300,00.</Description>
        </TextField>
        <TextField name="diasContaNova" defaultValue={valores.diasContaNova} isRequired inputMode="numeric">
          <Label>Dias como conta nova</Label>
          <Input />
          <Description>Padrão: 7. Use 0 para desligar a regra de conta nova.</Description>
        </TextField>
      </div>

      {estado && !estado.ok && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button type="submit" variant="primary" isPending={enviando}>
        <Icon icon="lucide:save" className="size-4" aria-hidden />
        {enviando ? "Salvando…" : "Salvar limites"}
      </Button>
    </form>
  );
}
