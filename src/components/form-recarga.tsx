"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { recarregar, type ResultadoRecarga } from "@/app/(cliente)/app/actions";
import { formatarCentavos } from "@/lib/formato";

const ATALHOS = [2000, 5000, 10000, 20000];

export function FormRecarga({
  minimoCentavos,
  disponivel,
}: {
  minimoCentavos: number;
  disponivel: boolean;
}) {
  const [estado, acao, enviando] = useActionState<ResultadoRecarga, FormData>(
    recarregar,
    undefined,
  );
  const [valor, setValor] = useState((minimoCentavos / 100).toFixed(2).replace(".", ","));

  if (!disponivel) {
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Pagamentos em configuração</Alert.Title>
          <Alert.Description>
            A recarga ainda não está disponível. Assim que a Stripe estiver ligada, ela aparece
            aqui.
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  return (
    <form action={acao} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {ATALHOS.filter((c) => c >= minimoCentavos).map((centavos) => (
          <Button
            key={centavos}
            type="button"
            size="sm"
            variant="secondary"
            onPress={() => setValor((centavos / 100).toFixed(2).replace(".", ","))}
          >
            {formatarCentavos(centavos)}
          </Button>
        ))}
      </div>

      <TextField
        name="valor"
        value={valor}
        onChange={setValor}
        isRequired
        fullWidth
        className="max-w-xs"
        inputMode="decimal"
      >
        <Label>Quanto quer adicionar (R$)</Label>
        <Input placeholder="50,00" />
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
        <Icon icon="lucide:credit-card" className="size-4" />
        {enviando ? "Abrindo pagamento…" : "Continuar para o pagamento"}
      </Button>

      <p className="text-muted text-xs max-w-md">
        Você será levado a uma página segura da Stripe. Dá para pagar com cartão, Pix e carteiras
        digitais — e o valor aparece na moeda do seu país.
      </p>
    </form>
  );
}
