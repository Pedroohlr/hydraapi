"use client";

import { useActionState, useState } from "react";
import {
  Alert,
  Button,
  Description,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { Icon } from "@iconify/react";
import { salvarRegraPreco, type Resultado } from "@/app/(admin)/admin/actions";
import { formatarCentavos } from "@/lib/formato";

/**
 * Edita a regra de preço de um serviço. O preview mostra o que o cliente vai
 * pagar com o custo atual — sem isso, markup percentual é adivinhação.
 */
export function PrecoModal({
  produto,
  servidor,
  custoCentavos,
  markupAtual,
  precoFixoAtual,
  minimoAtual,
  ativoAtual,
  markupPadraoPct,
  rotuloBotao = "Editar preço",
  variante = "secondary",
}: {
  produto: string;
  servidor: number | null;
  custoCentavos: number | null;
  markupAtual: number | null;
  precoFixoAtual: number | null;
  minimoAtual: number | null;
  ativoAtual: boolean;
  markupPadraoPct: number;
  rotuloBotao?: string;
  variante?: "primary" | "secondary" | "tertiary" | "ghost";
}) {
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    salvarRegraPreco,
    undefined,
  );

  const [aberto, setAberto] = useState(false);
  const [modo, setModo] = useState<"markup" | "fixo">(
    precoFixoAtual !== null ? "fixo" : "markup",
  );
  const [valor, setValor] = useState(
    precoFixoAtual !== null
      ? (precoFixoAtual / 100).toFixed(2).replace(".", ",")
      : String(markupAtual ?? markupPadraoPct),
  );
  const [minimo, setMinimo] = useState(
    minimoAtual !== null ? (minimoAtual / 100).toFixed(2).replace(".", ",") : "",
  );
  const [ativo, setAtivo] = useState(ativoAtual);
  const [escopo, setEscopo] = useState(servidor === null ? "" : String(servidor));

  // Preview do preço final com o custo de hoje.
  const numero = Number(valor.replace(",", "."));
  const minimoCentavos = minimo ? Math.round(Number(minimo.replace(",", ".")) * 100) : 0;
  let previa: number | null = null;
  if (Number.isFinite(numero)) {
    if (modo === "fixo") previa = Math.round(numero * 100);
    else if (custoCentavos !== null) previa = Math.ceil(custoCentavos * (1 + numero / 100));
  }
  if (previa !== null && minimoCentavos > 0) previa = Math.max(previa, minimoCentavos);

  const margem = previa !== null && custoCentavos !== null ? previa - custoCentavos : null;

  return (
    <>
      <Button size="sm" variant={variante} onPress={() => setAberto(true)}>
        <Icon icon="lucide:pencil" className="size-3.5" />
        {rotuloBotao}
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-[460px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Preço de {produto}</Modal.Heading>
              <p className="text-muted text-sm">
                {custoCentavos !== null
                  ? `Custo atual no fornecedor: ${formatarCentavos(custoCentavos)}`
                  : "Serviço sem custo conhecido no momento."}
              </p>
            </Modal.Header>

            <form action={acao}>
              <input type="hidden" name="produto" value={produto} />
              <input type="hidden" name="servidor" value={escopo} />
              <input type="hidden" name="modo" value={modo} />
              <input type="hidden" name="ativo" value={ativo ? "on" : "off"} />

              <Modal.Body className="space-y-4">
                <Select
                  fullWidth
                  value={escopo}
                  onChange={(v) => setEscopo(String(v))}
                  placeholder="Escolha o escopo"
                >
                  <Label>Vale para</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Description>
                    Regra de um servidor específico tem prioridade sobre a regra geral.
                  </Description>
                  <Select.Popover>
                    <ListBox>
                      <ListBox.Item id="" textValue="Todos os servidores">
                        Todos os servidores
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="1" textValue="Somente servidor 1">
                        Somente servidor 1
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="2" textValue="Somente servidor 2">
                        Somente servidor 2
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="3" textValue="Somente servidor 3">
                        Somente servidor 3
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    </ListBox>
                  </Select.Popover>
                </Select>

                <div className="space-y-2">
                  <Label>Como calcular</Label>
                  <ToggleButtonGroup
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[modo]}
                    onSelectionChange={(chaves) => {
                      const escolhido = Array.from(chaves)[0];
                      if (escolhido === "markup" || escolhido === "fixo") setModo(escolhido);
                    }}
                  >
                    <ToggleButton id="markup">Markup %</ToggleButton>
                    <ToggleButton id="fixo">Preço fixo</ToggleButton>
                  </ToggleButtonGroup>
                  <p className="text-muted text-xs">
                    {modo === "markup"
                      ? "Acompanha a variação de custo do fornecedor automaticamente."
                      : "Preço travado: se o custo subir, a margem cai sem aviso."}
                  </p>
                </div>

                <TextField
                  name="valor"
                  value={valor}
                  onChange={setValor}
                  isRequired
                  fullWidth
                  inputMode="decimal"
                >
                  <Label>{modo === "markup" ? "Markup (%)" : "Preço de venda (R$)"}</Label>
                  <Input placeholder={modo === "markup" ? "60" : "1,50"} />
                  {modo === "markup" && (
                    <Description>
                      Em branco no cadastro, usaria o padrão global de {markupPadraoPct}%.
                    </Description>
                  )}
                </TextField>

                {modo === "markup" && (
                  <TextField
                    name="minimo"
                    value={minimo}
                    onChange={setMinimo}
                    fullWidth
                    inputMode="decimal"
                  >
                    <Label>Preço mínimo (R$) — opcional</Label>
                    <Input placeholder="0,50" />
                    <Description>
                      Piso de venda, para o markup não gerar valor irrisório em serviço barato.
                    </Description>
                  </TextField>
                )}

                <Switch isSelected={ativo} onChange={setAtivo}>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <Switch.Content>
                    <Label>À venda</Label>
                    <Description>Desligado, o serviço sai do catálogo do cliente.</Description>
                  </Switch.Content>
                </Switch>

                {previa !== null && (
                  <div className="rounded-lg bg-surface-secondary p-4 space-y-1">
                    <p className="text-muted text-xs">O cliente vai pagar</p>
                    <p className="mono text-2xl font-semibold">{formatarCentavos(previa)}</p>
                    {margem !== null && (
                      <p
                        className={`text-xs ${margem <= 0 ? "text-danger" : "text-muted"}`}
                      >
                        {margem <= 0
                          ? `Margem negativa de ${formatarCentavos(Math.abs(margem))} — você perde dinheiro em cada venda.`
                          : `Margem de ${formatarCentavos(margem)} por número.`}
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
                <Button variant="primary" type="submit" isPending={enviando}>
                  {enviando ? "Salvando…" : "Salvar preço"}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
