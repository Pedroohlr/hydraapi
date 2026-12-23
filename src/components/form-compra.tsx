"use client";

import { useActionState, useState, useTransition } from "react";
import NextLink from "next/link";
import {
  Alert,
  Button,
  Description,
  Label,
  ListBox,
  Modal,
  NumberField,
  Select,
  Separator,
  Spinner,
} from "@heroui/react";
import { Icon } from "@iconify/react";
import {
  comprar,
  paisesDisponiveis,
  type ResultadoCompra,
} from "@/app/(cliente)/app/actions";
import type { PaisDoServico } from "@/lib/meusms";
import {
  ACRESCIMO_DDD,
  INFO_SERVIDOR,
  aceitaOperadora,
  formatarQuantidade,
  iconeServico,
  nomeServico,
  paisPorCodigo,
  type Servidor,
} from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

/**
 * Compra na área do cliente: o preço exibido é o nosso preço de venda (já com
 * markup) e o débito sai da carteira, nunca do saldo do fornecedor.
 */
export function FormCompra({
  produto,
  servidor,
  vendaCentavos,
  estoque,
  saldoCentavos,
  /** Markup já está no preço base; o país pode mudar o custo e, com ele, a venda. */
  markupPct,
}: {
  produto: string;
  servidor: Servidor;
  vendaCentavos: number;
  estoque: number;
  saldoCentavos: number;
  markupPct: number;
}) {
  const info = INFO_SERVIDOR[servidor];
  const temOperadora = aceitaOperadora(servidor, produto);

  const [estado, acao, enviando] = useActionState<ResultadoCompra, FormData>(comprar, undefined);

  const [aberto, setAberto] = useState(false);
  const [pais, setPais] = useState("brazil");
  const [operadora, setOperadora] = useState("");
  const [usarDdd, setUsarDdd] = useState(false);
  const [ddd, setDdd] = useState(11);

  const [paises, setPaises] = useState<PaisDoServico[] | null>(null);
  const [carregando, iniciarCarga] = useTransition();

  // Países buscados só ao abrir: a tela lista vários serviços e isso seria uma
  // chamada por cartão.
  function abrir() {
    setAberto(true);
    if (paises === null) {
      iniciarCarga(async () => setPaises(await paisesDisponiveis(produto, servidor)));
    }
  }

  const paisSelecionado = paises?.find((p) => p.country === pais);
  // Outro país tem custo próprio no fornecedor, então reaplicamos o markup
  // sobre ele para o preço exibido não mentir.
  const baseCentavos = paisSelecionado
    ? Math.ceil(Math.round(Number(paisSelecionado.price) * 100) * (1 + markupPct / 100))
    : vendaCentavos;
  const precoFinal = usarDdd ? Math.ceil(baseCentavos * (1 + ACRESCIMO_DDD)) : baseCentavos;
  const estoqueFinal = paisSelecionado?.count ?? estoque;
  const saldoCobre = saldoCentavos >= precoFinal;

  return (
    <>
      <Button size="sm" variant="primary" fullWidth isDisabled={estoque === 0} onPress={abrir}>
        <Icon icon="lucide:shopping-cart" className="size-4" />
        {estoque === 0 ? "Sem números" : "Comprar"}
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-[460px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>
                <span className="flex items-center gap-2">
                  <Icon icon={iconeServico(produto)} className="size-5" />
                  {nomeServico(produto)}
                </span>
              </Modal.Heading>
              <p className="text-muted text-sm">{info.resumo}</p>
            </Modal.Header>

            <form action={acao}>
              <input type="hidden" name="produto" value={produto} />
              <input type="hidden" name="servidor" value={servidor} />
              <input type="hidden" name="pais" value={pais} />
              {temOperadora && operadora && (
                <input type="hidden" name="operadora" value={operadora} />
              )}
              {info.permiteDdd && usarDdd && <input type="hidden" name="ddd" value={ddd} />}

              <Modal.Body className="space-y-4">
                {carregando && paises === null ? (
                  <div className="flex items-center gap-2 text-muted text-sm">
                    <Spinner size="sm" /> Carregando opções…
                  </div>
                ) : (
                  <>
                    {paises && paises.length > 1 && (
                      <Select
                        fullWidth
                        placeholder="Escolha o país"
                        value={pais}
                        onChange={(valor) => setPais(String(valor))}
                      >
                        <Label>País do número</Label>
                        <Select.Trigger>
                          <Select.Value />
                          <Select.Indicator />
                        </Select.Trigger>
                        <Description>Cada país tem preço e estoque próprios.</Description>
                        <Select.Popover>
                          <ListBox>
                            {paises.map((p) => {
                              const dados = paisPorCodigo(p.country);
                              const preco = Math.ceil(
                                Math.round(Number(p.price) * 100) * (1 + markupPct / 100),
                              );
                              return (
                                <ListBox.Item
                                  key={p.country}
                                  id={p.country}
                                  textValue={`${dados.nome}`}
                                >
                                  <Icon icon={dados.icone} className="size-4 shrink-0" />
                                  <Label>
                                    {dados.nome} — {formatarCentavos(preco)}
                                  </Label>
                                  <Description>
                                    {formatarQuantidade(p.count)} disponíveis
                                  </Description>
                                  <ListBox.ItemIndicator />
                                </ListBox.Item>
                              );
                            })}
                          </ListBox>
                        </Select.Popover>
                      </Select>
                    )}

                    {temOperadora && (
                      <Select
                        fullWidth
                        placeholder="Qualquer (recomendado)"
                        value={operadora || null}
                        onChange={(valor) => setOperadora(valor ? String(valor) : "")}
                        onClear={() => setOperadora("")}
                      >
                        <Label>{info.rotuloOperadora}</Label>
                        <Select.Trigger>
                          <Select.Value />
                          <Select.ClearButton />
                          <Select.Indicator />
                        </Select.Trigger>
                        <Description>
                          Em branco, escolhemos a que mais entrega e trocamos sozinho se faltar
                          número.
                        </Description>
                        <Select.Popover>
                          <ListBox>
                            {info.operadoras.map((op) => (
                              <ListBox.Item key={op} id={op} textValue={op}>
                                {op}
                                <ListBox.ItemIndicator />
                              </ListBox.Item>
                            ))}
                          </ListBox>
                        </Select.Popover>
                      </Select>
                    )}

                    {info.permiteDdd && (
                      <>
                        <Separator />
                        {!usarDdd ? (
                          <Button size="sm" variant="tertiary" onPress={() => setUsarDdd(true)}>
                            <Icon icon="lucide:map-pin" className="size-4" />
                            Escolher DDD (+30%)
                          </Button>
                        ) : (
                          <div className="flex items-end gap-2">
                            <NumberField
                              value={ddd}
                              onChange={(v) => setDdd(v ?? 11)}
                              minValue={11}
                              maxValue={99}
                              aria-label="DDD"
                            >
                              <Label>DDD</Label>
                              <NumberField.Group>
                                <NumberField.DecrementButton />
                                <NumberField.Input className="w-20" />
                                <NumberField.IncrementButton />
                              </NumberField.Group>
                            </NumberField>
                            <Button size="sm" variant="ghost" onPress={() => setUsarDdd(false)}>
                              Qualquer região
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}

                <Separator />

                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-muted text-xs">Você paga</p>
                    <p className="mono text-2xl font-semibold">{formatarCentavos(precoFinal)}</p>
                    {usarDdd && (
                      <p className="text-muted text-xs">
                        {formatarCentavos(baseCentavos)} + 30% pelo DDD
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-muted text-xs">Seu saldo</p>
                    <p
                      className={`mono text-sm ${saldoCobre ? "text-muted" : "text-danger"}`}
                    >
                      {formatarCentavos(saldoCentavos)}
                    </p>
                    <p className="text-muted text-xs">
                      {formatarQuantidade(estoqueFinal)} disponíveis
                    </p>
                  </div>
                </div>

                {saldoCobre ? (
                  <Alert>
                    <Alert.Indicator>
                      <Icon icon="lucide:shield-check" className="size-4" />
                    </Alert.Indicator>
                    <Alert.Content>
                      <Alert.Description>
                        Se o SMS não chegar, o valor volta automaticamente para o seu saldo.
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                ) : (
                  <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Saldo insuficiente</Alert.Title>
                      <Alert.Description>
                        Faltam {formatarCentavos(precoFinal - saldoCentavos)}.{" "}
                        <NextLink href="/app/carteira" className="underline">
                          Recarregar
                        </NextLink>
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}

                {estado?.erro && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Não deu para comprar</Alert.Title>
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
                  variant="primary"
                  type="submit"
                  isPending={enviando}
                  isDisabled={!saldoCobre || estoqueFinal === 0}
                >
                  {enviando ? "Comprando…" : `Comprar por ${formatarCentavos(precoFinal)}`}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
