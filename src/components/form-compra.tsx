"use client";

import { useActionState, useRef, useState } from "react";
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
  cotar,
  paisesDisponiveis,
  type ResultadoCompra,
} from "@/app/(cliente)/app/actions";
import {
  ACRESCIMO_DDD,
  INFO_SERVIDOR,
  aceitaOperadora,
  formatarQuantidade,
  iconeServico,
  nomeServico,
  paisPorCodigo,
  rotuloOperadora,
  type Servidor,
} from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

type Cotacao = { vendaCentavos: number; estoque: number };

/**
 * Compra de número. O preço mostrado é sempre o que o servidor cotou para o
 * país escolhido (`cotar`), e vai junto na compra como `precoEsperadoCentavos`
 * — se o preço subir nesse meio-tempo, a compra é recusada em vez de cobrar
 * diferente do que o cliente viu.
 */
export function FormCompra({
  produto,
  servidor,
  vendaCentavos,
  estoque,
  saldoCentavos,
}: {
  produto: string;
  servidor: Servidor;
  vendaCentavos: number;
  estoque: number;
  saldoCentavos: number;
}) {
  const info = INFO_SERVIDOR[servidor];
  const temOperadora = aceitaOperadora(servidor, produto);

  // Preço mudou (ou acabou o estoque) entre a cotação e a compra: cota de
  // novo para o cliente ver o valor atual antes de tentar outra vez.
  const [estado, acao, enviando] = useActionState<ResultadoCompra, FormData>(
    async (anterior, dados) => {
      const resultado = await comprar(anterior, dados);
      if (resultado?.codigo === "preco_alterado" || resultado?.codigo === "sem_estoque") {
        void atualizarCotacao(String(dados.get("pais") || "brazil"));
      }
      return resultado;
    },
    undefined,
  );

  const [aberto, setAberto] = useState(false);
  const [pais, setPais] = useState("brazil");
  const [operadora, setOperadora] = useState("");
  const [usarDdd, setUsarDdd] = useState(false);
  const [ddd, setDdd] = useState(11);

  const [paises, setPaises] = useState<{ codigo: string; estoque: number }[] | null>(null);
  const [erroPaises, setErroPaises] = useState<string | null>(null);
  const [carregandoPaises, setCarregandoPaises] = useState(false);

  const [cotacao, setCotacao] = useState<Cotacao | null>(null);
  const [erroCotacao, setErroCotacao] = useState<string | null>(null);
  const [cotando, setCotando] = useState(false);
  const pedidoCotacao = useRef(0);

  async function atualizarCotacao(paisAlvo: string) {
    const id = ++pedidoCotacao.current;
    setCotando(true);
    setErroCotacao(null);
    try {
      const r = await cotar(produto, servidor, paisAlvo);
      if (id !== pedidoCotacao.current) return; // resposta antiga
      if (r.ok) setCotacao({ vendaCentavos: r.vendaCentavos, estoque: r.estoque });
      else {
        setCotacao(null);
        setErroCotacao(r.erro);
      }
    } catch {
      if (id === pedidoCotacao.current) {
        setCotacao(null);
        setErroCotacao("Sem conexão. Verifique a internet e tente de novo.");
      }
    } finally {
      if (id === pedidoCotacao.current) setCotando(false);
    }
  }

  async function carregarPaises() {
    setCarregandoPaises(true);
    setErroPaises(null);
    try {
      const r = await paisesDisponiveis(produto, servidor);
      if (r.ok) setPaises(r.paises);
      else setErroPaises(r.erro);
    } catch {
      setErroPaises("Sem conexão. Verifique a internet e tente de novo.");
    } finally {
      setCarregandoPaises(false);
    }
  }

  function abrir() {
    setAberto(true);
    // Sempre cota de novo ao abrir: o preço da vitrine pode ter alguns minutos.
    void atualizarCotacao(pais);
    if (paises === null && !carregandoPaises) void carregarPaises();
  }

  function trocarPais(novo: string) {
    setPais(novo);
    void atualizarCotacao(novo);
  }

  const baseCentavos = cotacao?.vendaCentavos ?? vendaCentavos;
  const precoFinal = usarDdd ? Math.ceil(baseCentavos * (1 + ACRESCIMO_DDD)) : baseCentavos;
  const estoqueFinal = cotacao?.estoque ?? estoque;
  const saldoCobre = saldoCentavos >= precoFinal;
  const prontoParaComprar = cotacao !== null && !cotando && !erroCotacao;
  const outrosPaises = (paises ?? []).filter((p) => p.estoque > 0 || p.codigo === pais);

  return (
    <>
      <Button size="sm" variant="primary" fullWidth isDisabled={estoque === 0} onPress={abrir}>
        <Icon icon="lucide:shopping-cart" className="size-4" aria-hidden />
        {estoque === 0 ? "Esgotado" : "Comprar"}
      </Button>

      <Modal.Backdrop isOpen={aberto} onOpenChange={setAberto}>
        <Modal.Container placement="auto">
          <Modal.Dialog className="sm:max-w-[460px]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>
                <span className="flex items-center gap-2">
                  <Icon icon={iconeServico(produto)} className="size-5" aria-hidden />
                  {nomeServico(produto)}
                </span>
              </Modal.Heading>
              <p className="text-muted text-sm">
                {info.rotulo} · {info.resumo}
              </p>
            </Modal.Header>

            <form action={acao}>
              <input type="hidden" name="produto" value={produto} />
              <input type="hidden" name="servidor" value={servidor} />
              <input type="hidden" name="pais" value={pais} />
              <input type="hidden" name="precoEsperadoCentavos" value={precoFinal} />
              {temOperadora && operadora && (
                <input type="hidden" name="operadora" value={operadora} />
              )}
              {info.permiteDdd && usarDdd && <input type="hidden" name="ddd" value={ddd} />}

              <Modal.Body className="space-y-4">
                {/* País */}
                {carregandoPaises && paises === null ? (
                  <div className="flex items-center gap-2 text-muted text-sm">
                    <Spinner size="sm" /> Carregando países…
                  </div>
                ) : erroPaises ? (
                  <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Não deu para carregar os países</Alert.Title>
                      <Alert.Description>
                        {erroPaises} Você ainda pode comprar um número do Brasil.
                      </Alert.Description>
                    </Alert.Content>
                    <Button size="sm" variant="secondary" onPress={carregarPaises}>
                      Tentar de novo
                    </Button>
                  </Alert>
                ) : outrosPaises.length > 1 ? (
                  <Select
                    fullWidth
                    placeholder="Escolha o país"
                    value={pais}
                    onChange={(valor) => valor && trocarPais(String(valor))}
                  >
                    <Label>País do número</Label>
                    <Select.Trigger>
                      <Select.Value />
                      <Select.Indicator />
                    </Select.Trigger>
                    <Description>O preço muda conforme o país.</Description>
                    <Select.Popover>
                      <ListBox>
                        {outrosPaises.map((p) => {
                          const dados = paisPorCodigo(p.codigo);
                          return (
                            <ListBox.Item key={p.codigo} id={p.codigo} textValue={dados.nome}>
                              <Icon icon={dados.icone} className="size-4 shrink-0" aria-hidden />
                              <Label>{dados.nome}</Label>
                              <Description>{formatarQuantidade(p.estoque)} disponíveis</Description>
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          );
                        })}
                      </ListBox>
                    </Select.Popover>
                  </Select>
                ) : (
                  <p className="text-sm flex items-center gap-2">
                    <Icon icon={paisPorCodigo(pais).icone} className="size-4" aria-hidden />
                    Número do {paisPorCodigo(pais).nome}
                  </p>
                )}

                {temOperadora && (
                  <Select
                    fullWidth
                    placeholder="Automática (recomendado)"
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
                      Em branco, escolhemos a que estiver entregando melhor agora.
                    </Description>
                    <Select.Popover>
                      <ListBox>
                        {info.operadoras.map((op) => (
                          <ListBox.Item key={op} id={op} textValue={rotuloOperadora(op)}>
                            {rotuloOperadora(op)}
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    </Select.Popover>
                  </Select>
                )}

                {info.permiteDdd && pais === "brazil" && (
                  <>
                    {!usarDdd ? (
                      <Button size="sm" variant="tertiary" onPress={() => setUsarDdd(true)}>
                        <Icon icon="lucide:map-pin" className="size-4" aria-hidden />
                        Escolher DDD (+30%)
                      </Button>
                    ) : (
                      <div className="flex items-end gap-2">
                        <NumberField
                          value={ddd}
                          onChange={(v) => setDdd(Number.isFinite(v) ? v : 11)}
                          minValue={11}
                          maxValue={99}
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

                <Separator />

                <div className="flex items-end justify-between gap-3" aria-live="polite">
                  <div>
                    <p className="text-muted text-xs">Você paga</p>
                    <p className="mono text-2xl font-semibold flex items-center gap-2">
                      {cotando ? <Spinner size="sm" /> : null}
                      <span className={cotando ? "opacity-50" : ""}>{formatarCentavos(precoFinal)}</span>
                    </p>
                    {usarDdd && (
                      <p className="text-muted text-xs">
                        {formatarCentavos(baseCentavos)} + 30% pela escolha do DDD
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-muted text-xs">Seu saldo</p>
                    <p className={`mono text-sm ${saldoCobre ? "text-muted" : "text-danger"}`}>
                      {formatarCentavos(saldoCentavos)}
                    </p>
                    <p className="text-muted text-xs">
                      {formatarQuantidade(estoqueFinal)} disponíveis
                    </p>
                  </div>
                </div>

                {erroCotacao ? (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Não conseguimos confirmar o preço</Alert.Title>
                      <Alert.Description>{erroCotacao}</Alert.Description>
                    </Alert.Content>
                    <Button size="sm" variant="secondary" onPress={() => atualizarCotacao(pais)}>
                      Tentar de novo
                    </Button>
                  </Alert>
                ) : !saldoCobre ? (
                  <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Saldo insuficiente</Alert.Title>
                      <Alert.Description>
                        Faltam {formatarCentavos(precoFinal - saldoCentavos)}.{" "}
                        <NextLink href="/app/carteira" className="underline underline-offset-2">
                          Adicionar saldo
                        </NextLink>
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                ) : (
                  <p className="text-muted text-xs flex items-start gap-2">
                    <Icon icon="lucide:shield-check" className="size-4 shrink-0 text-success" aria-hidden />
                    Se o SMS não chegar, o valor volta automaticamente para o seu saldo.
                  </p>
                )}

                {estado?.erro && !enviando && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>
                        {estado.codigo === "preco_alterado" ? "O preço mudou" : "Não deu para comprar"}
                      </Alert.Title>
                      <Alert.Description>
                        {estado.erro}
                        {estado.codigo === "preco_alterado" && " Confira o novo valor acima."}
                        {estado.codigo === "saldo" && (
                          <>
                            {" "}
                            <NextLink href="/app/carteira" className="underline underline-offset-2">
                              Adicionar saldo
                            </NextLink>
                          </>
                        )}
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
              </Modal.Body>

              <Modal.Footer>
                <Button variant="secondary" slot="close" type="button" isDisabled={enviando}>
                  Voltar
                </Button>
                <Button
                  variant="primary"
                  type="submit"
                  isPending={enviando}
                  isDisabled={!prontoParaComprar || !saldoCobre || estoqueFinal === 0}
                >
                  {enviando
                    ? "Reservando…"
                    : cotando
                      ? "Consultando preço…"
                      : `Comprar por ${formatarCentavos(precoFinal)}`}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
