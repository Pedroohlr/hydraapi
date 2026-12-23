import NextLink from "next/link";
import { Alert, Card } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import {
  BarraProporcao,
  Kpi,
  Pct,
  Secao,
  Tabela,
  VazioAdmin,
} from "@/components/admin/ui";
import { Grafico } from "@/components/admin/grafico";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { verificarEnv } from "@/lib/env";
import { formatarCentavos, formatarDataHora, formatarDuracao, formatarPct } from "@/lib/formato";
import { diasAtras, inicioDoDia, inicioDoMes, inicioDoMesAnterior } from "@/lib/datas";
import { nomeServico } from "@/lib/dominio";
import {
  cobertura,
  conferirLedger,
  desempenhoPor,
  estornosPorMotivo,
  funil,
  listaDeEspera,
  novosClientes,
  origemCadastros,
  passivoClientes,
  pedidosAtivos,
  pedidosPresos,
  periodoAnterior,
  recargasPorMetodo,
  resumoRecargas,
  resumoSms,
  resumoVendas,
  saldoFornecedor,
  serieDiaria,
  statusCron,
} from "@/lib/metricas";

export const metadata = { title: "Visão geral — Admin" };

const PRODUTOS_ESPERA: Record<string, string> = {
  proxies: "Proxies",
  contas: "Contas",
  email: "E-mail temporário",
  numeros: "Números",
};

export default async function VisaoGeralAdmin() {
  await exigirAdmin();

  const agora = new Date();
  const hoje = { de: inicioDoDia(agora), ate: agora };
  const ontem = periodoAnterior(hoje, diasAtras(1, agora));
  const mes = { de: inicioDoMes(agora), ate: agora };
  const mesAnterior = periodoAnterior(mes, inicioDoMesAnterior(agora));
  const mesAnteriorCheio = { de: inicioDoMesAnterior(agora), ate: inicioDoMes(agora) };
  const janela30 = diasAtras(29, agora);

  const [
    vendasHoje,
    vendasOntem,
    vendasMes,
    vendasMesAnt,
    vendasMesAntCheio,
    recargasMes,
    recargasMesAnt,
    metodos,
    clientesMes,
    clientesMesAnt,
    serie,
    sms30,
    topServicos,
    porServidor,
    estornos,
    etapas,
    origens,
    passivo,
    ledger,
    presos,
    ativos,
    cron,
    espera,
    regrasAtivas,
    fornecedor,
  ] = await Promise.all([
    resumoVendas(hoje),
    resumoVendas(ontem),
    resumoVendas(mes),
    resumoVendas(mesAnterior),
    resumoVendas(mesAnteriorCheio),
    resumoRecargas(mes),
    resumoRecargas(mesAnterior),
    recargasPorMetodo(mes),
    novosClientes(mes),
    novosClientes(mesAnterior),
    serieDiaria(30, agora),
    resumoSms(janela30),
    desempenhoPor("produto", janela30, { limite: 8 }),
    desempenhoPor("servidor", janela30),
    estornosPorMotivo(janela30),
    funil(janela30),
    origemCadastros(janela30, 8),
    passivoClientes(),
    conferirLedger(),
    pedidosPresos(),
    pedidosAtivos(),
    statusCron(),
    listaDeEspera(),
    prisma.precoServico.count({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
    saldoFornecedor(),
  ]);

  const problemasEnv = verificarEnv();
  const cob = fornecedor.ok ? cobertura(fornecedor.centavos, passivo) : null;
  const coberturaBaixa = cob !== null && cob < 100;
  const maxEstorno = Math.max(1, ...estornos.itens.map((i) => i.quantidade));
  const maxMetodo = Math.max(1, ...metodos.map((m) => m.brutoCentavos));
  const totalEspera = Object.values(espera).reduce((s, v) => s + v, 0);

  return (
    <div className="space-y-8">
      <Cabecalho
        titulo="Visão geral"
        descricao={`Números de venda de SMS. Atualizado às ${formatarDataHora(agora)} (horário de Brasília).`}
      />

      {/* ------------------------------------------------------ alertas */}
      <div className="space-y-3 empty:hidden">
        {!ledger.confere && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Ledger divergente</Alert.Title>
              <Alert.Description>
                A soma dos saldos difere da soma dos lançamentos em{" "}
                {formatarCentavos(ledger.diferencaCentavos)} ({ledger.contasDivergentes} conta(s)
                {ledger.divergentes[0] ? `, ex.: ${ledger.divergentes[0].email}` : ""}).
                Isso é bug na carteira — investigue antes de qualquer ajuste.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        {coberturaBaixa && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Saldo no fornecedor abaixo do crédito dos clientes</Alert.Title>
              <Alert.Description>
                Clientes têm {formatarCentavos(passivo)} em crédito e o fornecedor tem{" "}
                {fornecedor.ok ? formatarCentavos(fornecedor.centavos) : "—"} (cobertura{" "}
                <Pct valor={cob} casas={0} />). Recarregue o fornecedor para não travar compras.
              </Alert.Description>
            </Alert.Content>
            <NextLink href="/admin/fornecedor" className="button button--secondary button--sm">
              Fornecedor
            </NextLink>
          </Alert>
        )}
        {cron.atrasado && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Cron de sincronização parado</Alert.Title>
              <Alert.Description>
                {cron.ultimaExecucao
                  ? `Última execução há ${formatarDuracao(cron.idadeMs ?? 0)}.`
                  : "Nenhuma execução registrada."}{" "}
                Sem ele, pedidos expirados não são devolvidos e pedidos presos não se resolvem.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        {regrasAtivas === 0 && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Nenhum serviço à venda</Alert.Title>
              <Alert.Description>
                O catálogo do cliente está vazio até você definir o preço de pelo menos um serviço.
              </Alert.Description>
            </Alert.Content>
            <NextLink href="/admin/precos" className="button button--primary button--sm">
              Definir preços
            </NextLink>
          </Alert>
        )}
        {problemasEnv.length > 0 && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Configuração de ambiente incompleta</Alert.Title>
              <Alert.Description>
                {problemasEnv.map((p) => `${p.variavel}: ${p.problema}`).join(" · ")}
              </Alert.Description>
            </Alert.Content>
            <NextLink href="/admin/config" className="button button--secondary button--sm">
              Ver integrações
            </NextLink>
          </Alert>
        )}
      </div>

      {/* --------------------------------------------------------- KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi
          icone="lucide:receipt"
          titulo="Vendas hoje"
          valor={formatarCentavos(vendasHoje.vendaCentavos)}
          variacao={{ atual: vendasHoje.vendaCentavos, anterior: vendasOntem.vendaCentavos, rotulo: "vs ontem até agora" }}
          detalhe={`${vendasHoje.quantidade} números · margem ${formatarCentavos(vendasHoje.margemCentavos)}`}
        />
        <Kpi
          icone="lucide:trending-up"
          titulo="Vendas no mês"
          valor={formatarCentavos(vendasMes.vendaCentavos)}
          variacao={{ atual: vendasMes.vendaCentavos, anterior: vendasMesAnt.vendaCentavos, rotulo: "vs mês anterior" }}
          detalhe={`${vendasMes.quantidade} números · mês anterior fechou em ${formatarCentavos(vendasMesAntCheio.vendaCentavos)}`}
        />
        <Kpi
          icone="lucide:percent"
          titulo="Margem bruta no mês"
          valor={formatarCentavos(vendasMes.margemCentavos)}
          variacao={{ atual: vendasMes.margemCentavos, anterior: vendasMesAnt.margemCentavos, rotulo: "vs mês anterior" }}
          detalhe={
            vendasMes.margemPct === null
              ? "sem vendas"
              : `${formatarPct(vendasMes.margemPct)} da venda · ticket ${formatarCentavos(vendasMes.ticketMedioCentavos ?? 0)}`
          }
          tom={vendasMes.margemCentavos < 0 ? "perigo" : undefined}
        />
        <Kpi
          icone="lucide:arrow-down-to-line"
          titulo="Recargas no mês (líquido)"
          valor={formatarCentavos(recargasMes.liquidoCentavos)}
          variacao={{ atual: recargasMes.liquidoCentavos, anterior: recargasMesAnt.liquidoCentavos, rotulo: "vs mês anterior" }}
          detalhe={`${recargasMes.quantidade} recargas · ticket médio ${formatarCentavos(recargasMes.ticketMedioCentavos ?? 0)}`}
        />
        <Kpi
          icone="lucide:users"
          titulo="Novos clientes no mês"
          valor={clientesMes.toLocaleString("pt-BR")}
          variacao={{ atual: clientesMes, anterior: clientesMesAnt, rotulo: "vs mês anterior" }}
        />
        <Kpi
          icone="lucide:mail-check"
          titulo="Sucesso de SMS (30 dias)"
          valor={<Pct valor={sms30.taxaSucesso} />}
          detalhe={`${sms30.sucesso} de ${sms30.encerrados} pedidos encerrados`}
          tom={sms30.taxaSucesso !== null && sms30.taxaSucesso < 60 ? "aviso" : undefined}
        />
        <Kpi
          icone="lucide:timer"
          titulo="Tempo até o SMS (30 dias)"
          valor={sms30.tempoMedianaMs === null ? "—" : formatarDuracao(sms30.tempoMedianaMs)}
          detalhe={
            sms30.tempoMedioMs === null ? "mediana · sem dados" : `mediana · média ${formatarDuracao(sms30.tempoMedioMs)}`
          }
        />
        <Kpi
          icone="lucide:undo-2"
          titulo="Estornos (30 dias)"
          valor={<Pct valor={estornos.taxa} />}
          detalhe={`${estornos.total} pedidos · ${formatarCentavos(estornos.centavos)} devolvidos`}
        />
      </div>

      {/* ------------------------------------------------------- gráfico */}
      <Secao titulo="Vendas e margem — últimos 30 dias" descricao="Vendas válidas por dia (horário de Brasília).">
        <Card className="p-4">
          <Grafico
            titulo="Vendas e margem por dia nos últimos 30 dias"
            resumo={`Total de ${formatarCentavos(serie.reduce((s, p) => s + p.vendaCentavos, 0))} em vendas e ${formatarCentavos(serie.reduce((s, p) => s + p.margemCentavos, 0))} de margem no período.`}
            pontos={serie.map((p) => ({
              rotulo: `${p.dia.slice(8, 10)}/${p.dia.slice(5, 7)} · ${p.quantidade} números`,
              rotuloCurto: `${p.dia.slice(8, 10)}/${p.dia.slice(5, 7)}`,
              valores: { venda: p.vendaCentavos, margem: p.margemCentavos },
            }))}
            series={[
              { chave: "venda", rotulo: "Vendas", tipo: "barra", classe: "fill-accent/70", amostra: "bg-accent/70" },
              { chave: "margem", rotulo: "Margem", tipo: "linha", classe: "stroke-foreground", amostra: "bg-foreground" },
            ]}
            formatar={formatarCentavos}
            formatarEixo={(v) => (v >= 100_000 ? `${Math.round(v / 100_000)}k` : `${Math.round(v / 100)}`)}
          />
        </Card>
      </Secao>

      {/* --------------------------------------------------------- saúde */}
      <Secao
        titulo="Saúde da operação"
        acao={
          <NextLink href="/admin/fornecedor" className="text-sm text-muted hover:text-foreground">
            Detalhes do fornecedor
          </NextLink>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Kpi
            icone="lucide:server"
            titulo="Saldo no fornecedor"
            valor={fornecedor.ok ? formatarCentavos(fornecedor.centavos) : "indisponível"}
            detalhe={
              !fornecedor.ok
                ? fornecedor.erro
                : fornecedor.cache
                  ? `Consulta ao vivo falhou; valor do cron${fornecedor.em ? ` de ${formatarDataHora(fornecedor.em)}` : ""}`
                  : "consulta ao vivo"
            }
            tom={!fornecedor.ok || fornecedor.cache ? "aviso" : undefined}
          />
          <Kpi
            icone="lucide:piggy-bank"
            titulo="Crédito dos clientes (passivo)"
            valor={formatarCentavos(passivo)}
            detalhe={
              cob === null ? "Cobertura: sem passivo" : `Cobertura pelo fornecedor: ${formatarPct(cob, 0)}`
            }
            tom={coberturaBaixa ? "perigo" : undefined}
          />
          <Kpi
            icone="lucide:signal"
            titulo="Ativos agora"
            valor={ativos}
            detalhe={presos > 0 ? `${presos} preso(s) em criação há +5 min` : "nenhum preso em criação"}
            tom={presos > 0 ? "aviso" : undefined}
          />
          <Kpi
            icone="lucide:shield-check"
            titulo="Ledger global"
            valor={ledger.confere ? "confere" : formatarCentavos(ledger.diferencaCentavos)}
            detalhe={ledger.confere ? "saldos = lançamentos" : `${ledger.contasDivergentes} conta(s) divergente(s)`}
            tom={ledger.confere ? "ok" : "perigo"}
          />
          <Kpi
            icone="lucide:timer"
            titulo="Último cron"
            valor={cron.idadeMs === null ? "nunca" : `há ${formatarDuracao(cron.idadeMs)}`}
            detalhe={cron.ultimaExecucao ? formatarDataHora(cron.ultimaExecucao) : "sem registro"}
            tom={cron.atrasado ? "perigo" : "ok"}
          />
          <Kpi
            icone="lucide:network"
            titulo="Integrações"
            valor={problemasEnv.length === 0 ? "ok" : `${problemasEnv.length} pendência(s)`}
            detalhe={problemasEnv[0] ? `${problemasEnv[0].variavel}: ${problemasEnv[0].problema}` : "variáveis de ambiente válidas"}
            tom={problemasEnv.length ? "aviso" : "ok"}
          />
          <Kpi
            icone="lucide:users"
            titulo="Lista de espera"
            valor={totalEspera}
            detalhe={
              Object.entries(espera)
                .map(([p, q]) => `${PRODUTOS_ESPERA[p] ?? p}: ${q}`)
                .join(" · ") || "ninguém inscrito ainda"
            }
          />
          <Kpi
            icone="lucide:tags"
            titulo="Regras de preço ativas"
            valor={regrasAtivas}
            detalhe="serviços com preço definido"
          />
        </div>
      </Secao>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* ---------------------------------------------------- top serviços */}
        <Secao titulo="Top serviços (30 dias)" descricao="Por venda válida. Sucesso = SMS recebido / encerrados.">
          <Card className="p-4">
            {topServicos.length === 0 ? (
              <VazioAdmin texto="Sem vendas nos últimos 30 dias." />
            ) : (
              <Tabela rotulo="Top serviços">
                <thead>
                  <tr>
                    <th scope="col">Serviço</th>
                    <th scope="col">Vendas</th>
                    <th scope="col">Margem</th>
                    <th scope="col">Sucesso</th>
                  </tr>
                </thead>
                <tbody>
                  {topServicos.map((s) => (
                    <tr key={s.chave}>
                      <td>
                        <NextLink
                          href={`/admin/pedidos?produto=${encodeURIComponent(s.chave)}`}
                          className="hover:underline"
                        >
                          {nomeServico(s.chave)}
                        </NextLink>
                        <span className="block text-muted text-xs">{s.vendas} vendas</span>
                      </td>
                      <td className="mono whitespace-nowrap">{formatarCentavos(s.vendaCentavos)}</td>
                      <td className={`mono whitespace-nowrap ${s.margemCentavos < 0 ? "text-danger" : ""}`}>
                        {formatarCentavos(s.margemCentavos)}
                      </td>
                      <td className="mono whitespace-nowrap">
                        <Pct valor={s.taxaSucesso} casas={0} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            )}
          </Card>
        </Secao>

        {/* -------------------------------------------------- por servidor */}
        <Secao titulo="Por servidor (30 dias)">
          <Card className="p-4">
            {porServidor.length === 0 ? (
              <VazioAdmin texto="Sem pedidos nos últimos 30 dias." />
            ) : (
              <Tabela rotulo="Desempenho por servidor">
                <thead>
                  <tr>
                    <th scope="col">Servidor</th>
                    <th scope="col">Pedidos</th>
                    <th scope="col">Sucesso</th>
                    <th scope="col">Erro compra</th>
                    <th scope="col">Tempo (p50)</th>
                  </tr>
                </thead>
                <tbody>
                  {porServidor.map((s) => (
                    <tr key={s.chave}>
                      <td>Servidor {s.chave}</td>
                      <td className="mono">{s.total}</td>
                      <td className="mono">
                        <Pct valor={s.taxaSucesso} casas={0} />
                      </td>
                      <td className="mono">
                        <Pct valor={s.taxaFalha} casas={0} />
                      </td>
                      <td className="mono whitespace-nowrap">
                        {s.tempoMedianaMs === null ? "—" : formatarDuracao(s.tempoMedianaMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            )}
          </Card>
        </Secao>

        {/* ------------------------------------------------------- recargas */}
        <Secao titulo="Recargas no mês por método" descricao="Bruto pago; líquido abate reembolso e taxa da Stripe.">
          <Card className="p-4 space-y-4">
            {metodos.length === 0 ? (
              <VazioAdmin icone="lucide:credit-card" texto="Nenhuma recarga paga neste mês." />
            ) : (
              <>
                <ul className="space-y-3">
                  {metodos.map((m) => (
                    <li key={m.metodo ?? "nd"} className="space-y-1">
                      <div className="flex justify-between gap-2 text-sm">
                        <span>
                          {m.rotulo} <span className="text-muted text-xs">· {m.quantidade} recargas</span>
                        </span>
                        <span className="mono">{formatarCentavos(m.brutoCentavos)}</span>
                      </div>
                      <BarraProporcao valor={m.brutoCentavos} maximo={maxMetodo} />
                      <p className="text-muted text-xs">
                        Líquido {formatarCentavos(m.liquidoCentavos)} · ticket médio{" "}
                        {formatarCentavos(m.ticketMedioCentavos ?? 0)}
                      </p>
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-3 gap-2 text-xs border-t border-separator pt-3">
                  <div>
                    <p className="text-muted">Bruto</p>
                    <p className="mono">{formatarCentavos(recargasMes.brutoCentavos)}</p>
                  </div>
                  <div>
                    <p className="text-muted">Reembolsos</p>
                    <p className="mono">{formatarCentavos(recargasMes.reembolsadoCentavos)}</p>
                  </div>
                  <div>
                    <p className="text-muted">Taxas Stripe</p>
                    <p className="mono">{formatarCentavos(recargasMes.taxaCentavos)}</p>
                  </div>
                </div>
              </>
            )}
            <NextLink href="/admin/pagamentos" className="text-sm text-muted hover:text-foreground inline-block">
              Ver pagamentos
            </NextLink>
          </Card>
        </Secao>

        {/* ---------------------------------------------------------- funil */}
        <Secao titulo="Funil de cadastros (30 dias)" descricao="Dos clientes cadastrados no período, quantos chegaram a cada etapa.">
          <Card className="p-4">
            <ol className="space-y-3">
              {etapas.map((e, i) => (
                <li key={e.etapa} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span>
                      <span className="text-muted mono mr-2">{i + 1}.</span>
                      {e.etapa}
                    </span>
                    <span className="mono">
                      {e.quantidade} <span className="text-muted">(<Pct valor={e.taxa} casas={0} />)</span>
                    </span>
                  </div>
                  <BarraProporcao valor={e.quantidade} maximo={etapas[0]!.quantidade} tom="success" />
                </li>
              ))}
            </ol>
          </Card>
        </Secao>

        {/* -------------------------------------------------------- estornos */}
        <Secao titulo="Estornos por motivo (30 dias)" descricao={`Sobre ${estornos.base} pedidos criados no período.`}>
          <Card className="p-4">
            {estornos.itens.length === 0 ? (
              <VazioAdmin icone="lucide:undo-2" texto="Nenhum estorno no período." />
            ) : (
              <ul className="space-y-3">
                {estornos.itens.map((e) => (
                  <li key={e.motivo ?? "nd"} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <NextLink
                        href={`/admin/pedidos?devolvido=sim${e.motivo ? `&motivo=${e.motivo}` : ""}`}
                        className="hover:underline"
                      >
                        {e.rotulo}
                      </NextLink>
                      <span className="mono">
                        {e.quantidade} <span className="text-muted">(<Pct valor={e.taxa} />)</span>
                      </span>
                    </div>
                    <BarraProporcao valor={e.quantidade} maximo={maxEstorno} tom="warning" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Secao>

        {/* ---------------------------------------------------------- origem */}
        <Secao titulo="Origem dos cadastros (30 dias)" descricao="utm_source / utm_medium do primeiro acesso.">
          <Card className="p-4">
            {origens.length === 0 ? (
              <VazioAdmin icone="lucide:globe" texto="Nenhum cadastro no período." />
            ) : (
              <Tabela rotulo="Origem dos cadastros">
                <thead>
                  <tr>
                    <th scope="col">Origem</th>
                    <th scope="col">Cadastros</th>
                    <th scope="col">Pagantes</th>
                    <th scope="col">Conversão</th>
                  </tr>
                </thead>
                <tbody>
                  {origens.map((o) => (
                    <tr key={`${o.origem}|${o.meio}`}>
                      <td>
                        {o.origem}
                        {o.meio && <span className="block text-muted text-xs">{o.meio}</span>}
                      </td>
                      <td className="mono">{o.cadastros}</td>
                      <td className="mono">{o.pagantes}</td>
                      <td className="mono">
                        <Pct valor={o.conversao} casas={0} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            )}
          </Card>
        </Secao>
      </div>

      <p className="text-muted text-xs flex items-start gap-1.5">
        <Icon icon="lucide:circle-question-mark" className="size-3.5 mt-0.5 shrink-0" aria-hidden />
        <span>
          Venda válida = número entregue e não devolvido (exclui pedidos em criação, com falha e estornados).
          Comparações usam o mesmo trecho do período anterior. Proxies não entram nestes números.
        </span>
      </p>
    </div>
  );
}
