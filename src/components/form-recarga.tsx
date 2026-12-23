"use client";

import { useActionState, useState } from "react";
import NextLink from "next/link";
import { Alert, Button, Description, Input, Label, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { recarregar, type ResultadoRecarga } from "@/app/(cliente)/app/actions";
import { formatarCentavos, paraCentavos } from "@/lib/formato";

const SUGESTOES = [2000, 5000, 10000, 20000, 50000];

function emReais(centavos: number) {
  return (centavos / 100).toFixed(2).replace(".", ",");
}

export function FormRecarga({
  minimoCentavos,
  maximoCentavos,
  disponivel,
  pendencia,
}: {
  minimoCentavos: number;
  maximoCentavos: number;
  disponivel: boolean;
  /** Motivo para não deixar recarregar (e-mail não confirmado, conta suspensa). */
  pendencia: string | null;
}) {
  const [estado, acao, enviando] = useActionState<ResultadoRecarga, FormData>(
    recarregar,
    undefined,
  );
  const sugestoes = SUGESTOES.filter(
    (c) => c >= minimoCentavos && (maximoCentavos <= 0 || c <= maximoCentavos),
  ).slice(0, 4);
  const [valor, setValor] = useState(emReais(sugestoes[1] ?? sugestoes[0] ?? minimoCentavos));

  if (!disponivel) {
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Recarga indisponível no momento</Alert.Title>
          <Alert.Description>
            Estamos finalizando os pagamentos. Se precisar de saldo agora,{" "}
            <NextLink href="/app/suporte/novo" className="underline underline-offset-2">
              fale com o suporte
            </NextLink>
            .
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  if (pendencia) {
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Falta um passo</Alert.Title>
          <Alert.Description>{pendencia}</Alert.Description>
        </Alert.Content>
        <NextLink href="/app/conta" className="button button--secondary button--sm">
          Minha conta
        </NextLink>
      </Alert>
    );
  }

  const centavos = paraCentavos(valor);
  const problema =
    centavos === null
      ? "Digite um valor como 50,00."
      : centavos < minimoCentavos
        ? `O mínimo é ${formatarCentavos(minimoCentavos)}.`
        : maximoCentavos > 0 && centavos > maximoCentavos
          ? `O máximo é ${formatarCentavos(maximoCentavos)}.`
          : null;

  return (
    <form action={acao} className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Valores sugeridos">
        {sugestoes.map((c) => {
          const selecionado = centavos === c;
          return (
            <Button
              key={c}
              type="button"
              size="sm"
              variant={selecionado ? "primary" : "secondary"}
              aria-pressed={selecionado}
              onPress={() => setValor(emReais(c))}
            >
              {formatarCentavos(c)}
            </Button>
          );
        })}
      </div>

      <TextField
        name="valor"
        value={valor}
        onChange={setValor}
        isRequired
        fullWidth
        inputMode="decimal"
        isInvalid={valor.trim() !== "" && problema !== null}
      >
        <Label>Outro valor (R$)</Label>
        <Input placeholder="50,00" className="mono" />
        <Description>
          {problema && valor.trim() !== "" ? (
            <span className="text-danger">{problema}</span>
          ) : (
            `Entre ${formatarCentavos(minimoCentavos)}${
              maximoCentavos > 0 ? ` e ${formatarCentavos(maximoCentavos)}` : ""
            }.`
          )}
        </Description>
      </TextField>

      {estado?.erro && !enviando && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Não deu para iniciar a recarga</Alert.Title>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button type="submit" variant="primary" fullWidth isPending={enviando} isDisabled={problema !== null}>
        <Icon icon="lucide:credit-card" className="size-4" aria-hidden />
        {enviando
          ? "Abrindo pagamento…"
          : centavos && !problema
            ? `Pagar ${formatarCentavos(centavos)}`
            : "Continuar para o pagamento"}
      </Button>

      <p className="text-muted text-xs flex items-start gap-2">
        <Icon icon="lucide:lock" className="size-3.5 shrink-0 mt-0.5" aria-hidden />
        Você será levado a uma página de pagamento segura (Pix ou cartão). O saldo cai
        automaticamente assim que o pagamento é confirmado.
      </p>

      <p className="text-muted text-xs">
        Ao recarregar você concorda com a{" "}
        <NextLink href="/reembolso" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
          Política de Reembolso
        </NextLink>{" "}
        e os{" "}
        <NextLink href="/termos" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
          Termos de Uso
        </NextLink>
        .
      </p>
    </form>
  );
}
