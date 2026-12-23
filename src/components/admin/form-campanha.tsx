"use client";

import { useActionState, useEffect, useRef } from "react";
import { AlertDialog, Button, Description, Input, Label, TextArea, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { campanhaAction, type ResultadoCampanha } from "@/app/(admin)/admin/emails/actions";

/** Formulário de campanha: "enviar teste para mim" e "enviar para todos" (com confirmação). */
export function FormCampanha({ publico }: { publico: number }) {
  const formRef = useRef<HTMLFormElement>(null);
  const modoRef = useRef<HTMLInputElement>(null);
  const [estado, executar, enviando] = useActionState<ResultadoCampanha, FormData>(campanhaAction, undefined);
  const ultimo = useRef<ResultadoCampanha>(undefined);

  useEffect(() => {
    if (!estado || estado === ultimo.current) return;
    ultimo.current = estado;
    if (estado.ok) toast.success(estado.mensagem);
    else toast.danger(estado.erro);
  }, [estado]);

  function enviar(modo: "teste" | "enviar") {
    if (modoRef.current) modoRef.current.value = modo;
    formRef.current?.requestSubmit();
  }

  return (
    <form ref={formRef} action={executar} className="space-y-3">
      <input ref={modoRef} type="hidden" name="modo" defaultValue="teste" />
      <TextField name="titulo" isRequired fullWidth maxLength={120}>
        <Label>Título (também é o assunto)</Label>
        <Input placeholder="Novos países disponíveis" />
      </TextField>
      <TextField name="texto" isRequired fullWidth maxLength={4000}>
        <Label>Mensagem</Label>
        <TextArea rows={6} placeholder="Separe os parágrafos com uma linha em branco." />
        <Description>A saudação (&quot;Olá, Nome!&quot;), o rodapé e o link de descadastro entram automaticamente.</Description>
      </TextField>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="botaoTexto" fullWidth maxLength={40}>
          <Label>Texto do botão (opcional)</Label>
          <Input placeholder="Ver a loja" />
        </TextField>
        <TextField name="botaoUrl" type="url" fullWidth maxLength={500}>
          <Label>Link do botão</Label>
          <Input placeholder="https://hydrapi.store/app/comprar/numeros" />
        </TextField>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" isPending={enviando} onPress={() => enviar("teste")}>
          <Icon icon="lucide:mail-check" className="size-4" />
          Enviar teste para mim
        </Button>
        <AlertDialog>
          <Button type="button" variant="primary" size="sm" isDisabled={publico === 0 || enviando}>
            <Icon icon="lucide:send" className="size-4" />
            Enviar para {publico} cliente{publico === 1 ? "" : "s"}
          </Button>
          <AlertDialog.Backdrop>
            <AlertDialog.Container>
              <AlertDialog.Dialog>
                <AlertDialog.Header>
                  <AlertDialog.Icon status="warning" />
                  <AlertDialog.Heading>Enviar campanha?</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-muted">
                    A mensagem vai para {publico} cliente{publico === 1 ? "" : "s"} que aceitaram receber novidades. Não dá
                    para desfazer. Mandou um teste antes?
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button variant="secondary" slot="close" type="button">
                    Cancelar
                  </Button>
                  <Button variant="primary" slot="close" type="button" onPress={() => enviar("enviar")}>
                    Enviar agora
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      </div>
    </form>
  );
}
