import NextLink from "next/link";
import { Card } from "@heroui/react";
import type { Prisma, StatusPedido } from "@prisma/client";
import { Cabecalho } from "@/components/ui";
import {
  CampoSelect,
  CampoTexto,
  ChipStatusPedido,
  FormFiltros,
  Kpi,
  Paginacao,
  Pct,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { formatarTelefone, nomeServico, INFO_STATUS_LOCAL, SERVIDORES } from "@/lib/dominio";
import {
  FILTRO_VENDA_VALIDA,
  ROTULO_MOTIVO_ESTORNO,
  intervaloDeFiltro,
  pct,
  rotuloMotivoEstorno,
} from "@/lib/metricas";

export const metadata = { title: "Pedidos — Admin" };

const POR_PAGINA = 30;

const ORDENS: Record<string, { rotulo: string; orderBy: Prisma.PedidoOrderByWithRelationInput[] }> = {
  recentes: { rotulo: "Mais recentes", orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
  antigos: { rotulo: "Mais antigos", orderBy: [{ criadoEm: "asc" }, { id: "asc" }] },
  venda: { rotulo: "Maior venda", orderBy: [{ vendaCentavos: "desc" }, { criadoEm: "desc" }] },
  custo: { rotulo: "Maior custo", orderBy: [{ custoCentavos: "desc" }, { criadoEm: "desc" }] },
};

const STATUS_VALIDOS = Object.keys(INFO_STATUS_LOCAL) as StatusPedido[];

function montarWhere(p: Record<string, string | undefined>): Prisma.PedidoWhereInput {
  const e: Prisma.PedidoWhereInput[] = [];

  if (p.tipo === "proxy") e.push({ tipo: "PROXY" });
  else if (p.tipo !== "todos") e.push({ tipo: "NUMERO_VIRTUAL" });

  if (p.status === "ativos") e.push({ status: { in: ["AGUARDANDO", "RECEBIDO"] } });
  else if (p.status === "validas") e.push(FILTRO_VENDA_VALIDA);
  else if (p.status && STATUS_VALIDOS.includes(p.status as StatusPedido)) e.push({ status: p.status as StatusPedido });

  const servidor = Number(p.servidor);
  if (p.servidor && Number.isInteger(servidor)) e.push({ servidor });
  if (p.produto) e.push({ produto: p.produto });
  if (p.origem === "web" || p.origem === "api") e.push({ origem: p.origem });
  if (p.devolvido === "sim") e.push({ estornadoEm: { not: null } });
  if (p.devolvido === "nao") e.push({ estornadoEm: null });
  if (p.motivo) e.push({ motivoEstorno: p.motivo });
  if (p.sms === "sim") e.push({ recebeuSms: true });
  if (p.sms === "nao") e.push({ recebeuSms: false });

  const periodo = intervaloDeFiltro(p.de, p.ate);
  if (periodo) e.push({ criadoEm: periodo });

  const q = p.q?.trim();
  if (q) {
    const ou: Prisma.PedidoWhereInput[] = [];
    const semHash = q.replace(/^#/, "");
    if (/^[a-z0-9]{6,}$/i.test(semHash)) ou.push({ id: { startsWith: semHash } });
    const digitos = q.replace(/\D/g, "");
    if (digitos.length >= 4) ou.push({ telefone: { contains: digitos } });
    if (/^\d{1,9}$/.test(q)) ou.push({ meusmsId: Number(q) });
    if (q.includes("@") || /[a-z]/i.test(q)) {
      ou.push({ usuario: { email: { contains: q, mode: "insensitive" } } });
    }
    e.push(ou.length ? { OR: ou } : { id: "__nada__" });
  }

  return e.length ? { AND: e } : {};
}

export default async function PedidosAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const pagina = paginaDe(p.pagina);
  const ordem = ORDENS[p.ordem ?? ""] ?? ORDENS.recentes!;
  const where = montarWhere(p);

  const [total, pedidos, agregado, produtos] = await Promise.all([
    prisma.pedido.count({ where }),
    prisma.pedido.findMany({
      where,
      orderBy: ordem.orderBy,
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: { usuario: { select: { id: true, nome: true, email: true } } },
    }),
    // Totais do filtro, restritos a venda válida (definição em lib/metricas).
    prisma.pedido.aggregate({
      where: { AND: [where, FILTRO_VENDA_VALIDA] },
      _sum: { vendaCentavos: true, custoCentavos: true },
      _count: { _all: true },
    }),
    prisma.pedido.groupBy({
      by: ["produto"],
      where: { tipo: "NUMERO_VIRTUAL" },
      _count: { _all: true },
      orderBy: { _count: { produto: "desc" } },
      take: 60,
    }),
  ]);

  const venda = agregado._sum.vendaCentavos ?? 0;
  const custo = agregado._sum.custoCentavos ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const href = (pg: number) => montarHref("/admin/pedidos", p, { pagina: pg === 1 ? null : pg });

  const opcoesProduto = [
    { valor: "", rotulo: "Todos" },
    ...produtos.map((g) => ({ valor: g.produto, rotulo: nomeServico(g.produto) })),
  ];
  if (p.produto && !produtos.some((g) => g.produto === p.produto)) {
    opcoesProduto.push({ valor: p.produto, rotulo: nomeServico(p.produto) });
  }

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Pedidos" descricao="Busque, filtre e abra qualquer pedido para ver a linha do tempo." />

      <FormFiltros acao="/admin/pedidos" limparHref="/admin/pedidos">
        <CampoTexto nome="q" rotulo="Buscar" valor={p.q} placeholder="#id, telefone ou e-mail" tipo="search" largo />
        <CampoSelect
          nome="status"
          rotulo="Status"
          valor={p.status}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            { valor: "validas", rotulo: "Vendas válidas" },
            { valor: "ativos", rotulo: "Ativos agora" },
            ...STATUS_VALIDOS.map((s) => ({ valor: s, rotulo: INFO_STATUS_LOCAL[s]!.rotulo })),
          ]}
        />
        <CampoSelect
          nome="servidor"
          rotulo="Servidor"
          valor={p.servidor}
          opcoes={[{ valor: "", rotulo: "Todos" }, ...SERVIDORES.map((s) => ({ valor: String(s), rotulo: `Servidor ${s}` }))]}
        />
        <CampoSelect nome="produto" rotulo="Serviço" valor={p.produto} opcoes={opcoesProduto} />
        <CampoSelect
          nome="origem"
          rotulo="Origem"
          valor={p.origem}
          opcoes={[
            { valor: "", rotulo: "Web e API" },
            { valor: "web", rotulo: "Painel (web)" },
            { valor: "api", rotulo: "API" },
          ]}
        />
        <CampoSelect
          nome="devolvido"
          rotulo="Devolvido"
          valor={p.devolvido}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            { valor: "sim", rotulo: "Só devolvidos" },
            { valor: "nao", rotulo: "Não devolvidos" },
          ]}
        />
        <CampoSelect
          nome="motivo"
          rotulo="Motivo do estorno"
          valor={p.motivo}
          opcoes={[
            { valor: "", rotulo: "Qualquer" },
            ...Object.entries(ROTULO_MOTIVO_ESTORNO).map(([valor, rotulo]) => ({ valor, rotulo })),
          ]}
        />
        <CampoSelect
          nome="sms"
          rotulo="Recebeu SMS"
          valor={p.sms}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            { valor: "sim", rotulo: "Sim" },
            { valor: "nao", rotulo: "Não" },
          ]}
        />
        <CampoTexto nome="de" rotulo="De" valor={p.de} tipo="date" />
        <CampoTexto nome="ate" rotulo="Até" valor={p.ate} tipo="date" />
        <CampoSelect
          nome="tipo"
          rotulo="Produto"
          valor={p.tipo}
          opcoes={[
            { valor: "", rotulo: "Números (SMS)" },
            { valor: "proxy", rotulo: "Proxies" },
            { valor: "todos", rotulo: "Todos" },
          ]}
        />
        <CampoSelect
          nome="ordem"
          rotulo="Ordenar por"
          valor={p.ordem}
          opcoes={Object.entries(ORDENS).map(([valor, o]) => ({ valor: valor === "recentes" ? "" : valor, rotulo: o.rotulo }))}
        />
      </FormFiltros>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi titulo="Pedidos no filtro" valor={total.toLocaleString("pt-BR")} detalhe={`${agregado._count._all} vendas válidas`} />
        <Kpi titulo="Venda válida" valor={formatarCentavos(venda)} />
        <Kpi titulo="Custo" valor={formatarCentavos(custo)} />
        <Kpi
          titulo="Margem"
          valor={formatarCentavos(venda - custo)}
          detalhe={<><Pct valor={pct(venda - custo, venda)} /> da venda</>}
          tom={venda - custo < 0 ? "perigo" : undefined}
        />
      </div>

      {pedidos.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin texto="Nenhum pedido com esse filtro." />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          {/* Mobile: cards */}
          <ul className="md:hidden divide-y divide-separator">
            {pedidos.map((pedido) => (
              <li key={pedido.id}>
                <NextLink href={`/admin/pedidos/${pedido.id}`} className="block py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{nomeServico(pedido.produto)}</p>
                      <p className="text-muted text-xs truncate">{pedido.usuario.email}</p>
                    </div>
                    <span className="mono text-sm shrink-0">{formatarCentavos(pedido.vendaCentavos)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <ChipStatusPedido status={pedido.status} estornado={Boolean(pedido.estornadoEm)} />
                    <span>{formatarDataHora(pedido.criadoEm)}</span>
                    {pedido.servidor !== null && <span>· srv {pedido.servidor}</span>}
                    {pedido.origem === "api" && <span>· API</span>}
                  </div>
                </NextLink>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <Tabela rotulo="Pedidos" className="hidden md:block">
            <thead>
              <tr>
                <th scope="col">Pedido</th>
                <th scope="col">Cliente</th>
                <th scope="col">Serviço</th>
                <th scope="col">Número</th>
                <th scope="col">Venda</th>
                <th scope="col">Margem</th>
                <th scope="col">Quando</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((pedido) => {
                const valida = !pedido.estornadoEm && pedido.status !== "CRIANDO" && pedido.status !== "FALHOU";
                const margem = pedido.vendaCentavos - pedido.custoCentavos;
                return (
                  <tr key={pedido.id}>
                    <td>
                      <NextLink href={`/admin/pedidos/${pedido.id}`} className="mono text-xs hover:underline">
                        #{pedido.id.slice(-8)}
                      </NextLink>
                      {pedido.origem === "api" && <span className="block text-muted text-xs">API</span>}
                    </td>
                    <td className="max-w-[220px]">
                      <NextLink href={`/admin/usuarios/${pedido.usuario.id}`} className="hover:underline block truncate">
                        {pedido.usuario.nome}
                      </NextLink>
                      <span className="text-muted text-xs block truncate">{pedido.usuario.email}</span>
                    </td>
                    <td>
                      {nomeServico(pedido.produto)}
                      <span className="text-muted text-xs block">
                        {pedido.servidor !== null ? `Servidor ${pedido.servidor}` : pedido.tipo}
                      </span>
                    </td>
                    <td className="mono text-xs whitespace-nowrap">
                      {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                    </td>
                    <td className="mono whitespace-nowrap">{formatarCentavos(pedido.vendaCentavos)}</td>
                    <td className={`mono text-xs whitespace-nowrap ${!valida ? "text-muted" : margem < 0 ? "text-danger" : "text-success"}`}>
                      {valida ? formatarCentavos(margem) : pedido.estornadoEm ? rotuloMotivoEstorno(pedido.motivoEstorno) : "—"}
                    </td>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(pedido.criadoEm)}</td>
                    <td>
                      <ChipStatusPedido status={pedido.status} estornado={Boolean(pedido.estornadoEm)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>

          <Paginacao pagina={pagina} totalPaginas={totalPaginas} total={total} rotuloItens="pedidos" href={href} />
        </Card>
      )}
    </div>
  );
}
