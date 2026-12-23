"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Label, TextArea, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import type { Resultado } from "@/app/(admin)/admin/actions";
import { MACROS_SUPORTE } from "@/app/(admin)/admin/constantes";

/**
 * Resposta do suporte com respostas prontas. O texto só é limpo depois que
 * o servidor confirma — se falhar, o admin não perde o que escreveu.
 */
export function ResponderTicketAdmin({
  acao,
}: {
  acao: (anterior: Resultado | undefined, formData: FormData) => Promise<Resultado>;
}) {
  const [texto, setTexto] = useState("");
  const [estado, enviar, enviando] = useActionState<Resultado | undefined, FormData>(async (anterior, fd) => {
    const r = await acao(anterior, fd);
    if (r.ok) {
      toast.success(r.mensagem);
      setTexto("");
    }
    return r;
  }, undefined);

  return (
    <form action={enviar} className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs text-muted">Respostas prontas (você pode editar antes de enviar):</p>
        <div className="flex flex-wrap gap-2">
          {MACROS_SUPORTE.map((m) => (
            <Button
              key={m.id}
              type="button"
              size="sm"
              variant="secondary"
              onPress={() => setTexto((atual) => (atual.trim() ? `${atual.trim()}\n\n${m.texto}` : m.texto))}
            >
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              {m.rotulo}
            </Button>
          ))}
        </div>
      </div>

      <TextField name="texto" value={texto} onChange={setTexto} isRequired fullWidth>
        <Label className="sr-only">Resposta</Label>
        <TextArea placeholder="Responder ao cliente…" rows={6} maxLength={5000} />
      </TextField>

      {estado && !estado.ok && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-muted text-xs">{texto.length}/5000</span>
        <Button type="submit" variant="primary" size="sm" isPending={enviando} isDisabled={texto.trim().length < 2}>
          <Icon icon="lucide:send" className="size-4" aria-hidden />
          {enviando ? "Enviando…" : "Enviar resposta"}
        </Button>
      </div>
    </form>
  );
}
