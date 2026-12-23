import NextLink from "next/link";
import { Alert, Card } from "@heroui/react";
import { Cabecalho } from "@/components/ui";
import { AbasFiltro, Kpi, Pct, Secao, Tabela, VazioAdmin, lerParams } from "@/components/admin/ui";
import { Grafico } from "@/components/admin/grafico";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos, formatarDataHora, formatarDuracao, formatarPct } from "@/lib/formato";
import { diasAtras } from "@/lib/datas";
import { nomeServico } from "@/lib/dominio";
import {
  cobertura,
  desempenhoPor,
  passivoClientes,
  pedidosAtivos,
  pedidosPresos,
  resumoSms,
  rotuloMotivoEstorno,
  saldoFornecedor,
  volumePorHora,
  type Desempenho,
} from "@/lib/metricas";

export const metadata = { title: "Fornecedor — Admin" };

const JANELAS = [
  { chave: "1", rotulo: "Hoje e ontem", dias: 1 },
  { chave: "7", rotulo: "7 dias", dias: 6 },
  { chave: "30", rotulo: "30 dias", dias: 29 },
  { chave: "90", rotulo: "90 dias", dias: 89 },
];

export default async function FornecedorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const janela = JANELAS.find((j) => j.chave === p.dias) ?? JANELAS[1]!;
  const desde = diasAtras(janela.dias);

  const [fornecedor, passivo, porServidor, porServico, horas, sms, ativos, presos, erros] = await Promise.all([
    saldoFornecedor(),
    passivoClientes(),
    desempenhoPor("servidor", desde),
    desempenhoPor("produto", desde, { limite: 40, ordenarPor: "total" }),
    volumePorHora(24),
    resumoSms(desde),
    pedidosAtivos(),
    pedidosPresos(),
    prisma.pedido.findMany({
      where: {
        tipo: "NUMERO_VIRTUAL",
        OR: [{ erroCodigo: { not: null } }, { status: "FALHOU" }, { motivoEstorno: { in: ["fornecedor_falhou", "nao_encontrado", "preso_criando"] } }],
      },
      orderBy: { criadoEm: "desc" },
      take: 25,
      select: {
        id: true,
        produto: true,
        servidor: true,
        status: true,
        erroCodigo: true,
        motivoEstorno: true,
        criadoEm: true,
        vendaCentavos: true,
      },
    }),
  ]);

  const cob = fornecedor.ok ? cobertura(fornecedor.centavos, passivo) : null;
  const totalHoras = horas.reduce((s, h) => s + h.total, 0);

  return (
    <div className="space-y-8">
      <Cabecalho
        titulo="Fornecedor"
        descricao="Saldo, cobertura do crédito dos clientes e qualidade da entrega de SMS."
      />

      {!fornecedor.ok && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Não foi possível consultar o fornecedor</Alert.Title>
            <Alert.Description>{fornecedor.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi
          icone="lucide:server"
          titulo="Saldo no fornecedor"
          valor={fornecedor.ok ? formatarCentavos(fornecedor.centavos) : "indisponível"}
          detalhe={
            !fornecedor.ok
              ? undefined
              : fornecedor.cache
                ? `Valor em cache${fornecedor.em ? ` de ${formatarDataHora(fornecedor.em)}` : ""} (ao vivo falhou)`
                : fornecedor.congeladoCentavos
                  ? `${formatarCentavos(fornecedor.congeladoCentavos)} reservado em pedidos ativos`
                  : "consulta ao vivo"
          }
          tom={!fornecedor.ok || (fornecedor.ok && fornecedor.cache) ? "aviso" : undefined}
        />
        <Kpi icone="lucide:piggy-bank" titulo="Crédito dos clientes" valor={formatarCentavos(passivo)} detalhe="passivo (papel cliente)" />
        <Kpi
          icone="lucide:shield-check"
          titulo="Cobertura"
          valor={cob === null ? "—" : formatarPct(cob, 0)}
          detalhe="saldo no fornecedor ÷ crédito dos clientes"
          tom={cob !== null && cob < 100 ? "perigo" : cob !== null ? "ok" : undefined}
        />
        <Kpi
          icone="lucide:signal"
          titulo="Ativos agora"
          valor={ativos}
          detalhe={presos > 0 ? `${presos} preso(s) em criação` : "nenhum preso em criação"}
          tom={presos > 0 ? "aviso" : undefined}
        />
      </div>

      <AbasFiltro
        ativo={janela.chave}
        itens={JANELAS.map((j) => ({ chave: j.chave, rotulo: j.rotulo, href: `/admin/fornecedor?dias=${j.chave}` }))}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi titulo="Sucesso de SMS" valor={<Pct valor={sms.taxaSucesso} />} detalhe={`${sms.sucesso} de ${sms.encerrados} encerrados`} />
        <Kpi
          titulo="Erro na compra"
          valor={<Pct valor={sms.taxaFalha} />}
          detalhe={`${sms.falhas} compras falharam no fornecedor`}
          tom={sms.taxaFalha !== null && sms.taxaFalha > 10 ? "aviso" : undefined}
        />
        <Kpi titulo="Tempo até o SMS (mediana)" valor={sms.tempoMedianaMs === null ? "—" : formatarDuracao(sms.tempoMedianaMs)} />
        <Kpi titulo="Tempo até o SMS (média)" valor={sms.tempoMedioMs === null ? "—" : formatarDuracao(sms.tempoMedioMs)} />
      </div>

      <Secao titulo="Por servidor" descricao="Sucesso + SMS não chegou + erro na compra = 100% dos encerrados.">
        <Card className="p-4">
          <TabelaDesempenho linhas={porServidor} rotulo={(c) => `Servidor ${c}`} vazio="Sem pedidos no período." />
        </Card>
      </Secao>

      <Secao titulo="Volume por hora — últimas 24h" descricao={`${totalHoras} pedidos (horário de Brasília).`}>
        <Card className="p-4">
          <Grafico
            titulo="Pedidos por hora nas últimas 24 horas"
            resumo={`${totalHoras} pedidos, ${horas.reduce((s, h) => s + h.sucesso, 0)} com SMS e ${horas.reduce((s, h) => s + h.falhas, 0)} com erro na compra.`}
            pontos={horas.map((h) => ({
              rotulo: `${h.hora.slice(8, 10)}/${h.hora.slice(5, 7)} ${h.hora.slice(11, 13)}h`,
              rotuloCurto: `${h.hora.slice(11, 13)}h`,
              valores: {
                sucesso: h.sucesso,
                outros: Math.max(0, h.total - h.sucesso - h.falhas),
                falhas: h.falhas,
              },
            }))}
            series={[
              { chave: "sucesso", rotulo: "Com SMS", tipo: "barra", classe: "fill-success/80", amostra: "bg-success/80" },
              { chave: "outros", rotulo: "Sem SMS / em andamento", tipo: "barra", classe: "fill-muted/50", amostra: "bg-muted/50" },
              { chave: "falhas", rotulo: "Erro na compra", tipo: "barra", classe: "fill-danger/80", amostra: "bg-danger/80" },
            ]}
            formatar={(v) => v.toLocaleString("pt-BR")}
            cadaRotulo={3}
          />
        </Card>
      </Secao>

      <Secao titulo="Por serviço" descricao="Os 40 serviços com mais pedidos no período.">
        <Card className="p-4">
          <TabelaDesempenho
            linhas={porServico}
            rotulo={(c) => (
              <NextLink href={`/admin/pedidos?produto=${encodeURIComponent(c)}`} className="hover:underline">
                {nomeServico(c)}
              </NextLink>
            )}
            vazio="Sem pedidos no período."
          />
        </Card>
      </Secao>

      <Secao titulo="Últimos erros" descricao="Falhas de compra, pedidos não encontrados e presos na criação.">
        <Card className="p-4">
          {erros.length === 0 ? (
            <VazioAdmin icone="lucide:circle-check" texto="Nenhum erro registrado." />
          ) : (
            <Tabela rotulo="Últimos erros do fornecedor">
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Serviço</th>
                  <th scope="col">Código</th>
                  <th scope="col">Estorno</th>
                  <th scope="col">Pedido</th>
                </tr>
              </thead>
              <tbody>
                {erros.map((e) => (
                  <tr key={e.id}>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(e.criadoEm)}</td>
                    <td>
                      {nomeServico(e.produto)}
                      {e.servidor !== null && <span className="block text-muted text-xs">Servidor {e.servidor}</span>}
                    </td>
                    <td className="mono text-xs">{e.erroCodigo ?? "—"}</td>
                    <td className="text-xs">{e.motivoEstorno ? rotuloMotivoEstorno(e.motivoEstorno) : "—"}</td>
                    <td>
                      <NextLink href={`/admin/pedidos/${e.id}`} className="mono text-xs hover:underline">
                        #{e.id.slice(-8)}
                      </NextLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </Card>
      </Secao>
    </div>
  );
}

function TabelaDesempenho({
  linhas,
  rotulo,
  vazio,
}: {
  linhas: Desempenho[];
  rotulo: (chave: string) => React.ReactNode;
  vazio: string;
}) {
  if (linhas.length === 0) return <VazioAdmin texto={vazio} />;
  return (
    <Tabela rotulo="Desempenho">
      <thead>
        <tr>
          <th scope="col">Nome</th>
          <th scope="col">Pedidos</th>
          <th scope="col">Sucesso</th>
          <th scope="col">Sem SMS</th>
          <th scope="col">Erro compra</th>
          <th scope="col">Estornos</th>
          <th scope="col">Tempo p50</th>
          <th scope="col">Tempo médio</th>
          <th scope="col">Venda</th>
          <th scope="col">Margem</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.chave}>
            <td className="whitespace-nowrap">{rotulo(l.chave)}</td>
            <td className="mono">
              {l.total}
              {l.ativos > 0 && <span className="block text-muted text-xs">{l.ativos} ativos</span>}
            </td>
            <td className={`mono ${l.taxaSucesso !== null && l.taxaSucesso < 50 ? "text-danger" : ""}`}>
              <Pct valor={l.taxaSucesso} casas={0} />
            </td>
            <td className="mono">
              <Pct valor={l.encerrados ? (l.semSms / l.encerrados) * 100 : null} casas={0} />
            </td>
            <td className="mono">
              <Pct valor={l.taxaFalha} casas={0} />
            </td>
            <td className="mono">{l.estornados}</td>
            <td className="mono whitespace-nowrap">{l.tempoMedianaMs === null ? "—" : formatarDuracao(l.tempoMedianaMs)}</td>
            <td className="mono whitespace-nowrap">{l.tempoMedioMs === null ? "—" : formatarDuracao(l.tempoMedioMs)}</td>
            <td className="mono whitespace-nowrap">{formatarCentavos(l.vendaCentavos)}</td>
            <td className={`mono whitespace-nowrap ${l.margemCentavos < 0 ? "text-danger" : ""}`}>
              {formatarCentavos(l.margemCentavos)}
            </td>
          </tr>
        ))}
      </tbody>
    </Tabela>
  );
}
