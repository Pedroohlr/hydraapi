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
} from "@heroui/react";
import { Icon } from "@iconify/react";
import { ajustarSaldo, type Resultado } from "@/app/(admin)/admin/actions";
import { formatarCentavos } from "@/lib/formato";

/**
 * Ajuste manual de saldo. Exige motivo porque o lançamento fica no extrato do
 * cliente para sempre — e é o que explica a diferença numa eventual disputa.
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
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    ajustarSaldo,
    undefined,
  );
  const [aberto, setAberto] = useState(false);
  const [sentido, setSentido] = useState<"creditar" | "debitar">("creditar");
  const [valor, setValor] = useState("");

  const centavos = Math.round(Number(valor.replace(",", ".")) * 100);
  const valido = Number.isFinite(centavos) && centavos > 0;
  const depois = valido
    ? sentido === "creditar"
      ? saldoCentavos + centavos
      : saldoCentavos - centavos
    : saldoCentavos;

  return (
    <>
      <Button size="sm" variant="secondary" onPress={() => setAberto(true)}>
        <Icon icon="lucide:wallet" className="size-4" />
        Ajustar saldo
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-[420px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Ajustar saldo de {nome}</Modal.Heading>
              <p className="text-muted text-sm">
                Saldo atual: {formatarCentavos(saldoCentavos)}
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
                      if (escolhido === "creditar" || escolhido === "debitar") {
                        setSentido(escolhido);
                      }
                    }}
                  >
                    <ToggleButton id="creditar">Creditar</ToggleButton>
                    <ToggleButton id="debitar">Debitar</ToggleButton>
                  </ToggleButtonGroup>
                </div>

                <TextField
                  name="valor"
                  value={valor}
                  onChange={setValor}
                  isRequired
                  fullWidth
                  inputMode="decimal"
                >
                  <Label>Valor (R$)</Label>
                  <Input placeholder="10,00" />
                </TextField>

                <TextField name="motivo" isRequired fullWidth>
                  <Label>Motivo</Label>
                  <Input placeholder="Ex.: compensação por falha no envio" />
                  <Description>
                    Aparece no extrato do cliente. Seja específico.
                  </Description>
                </TextField>

                {valido && (
                  <div className="rounded-lg bg-surface-secondary p-3 space-y-1">
                    <p className="text-muted text-xs">Saldo depois do ajuste</p>
                    <p
                      className={`mono text-xl font-semibold ${
                        depois < 0 ? "text-danger" : ""
                      }`}
                    >
                      {formatarCentavos(depois)}
                    </p>
                    {depois < 0 && (
                      <p className="text-danger text-xs">
                        O débito é maior que o saldo e vai ser recusado.
                      </p>
                    )}
                  </div>
                )}

                {estado && (
                  <Alert status={estado.ok ? "success" : "danger"}>
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Description>
                        {estado.ok ? estado.mensagem : estado.erro}
                      </Alert.Description>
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
                  isDisabled={!valido || depois < 0}
                >
                  {enviando
                    ? "Aplicando…"
                    : sentido === "debitar"
                      ? "Debitar"
                      : "Creditar"}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
