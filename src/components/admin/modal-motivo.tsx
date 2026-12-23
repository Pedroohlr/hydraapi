"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Description, Label, Modal, TextArea, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import type { Resultado } from "@/app/(admin)/admin/actions";

/**
 * Modal com campo de motivo obrigatório, para ações administrativas que
 * precisam de justificativa (suspender conta, estornar pedido). O motivo vai
 * para a auditoria e, conforme a ação, para o cliente.
 */
export function ModalMotivo({
  acao,
  camposOcultos,
  rotuloBotao,
  iconeBotao,
  titulo,
  descricao,
  rotuloMotivo = "Motivo",
  ajudaMotivo,
  placeholder,
  confirmar,
  perigoso = true,
  max = 300,
}: {
  acao: (anterior: Resultado | undefined, formData: FormData) => Promise<Resultado>;
  camposOcultos: Record<string, string>;
  rotuloBotao: string;
  iconeBotao?: string;
  titulo: string;
  descricao: React.ReactNode;
  rotuloMotivo?: string;
  ajudaMotivo?: string;
  placeholder?: string;
  confirmar: string;
  perigoso?: boolean;
  max?: number;
}) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [estado, enviar, enviando] = useActionState<Resultado | undefined, FormData>(
    async (anterior, formData) => {
      const r = await acao(anterior, formData);
      if (r.ok) {
        toast.success(r.mensagem);
        setAberto(false);
        setMotivo("");
      }
      return r;
    },
    undefined,
  );

  const valido = motivo.trim().length >= 5 && motivo.length <= max;

  return (
    <>
      <Button size="sm" variant={perigoso ? "danger" : "secondary"} onPress={() => setAberto(true)}>
        {iconeBotao && <Icon icon={iconeBotao} className="size-4" aria-hidden />}
        {rotuloBotao}
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-[460px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{titulo}</Modal.Heading>
              <div className="text-muted text-sm">{descricao}</div>
            </Modal.Header>
            <form action={enviar}>
              {Object.entries(camposOcultos).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <Modal.Body className="space-y-4">
                <TextField name="motivo" value={motivo} onChange={setMotivo} isRequired fullWidth>
                  <Label>{rotuloMotivo}</Label>
                  <TextArea rows={3} placeholder={placeholder} maxLength={max} />
                  <Description>
                    {ajudaMotivo ? `${ajudaMotivo} ` : ""}
                    {motivo.length}/{max}
                  </Description>
                </TextField>
                {estado && !estado.ok && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Description>{estado.erro}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="secondary" slot="close" type="button" isDisabled={enviando}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant={perigoso ? "danger" : "primary"}
                  isPending={enviando}
                  isDisabled={!valido}
                >
                  {enviando ? "Aplicando…" : confirmar}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
