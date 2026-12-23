"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Label, TextArea, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";

const LIMITE = 4000;

/**
 * Genérico porque cliente e admin usam actions com formatos de retorno
 * ligeiramente diferentes (`{erro}|{ok:true}|undefined` vs
 * `{ok:false,erro}|{ok:true,…}`) — o componente só precisa saber se veio
 * um `erro`.
 *
 * O texto só é limpo depois que o servidor confirma: em erro, nada se perde.
 */
export function FormResponderTicket<T>({
  acao,
  placeholder = "Escreva sua resposta…",
}: {
  acao: (estado: T | undefined, formData: FormData) => Promise<T>;
  placeholder?: string;
}) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  function enviar() {
    const conteudo = texto.trim();
    if (conteudo.length < 2) {
      setErro("Escreva sua mensagem.");
      return;
    }
    setErro(null);
    iniciar(async () => {
      try {
        const dados = new FormData();
        dados.set("texto", conteudo);
        const resultado = await acao(undefined, dados);
        const msgErro = (resultado as { erro?: string } | undefined)?.erro;
        if (msgErro) {
          setErro(msgErro);
          return;
        }
        setTexto("");
        toast.success("Mensagem enviada");
      } catch {
        setErro("Não deu para enviar agora. Verifique sua conexão e tente de novo.");
      }
    });
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <TextField name="texto" isRequired fullWidth value={texto} onChange={setTexto} maxLength={LIMITE}>
        <Label className="sr-only">Mensagem</Label>
        <TextArea
          placeholder={placeholder}
          rows={3}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              enviar();
            }
          }}
        />
      </TextField>

      {erro && !enviando && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-muted text-xs hidden sm:block">Ctrl + Enter para enviar</p>
        <Button type="submit" variant="primary" size="sm" isPending={enviando}>
          <Icon icon="lucide:send" className="size-4" aria-hidden />
          {enviando ? "Enviando…" : "Enviar"}
        </Button>
      </div>
    </form>
  );
}
