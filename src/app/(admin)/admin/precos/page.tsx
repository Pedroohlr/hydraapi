import NextLink from "next/link";
import { Alert, Card, Chip, Input, Label, Table, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, AvisoErro, Vazio } from "@/components/ui";
import { PrecoModal } from "@/components/admin-preco-modal";
import { BotaoAtivarCatalogo } from "@/components/botao-ativar-catalogo";
import { ConfirmForm } from "@/components/confirm-form";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { listarServicos, mensagemDeErro } from "@/lib/meusms";
import {
  CHAVES_CONFIG,
  calcularPreco,
  escolherRegra,
  formatarCentavos,
  lerConfigNumero,
} from "@/lib/precos";
import { SERVIDORES, ehServidor, formatarQuantidade, nomeServico, type Servidor } from "@/lib/dominio";
import { alternarRegra, apagarRegra } from "../actions";

const POR_PAGINA = 40;

export default async function PrecosAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ servidor?: string; q?: string; pagina?: string; so?: string }>;
}) {
  await exigirAdmin();

  const { servidor: servidorParam, q, pagina: paginaParam, so } = await searchParams;
  const numero = Number(servidorParam);
  const servidor: Servidor = ehServidor(numero) ? numero : 1;
  const busca = (q ?? "").trim().toLowerCase();
  const pagina = Math.max(1, Number(paginaParam) || 1);
  const soAVenda = so === "venda";

  const [regras, markupPadraoPct] = await Promise.all([
    prisma.precoServico.findMany({
      where: { tipo: "NUMERO_VIRTUAL" },
      orderBy: [{ produto: "asc" }, { servidor: "asc" }],
    }),
    lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
  ]);

  let catalogo: { produto: string; custoCentavos: number; estoque: number }[] = [];
  let erro: string | null = null;
  try {
    const servicos = await listarServicos(servidor);
    catalogo = servicos.map((s) => ({
      produto: s.product,
      custoCentavos: Math.round(Number(s.price) * 100),
      estoque: s.count,
    }));
  } catch (e) {
    erro = mensagemDeErro(e);
  }

  const linhas = catalogo
    .map((item) => {
      const regra = escolherRegra(regras, item.produto, servidor);
      const preco = calcularPreco(item.custoCentavos / 100, regra, markupPadraoPct);
      return { ...item, regra, preco };
    })
    .filter((l) => (busca ? l.produto.toLowerCase().includes(busca) : true))
    .filter((l) => (soAVenda ? l.preco !== null : true))
    .sort((a, b) => {
      // À venda primeiro, depois por margem — o que está dando prejuízo sobe.
      const aVenda = a.preco !== null;
      const bVenda = b.preco !== null;
      if (aVenda !== bVenda) return aVenda ? -1 : 1;
      if (a.preco && b.preco) return a.preco.margemCentavos - b.preco.margemCentavos;
      return a.produto.localeCompare(b.produto);
    });

  const totalPaginas = Math.max(1, Math.ceil(linhas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = linhas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  const aVenda = linhas.filter((l) => l.preco !== null).length;
  const prejuizo = linhas.filter((l) => l.preco && l.preco.margemCentavos <= 0);

  const params = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ servidor: String(servidor), ...extra });
    if (busca) p.set("q", busca);
    if (soAVenda) p.set("so", "venda");
    return p.toString();
  };

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Preços"
        descricao={`Markup padrão de ${markupPadraoPct}%. Cada serviço pode ter regra própria.`}
        acoes={
          <div className="flex items-center gap-2">
            <NextLink href="/admin/config" className="button button--secondary button--sm">
              <Icon icon="lucide:settings" className="size-4" />
              Markup padrão
            </NextLink>
            <BotaoAtivarCatalogo />
          </div>
        }
      />

      {prejuizo.length > 0 && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {prejuizo.length === 1
                ? "1 serviço com margem negativa"
                : `${prejuizo.length} serviços com margem negativa`}
            </Alert.Title>
            <Alert.Description>
              O custo do fornecedor subiu acima do seu preço fixo:{" "}
              {prejuizo.map((l) => l.produto).slice(0, 6).join(", ")}
              {prejuizo.length > 6 ? "…" : ""}. Eles aparecem no topo da tabela.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {SERVIDORES.map((s) => (
          <NextLink
            key={s}
            href={`/admin/precos?servidor=${s}${soAVenda ? "&so=venda" : ""}`}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              s === servidor
                ? "bg-accent text-accent-foreground"
                : "bg-surface text-muted hover:text-foreground"
            }`}
          >
            Servidor {s}
          </NextLink>
        ))}

        <span className="flex-1" />

        <NextLink
          href={`/admin/precos?${new URLSearchParams({
            servidor: String(servidor),
            ...(soAVenda ? {} : { so: "venda" }),
          })}`}
          className={`button button--sm ${soAVenda ? "button--primary" : "button--secondary"}`}
        >
          {soAVenda ? `Só à venda (${aVenda})` : "Filtrar: só à venda"}
        </NextLink>
      </div>

      <form className="flex items-end gap-2" action="/admin/precos">
        <input type="hidden" name="servidor" value={servidor} />
        {soAVenda && <input type="hidden" name="so" value="venda" />}
        <TextField name="q" defaultValue={busca} fullWidth className="max-w-sm">
          <Label className="text-sm">Buscar serviço no catálogo</Label>
          <Input placeholder="whatsapp, instagram, google…" />
        </TextField>
        <button type="submit" className="button button--secondary">
          <Icon icon="lucide:search" className="size-4" />
          Buscar
        </button>
        {busca && (
          <NextLink href={`/admin/precos?servidor=${servidor}`} className="button button--ghost">
            Limpar
          </NextLink>
        )}
      </form>

      {erro ? (
        <AvisoErro titulo="Não deu para carregar o catálogo do fornecedor" mensagem={erro} />
      ) : visiveis.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:package-search" texto="Nenhum serviço com esse filtro." />
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <p className="text-muted text-sm">
            {formatarQuantidade(linhas.length)} serviços no servidor {servidor} ·{" "}
            {formatarQuantidade(aVenda)} à venda
          </p>

          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Preços por serviço">
                <Table.Header>
                  <Table.Column isRowHeader>Serviço</Table.Column>
                  <Table.Column>Custo</Table.Column>
                  <Table.Column>Venda</Table.Column>
                  <Table.Column>Margem</Table.Column>
                  <Table.Column>Regra</Table.Column>
                  <Table.Column>Estoque</Table.Column>
                  <Table.Column>Ações</Table.Column>
                </Table.Header>
                <Table.Body>
                  {visiveis.map((linha) => {
                    const regraDoServidor =
                      linha.regra && linha.regra.servidor === servidor ? linha.regra : null;
                    return (
                      <Table.Row key={linha.produto}>
                        <Table.Cell>
                          <div className="flex flex-col">
                            <span className="text-sm">{nomeServico(linha.produto)}</span>
                            <span className="mono text-xs text-muted">{linha.produto}</span>
                          </div>
                        </Table.Cell>

                        <Table.Cell className="mono text-sm">
                          {formatarCentavos(linha.custoCentavos)}
                        </Table.Cell>

                        <Table.Cell className="mono text-sm">
                          {linha.preco ? (
                            formatarCentavos(linha.preco.vendaCentavos)
                          ) : (
                            <span className="text-muted text-xs">não vendido</span>
                          )}
                        </Table.Cell>

                        <Table.Cell>
                          {linha.preco ? (
                            <span
                              className={`mono text-sm ${
                                linha.preco.margemCentavos <= 0 ? "text-danger" : "text-success"
                              }`}
                            >
                              {formatarCentavos(linha.preco.margemCentavos)}
                            </span>
                          ) : (
                            <span className="text-muted text-xs">—</span>
                          )}
                        </Table.Cell>

                        <Table.Cell>
                          {!linha.regra ? (
                            <span className="text-muted text-xs">sem regra</span>
                          ) : (
                            <div className="flex flex-col gap-1 items-start">
                              <Chip size="sm" variant="soft" color={linha.regra.ativo ? "success" : "default"}>
                                {linha.regra.ativo ? "à venda" : "desativado"}
                              </Chip>
                              <span className="text-muted text-xs">
                                {linha.preco?.origem === "preco_fixo"
                                  ? "preço fixo"
                                  : linha.preco?.origem === "markup_proprio"
                                    ? `markup ${linha.preco.markupAplicadoPct}%`
                                    : `padrão ${markupPadraoPct}%`}
                                {linha.regra.servidor === null ? " · geral" : ` · srv ${linha.regra.servidor}`}
                              </span>
                            </div>
                          )}
                        </Table.Cell>

                        <Table.Cell className="text-xs text-muted">
                          {linha.estoque === 0 ? "esgotado" : formatarQuantidade(linha.estoque)}
                        </Table.Cell>

                        <Table.Cell>
                          <div className="flex items-center gap-1.5">
                            <PrecoModal
                              produto={linha.produto}
                              servidor={regraDoServidor ? servidor : (linha.regra?.servidor ?? null)}
                              custoCentavos={linha.custoCentavos}
                              markupAtual={
                                linha.regra?.markupPct !== null && linha.regra?.markupPct !== undefined
                                  ? Number(linha.regra.markupPct)
                                  : null
                              }
                              precoFixoAtual={linha.regra?.precoFixoCentavos ?? null}
                              minimoAtual={linha.regra?.minimoCentavos ?? null}
                              ativoAtual={linha.regra?.ativo ?? true}
                              markupPadraoPct={markupPadraoPct}
                              rotuloBotao={linha.regra ? "Editar" : "Pôr à venda"}
                              variante={linha.regra ? "secondary" : "primary"}
                            />

                            {linha.regra && (
                              <>
                                <ConfirmForm
                                  action={alternarRegra.bind(null, linha.regra.id)}
                                  confirmMessage={
                                    linha.regra.ativo
                                      ? `Tirar ${linha.produto} do catálogo dos clientes?`
                                      : `Voltar a vender ${linha.produto}?`
                                  }
                                >
                                  <button
                                    type="submit"
                                    className="button button--ghost button--sm button--icon-only"
                                    aria-label={linha.regra.ativo ? "Desativar" : "Ativar"}
                                  >
                                    <Icon
                                      icon={linha.regra.ativo ? "lucide:eye-off" : "lucide:eye"}
                                      className="size-4"
                                    />
                                  </button>
                                </ConfirmForm>

                                <ConfirmForm
                                  action={apagarRegra.bind(null, linha.regra.id)}
                                  confirmMessage={`Apagar a regra de preço de ${linha.produto}? Ele sai do catálogo.`}
                                >
                                  <button
                                    type="submit"
                                    className="button button--ghost button--sm button--icon-only"
                                    aria-label="Apagar regra"
                                  >
                                    <Icon icon="lucide:trash-2" className="size-4" />
                                  </button>
                                </ConfirmForm>
                              </>
                            )}
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>

          {totalPaginas > 1 && (
            <div className="flex items-center justify-between text-sm text-muted">
              <p>
                Página {paginaAtual} de {totalPaginas}
              </p>
              <div className="flex gap-2">
                {paginaAtual > 1 && (
                  <NextLink
                    href={`/admin/precos?${params({ pagina: String(paginaAtual - 1) })}`}
                    className="button button--secondary button--sm"
                  >
                    Anterior
                  </NextLink>
                )}
                {paginaAtual < totalPaginas && (
                  <NextLink
                    href={`/admin/precos?${params({ pagina: String(paginaAtual + 1) })}`}
                    className="button button--secondary button--sm"
                  >
                    Próxima
                  </NextLink>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
