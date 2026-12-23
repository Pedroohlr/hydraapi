"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { comprarProxy, type ResultadoCompraProxy } from "@/app/(cliente)/app/actions";
import { formatarCentavos } from "@/lib/formato";

const ATALHOS_GB = [1, 5, 10, 20];

export function FormCompraProxy({
  precoPorGbCentavos,
  saldoCentavos,
  jaTemConta,
}: {
  precoPorGbCentavos: number;
  saldoCentavos: number;
  jaTemConta: boolean;
}) {
  const [estado, acao, enviando] = useActionState<ResultadoCompraProxy, FormData>(
    comprarProxy,
    undefined,
  );
  const [gb, setGb] = useState("5");

  const gbNumero = Number(gb.replace(",", "."));
  const total = Number.isFinite(gbNumero) && gbNumero > 0 ? Math.ceil(precoPorGbCentavos * gbNumero) : null;
  const saldoCobre = total !== null && saldoCentavos >= total;

  return (
    <form action={acao} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {ATALHOS_GB.map((valor) => (
          <Button
            key={valor}
            type="button"
            size="sm"
            variant="secondary"
            onPress={() => setGb(String(valor))}
          >
            {valor} GB
          </Button>
        ))}
      </div>

      <TextField name="gb" value={gb} onChange={setGb} isRequired fullWidth className="max-w-xs" inputMode="decimal">
        <Label>Quantos GB</Label>
        <Input placeholder="5" />
      </TextField>

      <div className="flex items-end justify-between">
        <div>
          <p className="text-muted text-xs">Você paga</p>
          <p className="mono text-2xl font-semibold">{total !== null ? formatarCentavos(total) : "—"}</p>
        </div>
        <div className="text-right">
          <p className="text-muted text-xs">Seu saldo</p>
          <p className={`mono text-sm ${saldoCobre ? "text-muted" : "text-danger"}`}>
            {formatarCentavos(saldoCentavos)}
          </p>
        </div>
      </div>

      {estado?.erro && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button
        type="submit"
        variant="primary"
        isPending={enviando}
        isDisabled={total === null || !saldoCobre}
      >
        <Icon icon="lucide:network" className="size-4" />
        {enviando ? "Comprando…" : jaTemConta ? "Adicionar GB" : "Comprar"}
      </Button>
    </form>
  );
}
