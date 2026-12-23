import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import type { Prisma, StatusPagamento } from "@prisma/client";
import { Cabecalho } from "@/components/ui";
import {
  CampoSelect,
  CampoTexto,
  ChipStatusPagamento,
  FormFiltros,
  Kpi,
  Paginacao,
  ROTULO_STATUS_PAGAMENTO,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { ROTULO_METODO, STATUS_RECARGA, intervaloDeFiltro, rotuloMetodo } from "@/lib/metricas";

export const metadata = { title: "Pagamentos — Admin" };

const POR_PAGINA = 30;
const STATUS = Object.keys(ROTULO_STATUS_PAGAMENTO) as StatusPagamento[];

function montarWhere(p: Record<string, string | undefined>): Prisma.PagamentoWhereInput {
  const e: Prisma.PagamentoWhereInput[] = [];
  if (p.status && STATUS.includes(p.status as StatusPagamento)) e.push({ status: p.status as StatusPagamento });
  if (p.metodo === "nd") e.push({ metodo: null });
  else if (p.metodo) e.push({ metodo: p.metodo });
  if (p.especial === "disputa") e.push({ disputaEm: { not: null } });
  if (p.especial === "reembolso") e.push({ reembolsadoCentavos: { gt: 0 } });
  if (p.especial === "parcial") e.push({ reembolsadoCentavos: { gt: 0 }, status: "PAGO" });
  const periodo = intervaloDeFiltro(p.de, p.ate);
  if (periodo) e.push({ criadoEm: periodo });
  const q = p.q?.trim();
  if (q) {
    e.push({
      OR: [
        { id: { startsWith: q.replace(/^#/, "") } },
        { stripeSessionId: q },
        { stripePaymentIntentId: q },
        { usuario: { email: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  return e.length ? { AND: e } : {};
}

export default async function PagamentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const pagina = paginaDe(p.pagina);
  const where = montarWhere(p);

  const [total, pagamentos, totais, disputasAbertas] = await Promise.all([
    prisma.pagamento.count({ where }),
    prisma.pagamento.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: { usuario: { select: { id: true, nome: true, email: true } } },
    }),
    // Totais do filtro, contando só dinheiro que entrou (PAGO/REEMBOLSADO).
    prisma.pagamento.aggregate({
      where: { AND: [where, { status: { in: [...STATUS_RECARGA] } }] },
      _sum: { centavos: true, reembolsadoCentavos: true, taxaCentavos: true },
      _count: { _all: true },
    }),
    prisma.pagamento.count({ where: { disputaEm: { not: null } } }),
  ]);

  const bruto = totais._sum.centavos ?? 0;
  const reembolsado = totais._sum.reembolsadoCentavos ?? 0;
  const taxa = totais._sum.taxaCentavos ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Pagamentos" descricao="Recargas via Stripe: status, método, taxa, reembolsos e disputas." />

      <FormFiltros acao="/admin/pagamentos" limparHref="/admin/pagamentos">
        <CampoTexto nome="q" rotulo="Buscar" valor={p.q} placeholder="e-mail, id ou id da Stripe" tipo="search" largo />
        <CampoSelect
          nome="status"
          rotulo="Status"
          valor={p.status}
          opcoes={[{ valor: "", rotulo: "Todos" }, ...STATUS.map((s) => ({ valor: s, rotulo: ROTULO_STATUS_PAGAMENTO[s]!.rotulo }))]}
        />
        <CampoSelect
          nome="metodo"
          rotulo="Método"
          valor={p.metodo}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            ...Object.entries(ROTULO_METODO).map(([valor, rotulo]) => ({ valor, rotulo })),
            { valor: "nd", rotulo: "Não informado" },
          ]}
        />
        <CampoSelect
          nome="especial"
          rotulo="Destaque"
          valor={p.especial}
          opcoes={[
            { valor: "", rotulo: "Nenhum" },
            { valor: "disputa", rotulo: "Com disputa" },
            { valor: "reembolso", rotulo: "Com reembolso" },
            { valor: "parcial", rotulo: "Reembolso parcial" },
          ]}
        />
        <CampoTexto nome="de" rotulo="Criado de" valor={p.de} tipo="date" />
        <CampoTexto nome="ate" rotulo="Até" valor={p.ate} tipo="date" />
      </FormFiltros>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi titulo="Pagos no filtro" valor={totais._count._all} detalhe={`de ${total} pagamentos`} />
        <Kpi titulo="Bruto" valor={formatarCentavos(bruto)} />
        <Kpi
          titulo="Reembolsos + taxas"
          valor={formatarCentavos(reembolsado + taxa)}
          detalhe={`${formatarCentavos(reembolsado)} reembolsado · ${formatarCentavos(taxa)} Stripe`}
        />
        <Kpi titulo="Líquido" valor={formatarCentavos(bruto - reembolsado - taxa)} />
      </div>

      {disputasAbertas > 0 && p.especial !== "disputa" && (
        <NextLink
          href="/admin/pagamentos?especial=disputa"
          className="flex items-center gap-2 rounded-lg border border-danger/50 bg-danger/10 px-4 py-3 text-sm"
        >
          <strong>{disputasAbertas}</strong> pagamento(s) com disputa (chargeback). Ver lista.
        </NextLink>
      )}

      {pagamentos.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin icone="lucide:credit-card" texto="Nenhum pagamento com esse filtro." />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          <ul className="md:hidden divide-y divide-separator">
            {pagamentos.map((pg) => (
              <li key={pg.id} className={`py-3 space-y-1.5 ${pg.disputaEm ? "bg-danger/5 -mx-3 px-3" : ""}`}>
                <div className="flex justify-between gap-2">
                  <NextLink href={`/admin/usuarios/${pg.usuario.id}`} className="text-sm truncate hover:underline">
                    {pg.usuario.email}
                  </NextLink>
                  <span className="mono text-sm shrink-0">{formatarCentavos(pg.centavos)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <ChipStatusPagamento status={pg.status} />
                  {pg.disputaEm && <Chip size="sm" color="danger" variant="soft">disputa</Chip>}
                  <span>{rotuloMetodo(pg.metodo)}</span>
                  <span>· {formatarDataHora(pg.criadoEm)}</span>
                  {pg.reembolsadoCentavos > 0 && <span>· reemb. {formatarCentavos(pg.reembolsadoCentavos)}</span>}
                </div>
              </li>
            ))}
          </ul>

          <Tabela rotulo="Pagamentos" className="hidden md:block">
            <thead>
              <tr>
                <th scope="col">Cliente</th>
                <th scope="col">Valor</th>
                <th scope="col">Método</th>
                <th scope="col">Taxa</th>
                <th scope="col">Reembolsado</th>
                <th scope="col">Criado</th>
                <th scope="col">Pago</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {pagamentos.map((pg) => {
                const parcial = pg.reembolsadoCentavos > 0 && pg.reembolsadoCentavos < pg.centavos;
                return (
                  <tr key={pg.id} className={pg.disputaEm ? "bg-danger/5" : undefined}>
                    <td className="max-w-[240px]">
                      <NextLink href={`/admin/usuarios/${pg.usuario.id}`} className="block truncate hover:underline">
                        {pg.usuario.nome}
                      </NextLink>
                      <span className="block text-muted text-xs truncate">{pg.usuario.email}</span>
                      <span className="block text-muted text-[10px] mono truncate" title={pg.stripeSessionId}>
                        #{pg.id.slice(-8)}
                      </span>
                    </td>
                    <td className="mono whitespace-nowrap">
                      {formatarCentavos(pg.centavos)}
                      {pg.moedaApresentada && pg.moedaApresentada.toLowerCase() !== "brl" && pg.valorApresentado !== null && (
                        <span className="block text-muted text-xs">
                          {(pg.valorApresentado / 100).toFixed(2)} {pg.moedaApresentada.toUpperCase()}
                        </span>
                      )}
                    </td>
                    <td>{rotuloMetodo(pg.metodo)}</td>
                    <td className="mono text-xs whitespace-nowrap">
                      {pg.taxaCentavos === null ? "—" : formatarCentavos(pg.taxaCentavos)}
                    </td>
                    <td className="mono text-xs whitespace-nowrap">
                      {pg.reembolsadoCentavos > 0 ? formatarCentavos(pg.reembolsadoCentavos) : "—"}
                      {parcial && <span className="block text-warning">parcial</span>}
                    </td>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(pg.criadoEm)}</td>
                    <td className="text-xs text-muted whitespace-nowrap">{pg.pagoEm ? formatarDataHora(pg.pagoEm) : "—"}</td>
                    <td>
                      <span className="inline-flex flex-wrap gap-1">
                        <ChipStatusPagamento status={pg.status} />
                        {pg.disputaEm && (
                          <Chip size="sm" color="danger" variant="soft">
                            disputa{pg.disputaStatus ? `: ${pg.disputaStatus}` : ""}
                          </Chip>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>

          <Paginacao
            pagina={pagina}
            totalPaginas={totalPaginas}
            total={total}
            rotuloItens="pagamentos"
            href={(pg) => montarHref("/admin/pagamentos", p, { pagina: pg === 1 ? null : pg })}
          />
        </Card>
      )}
    </div>
  );
}
