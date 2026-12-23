"use client";

import { useActionState, useRef } from "react";
import { Alert, Button, Label, TextArea, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";

/**
 * Genérico porque cliente e admin usam actions com formatos de retorno
 * ligeiramente diferentes (`{erro}|undefined` vs `{ok:false,erro}|{ok:true,…}`)
 * — `T` é inferido do `acao` de cada chamada, então o componente não precisa
 * saber qual é qual, só que pode ter um campo `erro` quando dá errado.
 */
export function FormResponderTicket<T>({
  acao,
  placeholder = "Escreva sua resposta…",
}: {
  acao: (estado: T | undefined, formData: FormData) => Promise<T>;
  placeholder?: string;
}) {
  const [estado, submit, enviando] = useActionState<T | undefined, FormData>(acao, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const erro = (estado as { erro?: string } | undefined)?.erro;

  return (
    <form
      ref={formRef}
      action={submit}
      className="space-y-2"
      onSubmit={() => {
        // Limpa o campo já na hora — a resposta de sucesso não devolve o
        // texto, então não tem o que preservar.
        requestAnimationFrame(() => formRef.current?.reset());
      }}
    >
      <TextField name="texto" isRequired fullWidth>
        <Label className="sr-only">Mensagem</Label>
        <TextArea placeholder={placeholder} rows={3} />
      </TextField>

      {erro && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Button type="submit" variant="primary" size="sm" isPending={enviando}>
        <Icon icon="lucide:send" className="size-4" />
        {enviando ? "Enviando…" : "Enviar"}
      </Button>
    </form>
  );
}
