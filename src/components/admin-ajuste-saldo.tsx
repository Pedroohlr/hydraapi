"use client";

import { useActionState, useState } from "react";
import {
  Alert,
  Button,
  Description,
  Input,
  Label,
  Modal,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  toast,
} from "@heroui/react";
import { Icon } from "@iconify/react";
import { ajustarSaldo, type Resultado } from "@/app/(admin)/admin/actions";
import { TETO_AJUSTE_CENTAVOS } from "@/app/(admin)/admin/constantes";
import { formatarCentavos, paraCentavos } from "@/lib/formato";

/**
 * Ajuste manual de saldo. Exige motivo porque o lançamento fica no extrato do
 * cliente para sempre (e vai para a auditoria). Tem teto por ajuste para um
 * erro de digitação não virar R$ 100.000 de crédito.
 */
export function AjusteSaldo({
  usuarioId,
  nome,
  saldoCentavos,
}: {
  usuarioId: string;
  nome: string;
  saldoCentavos: number;
}) {
  const [aberto, setAberto] = useState(false);
  const [sentido, setSentido] = useState<"creditar" | "debitar">("creditar");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");

  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    async (anterior, formData) => {
      const r = await ajustarSaldo(anterior, formData);
      if (r.ok) {
        toast.success(r.mensagem);
        setAberto(false);
        setValor("");
        setMotivo("");
      }
      return r;
    },
    undefined,
  );

  const centavos = paraCentavos(valor);
  const valido = centavos !== null && centavos > 0;
  const acimaDoTeto = valido && centavos > TETO_AJUSTE_CENTAVOS;
  const depois = valido ? (sentido === "creditar" ? saldoCentavos + centavos : saldoCentavos - centavos) : saldoCentavos;
  const motivoOk = motivo.trim().length >= 5;

  return (
    <>
      <Button size="sm" variant="secondary" onPress={() => setAberto(true)}>
        <Icon icon="lucide:wallet" className="size-4" aria-hidden />
        Ajustar saldo
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-[440px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Ajustar saldo de {nome}</Modal.Heading>
              <p className="text-muted text-sm">
                Saldo atual: {formatarCentavos(saldoCentavos)} · teto por ajuste{" "}
                {formatarCentavos(TETO_AJUSTE_CENTAVOS)}
              </p>
            </Modal.Header>

            <form action={acao}>
              <input type="hidden" name="usuarioId" value={usuarioId} />
              <input type="hidden" name="sentido" value={sentido} />

              <Modal.Body className="space-y-4">
                <div className="space-y-2">
                  <Label>Operação</Label>
                  <ToggleButtonGroup
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[sentido]}
                    onSelectionChange={(chaves) => {
                      const escolhido = Array.from(chaves)[0];
                      if (escolhido === "creditar" || escolhido === "debitar") setSentido(escolhido);
                    }}
                  >
                    <ToggleButton id="creditar">Creditar</ToggleButton>
                    <ToggleButton id="debitar">Debitar</ToggleButton>
                  </ToggleButtonGroup>
                </div>

                <TextField name="valor" value={valor} onChange={setValor} isRequired fullWidth inputMode="decimal">
                  <Label>Valor (R$)</Label>
                  <Input placeholder="10,00" />
                </TextField>

                <TextField name="motivo" value={motivo} onChange={setMotivo} isRequired fullWidth>
                  <Label>Motivo</Label>
                  <Input placeholder="Ex.: compensação pelo pedido #abc123" maxLength={200} />
                  <Description>Aparece no extrato do cliente e na auditoria. Seja específico.</Description>
                </TextField>

                {valido && (
                  <div className="rounded-lg bg-surface-secondary p-3 space-y-1">
                    <p className="text-muted text-xs">Saldo depois do ajuste</p>
                    <p className={`mono text-xl font-semibold ${depois < 0 ? "text-danger" : ""}`}>
                      {formatarCentavos(depois)}
                    </p>
                    {depois < 0 && (
                      <p className="text-danger text-xs">O débito é maior que o saldo e vai ser recusado.</p>
                    )}
                    {acimaDoTeto && (
                      <p className="text-danger text-xs">
                        Acima do teto de {formatarCentavos(TETO_AJUSTE_CENTAVOS)} por ajuste.
                      </p>
                    )}
                  </div>
                )}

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
                  Fechar
                </Button>
                <Button
                  variant={sentido === "debitar" ? "danger" : "primary"}
                  type="submit"
                  isPending={enviando}
                  isDisabled={!valido || depois < 0 || acimaDoTeto || !motivoOk}
                >
                  {enviando ? "Aplicando…" : sentido === "debitar" ? "Debitar" : "Creditar"}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
