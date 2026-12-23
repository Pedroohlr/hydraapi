import NextLink from "next/link";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, AvisoErro } from "@/components/ui";
import {
  AbasFiltro,
  CampoSelect,
  CampoTexto,
  FormFiltros,
  Kpi,
  Paginacao,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { PrecoModal } from "@/components/admin-preco-modal";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { listarServicos, mensagemDeErro } from "@/lib/meusms";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "@/lib/precos";
import { formatarCentavos, formatarPct } from "@/lib/formato";
import { SERVIDORES, ehServidor, formatarQuantidade, nomeServico, type Servidor } from "@/lib/dominio";
import { alternarRegra, apagarRegra, ativarCatalogoCompleto } from "../actions";

export const metadata = { title: "Preços — Admin" };

const POR_PAGINA = 40;

const FILTROS: Record<string, string> = {
  todos: "Todos",
  venda: "À venda",
  negativa: "Margem negativa ou zero",
  baixa: "Margem abaixo de 20%",
  sem_regra: "Sem regra (não vendido)",
  desativado: "Desativados",
  esgotado: "Sem estoque",
};

const ORDENS: Record<string, string> = {
  margem: "Menor margem primeiro",
  nome: "Nome",
  custo: "Maior custo",
  estoque: "Maior estoque",
};

export default async function PrecosAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const numero = Number(p.servidor);
  const servidor: Servidor = ehServidor(numero) ? numero : 1;
  const busca = (p.q ?? "").toLowerCase();
  const pagina = paginaDe(p.pagina);
  // `so=venda` é o parâmetro antigo; continua funcionando.
  const filtro = p.filtro && FILTROS[p.filtro] ? p.filtro : p.so === "venda" ? "venda" : "todos";
  const ordem = p.ordem && ORDENS[p.ordem] ? p.ordem : "margem";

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
      custoCentavos: Math.round(Number.parseFloat(String(s.price)) * 100) || 0,
      estoque: s.count,
    }));
  } catch (e) {
    erro = mensagemDeErro(e);
  }

  const todas = catalogo.map((item) => {
    const regra = escolherRegra(regras, item.produto, servidor);
    const preco = calcularPreco(item.custoCentavos / 100, regra, markupPadraoPct);
    const margemPct = preco && preco.vendaCentavos > 0 ? (preco.margemCentavos / preco.vendaCentavos) * 100 : null;
    return { ...item, regra, preco, margemPct };
  });

  const linhas = todas
    .filter((l) => (busca ? l.produto.toLowerCase().includes(busca) || nomeServico(l.produto).toLowerCase().includes(busca) : true))
    .filter((l) => {
      switch (filtro) {
        case "venda":
          return l.preco !== null;
        case "negativa":
          return l.preco !== null && l.preco.margemCentavos <= 0;
        case "baixa":
          return l.margemPct !== null && l.margemPct < 20;
        case "sem_regra":
          return !l.regra;
        case "desativado":
          return Boolean(l.regra && !l.regra.ativo);
        case "esgotado":
          return l.estoque === 0;
        default:
          return true;
      }
    })
    .sort((a, b) => {
      if (ordem === "nome") return nomeServico(a.produto).localeCompare(nomeServico(b.produto), "pt-BR");
      if (ordem === "custo") return b.custoCentavos - a.custoCentavos;
      if (ordem === "estoque") return b.estoque - a.estoque;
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

  const aVenda = todas.filter((l) => l.preco !== null).length;
  const prejuizo = todas.filter((l) => l.preco && l.preco.margemCentavos <= 0);
  const regrasDesativadas = regras.filter((r) => !r.ativo).length;
  const parametros = { ...p, servidor: String(servidor), filtro: filtro === "todos" ? undefined : filtro, so: undefined };

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Preços"
        descricao={`Markup padrão de ${markupPadraoPct}%. Cada serviço pode ter regra própria (por servidor ou geral).`}
        acoes={
          <div className="flex flex-wrap items-center gap-2 justify-end">
            <NextLink href="/admin/config" className="button button--secondary button--sm">
              <Icon icon="lucide:settings" className="size-4" aria-hidden />
              Markup padrão
            </NextLink>
            <BotaoAcao
              acao={ativarCatalogoCompleto}
              rotulo="Ativar catálogo inteiro"
              icone="lucide:zap"
              titulo="Pôr o catálogo inteiro à venda?"
              texto="Cria uma regra com o markup padrão para todo serviço do fornecedor que ainda não tem regra. Não mexe em serviço que você já configurou ou desativou."
              confirmar="Ativar catálogo"
            />
          </div>
        }
      />

      {prejuizo.length > 0 && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {prejuizo.length === 1
                ? "1 serviço com margem negativa ou zero no servidor " + servidor
                : `${prejuizo.length} serviços com margem negativa ou zero no servidor ${servidor}`}
            </Alert.Title>
            <Alert.Description>
              O custo do fornecedor ficou acima do preço fixo/piso: {prejuizo.map((l) => nomeServico(l.produto)).slice(0, 6).join(", ")}
              {prejuizo.length > 6 ? "…" : ""}.
            </Alert.Description>
          </Alert.Content>
          <NextLink
            href={montarHref("/admin/precos", { servidor: String(servidor) }, { filtro: "negativa" })}
            className="button button--secondary button--sm"
          >
            Ver só esses
          </NextLink>
        </Alert>
      )}

      <AbasFiltro
        ativo={String(servidor)}
        itens={SERVIDORES.map((s) => ({
          chave: String(s),
          rotulo: `Servidor ${s}`,
          href: montarHref("/admin/precos", { filtro: parametros.filtro, q: p.q, ordem: p.ordem }, { servidor: s }),
        }))}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi titulo="No catálogo do fornecedor" valor={formatarQuantidade(todas.length)} detalhe={`servidor ${servidor}`} />
        <Kpi titulo="À venda" valor={formatarQuantidade(aVenda)} />
        <Kpi titulo="Margem ≤ 0" valor={prejuizo.length} tom={prejuizo.length ? "perigo" : "ok"} />
        <Kpi titulo="Regras desativadas" valor={regrasDesativadas} detalhe="em todos os servidores" />
      </div>

      <FormFiltros acao="/admin/precos" limparHref={`/admin/precos?servidor=${servidor}`}>
        <input type="hidden" name="servidor" value={servidor} />
        <CampoTexto nome="q" rotulo="Buscar serviço" valor={p.q} placeholder="whatsapp, instagram…" tipo="search" largo />
        <CampoSelect
          nome="filtro"
          rotulo="Mostrar"
          valor={filtro === "todos" ? "" : filtro}
          opcoes={Object.entries(FILTROS).map(([valor, rotulo]) => ({ valor: valor === "todos" ? "" : valor, rotulo }))}
        />
        <CampoSelect
          nome="ordem"
          rotulo="Ordenar"
          valor={ordem === "margem" ? "" : ordem}
          opcoes={Object.entries(ORDENS).map(([valor, rotulo]) => ({ valor: valor === "margem" ? "" : valor, rotulo }))}
        />
      </FormFiltros>

      {erro ? (
        <AvisoErro titulo="Não deu para carregar o catálogo do fornecedor" mensagem={erro} />
      ) : visiveis.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin icone="lucide:package-search" texto="Nenhum serviço com esse filtro." />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          <Tabela rotulo="Preços por serviço">
            <thead>
              <tr>
                <th scope="col">Serviço</th>
                <th scope="col">Custo</th>
                <th scope="col">Venda</th>
                <th scope="col">Margem</th>
                <th scope="col">Regra</th>
                <th scope="col">Estoque</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((linha) => {
                const regraDoServidor = linha.regra && linha.regra.servidor === servidor ? linha.regra : null;
                const negativa = linha.preco !== null && linha.preco.margemCentavos <= 0;
                return (
                  <tr key={linha.produto} className={negativa ? "bg-danger/5" : undefined}>
                    <td>
                      <span className="block">{nomeServico(linha.produto)}</span>
                      <span className="mono text-xs text-muted">{linha.produto}</span>
                    </td>
                    <td className="mono whitespace-nowrap">{formatarCentavos(linha.custoCentavos)}</td>
                    <td className="mono whitespace-nowrap">
                      {linha.preco ? formatarCentavos(linha.preco.vendaCentavos) : <span className="text-muted text-xs">não vendido</span>}
                    </td>
                    <td className="whitespace-nowrap">
                      {linha.preco ? (
                        <span className={`mono ${negativa ? "text-danger" : "text-success"}`}>
                          {negativa && <Icon icon="lucide:circle-exclamation-point" className="size-3.5 inline mr-1" aria-label="Margem negativa" />}
                          {formatarCentavos(linha.preco.margemCentavos)}
                          {linha.margemPct !== null && (
                            <span className="block text-xs text-muted">{formatarPct(linha.margemPct, 0)} da venda</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted text-xs">—</span>
                      )}
                    </td>
                    <td>
                      {!linha.regra ? (
                        <span className="text-muted text-xs">sem regra</span>
                      ) : (
                        <div className="flex flex-col gap-1 items-start">
                          <Chip size="sm" variant="soft" color={linha.regra.ativo ? "success" : "default"}>
                            {linha.regra.ativo ? "à venda" : "desativado"}
                          </Chip>
                          <span className="text-muted text-xs whitespace-nowrap">
                            {linha.preco?.origem === "preco_fixo"
                              ? "preço fixo"
                              : linha.preco?.origem === "markup_proprio"
                                ? `markup ${linha.preco.markupAplicadoPct}%`
                                : `padrão ${markupPadraoPct}%`}
                            {linha.regra.servidor === null ? " · geral" : ` · srv ${linha.regra.servidor}`}
                            {linha.regra.minimoCentavos ? ` · piso ${formatarCentavos(linha.regra.minimoCentavos)}` : ""}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="text-xs text-muted whitespace-nowrap">
                      {linha.estoque === 0 ? "esgotado" : formatarQuantidade(linha.estoque)}
                    </td>
                    <td>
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
                            <BotaoAcao
                              acao={alternarRegra.bind(null, linha.regra.id)}
                              rotulo={linha.regra.ativo ? "Desativar" : "Ativar"}
                              icone={linha.regra.ativo ? "lucide:eye-off" : "lucide:eye"}
                              somenteIcone
                              variante="ghost"
                              titulo={linha.regra.ativo ? `Tirar ${nomeServico(linha.produto)} da loja?` : `Voltar a vender ${nomeServico(linha.produto)}?`}
                              texto={
                                linha.regra.servidor === null
                                  ? "Vale para todos os servidores que usam a regra geral."
                                  : `Vale só para o servidor ${linha.regra.servidor}.`
                              }
                              confirmar={linha.regra.ativo ? "Desativar" : "Ativar"}
                            />
                            <BotaoAcao
                              acao={apagarRegra.bind(null, linha.regra.id)}
                              rotulo="Apagar regra"
                              icone="lucide:trash-2"
                              somenteIcone
                              variante="ghost"
                              perigoso
                              titulo={`Apagar a regra de ${nomeServico(linha.produto)}?`}
                              texto="O serviço sai do catálogo (a menos que exista uma regra geral). Fica registrado na auditoria."
                              confirmar="Apagar"
                            />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>

          <Paginacao
            pagina={paginaAtual}
            totalPaginas={totalPaginas}
            total={linhas.length}
            rotuloItens="serviços"
            href={(pg) => montarHref("/admin/precos", parametros, { pagina: pg === 1 ? null : pg })}
          />
        </Card>
      )}
    </div>
  );
}
