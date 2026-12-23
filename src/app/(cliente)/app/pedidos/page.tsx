import NextLink from "next/link";
import type { Prisma } from "@prisma/client";
import { Card } from "@heroui/react";
import { Icon } from "@iconify/react";
import { AbasFiltro, Cabecalho, ChipPedido, Paginacao, Vazio } from "@/components/ui";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import {
  formatarTelefone,
  iconeServico,
  nomeServico,
  paisPorCodigo,
  referencia,
} from "@/lib/dominio";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";

export const metadata = { title: "Meus pedidos" };

const POR_PAGINA = 20;

const FILTROS = {
  todos: { rotulo: "Todos", where: {} },
  ativos: {
    rotulo: "Em andamento",
    where: { status: { in: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] }, estornadoEm: null },
  },
  concluidos: { rotulo: "Concluídos", where: { status: "CONCLUIDO", estornadoEm: null } },
  devolvidos: { rotulo: "Devolvidos", where: { estornadoEm: { not: null } } },
} satisfies Record<string, { rotulo: string; where: Prisma.PedidoWhereInput }>;

type Filtro = keyof typeof FILTROS;

function codigoDe(mensagens: unknown): string | null {
  if (!Array.isArray(mensagens)) return null;
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i] as { code?: unknown };
    if (typeof m?.code === "string" && m.code) return m.code;
  }
  return null;
}

export default async function PedidosPage({ searchParams }: PageProps<"/app/pedidos">) {
  const usuario = await exigirUsuario();
  const sp = await searchParams;
  const filtro: Filtro =
    typeof sp.filtro === "string" && sp.filtro in FILTROS ? (sp.filtro as Filtro) : "todos";
  const paginaPedida = Math.max(1, Math.floor(Number(sp.pagina)) || 1);

  // Só pedidos de número: outros tipos ainda não têm tela própria.
  const base: Prisma.PedidoWhereInput = { usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" };

  const contagens = await Promise.all(
    (Object.keys(FILTROS) as Filtro[]).map((f) =>
      prisma.pedido.count({ where: { ...base, ...FILTROS[f].where } }),
    ),
  );
  const contagem = Object.fromEntries(
    (Object.keys(FILTROS) as Filtro[]).map((f, i) => [f, contagens[i]!]),
  ) as Record<Filtro, number>;

  const total = contagem[filtro];
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(paginaPedida, totalPaginas);

  const pedidos = await prisma.pedido.findMany({
    where: { ...base, ...FILTROS[filtro].where },
    orderBy: { criadoEm: "desc" },
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
    select: {
      id: true,
      produto: true,
      pais: true,
      telefone: true,
      vendaCentavos: true,
      status: true,
      mensagens: true,
      estornadoEm: true,
      criadoEm: true,
    },
  });

  const href = (f: Filtro, p = 1) => {
    const q = new URLSearchParams();
    if (f !== "todos") q.set("filtro", f);
    if (p > 1) q.set("pagina", String(p));
    const s = q.toString();
    return s ? `/app/pedidos?${s}` : "/app/pedidos";
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Meus pedidos"
        descricao="Todos os números que você comprou, com código e situação."
        acoes={
          <NextLink className="button button--primary button--sm" href="/app/comprar/numeros">
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            Comprar número
          </NextLink>
        }
      />

      <AbasFiltro
        rotulo="Filtrar pedidos"
        ativo={filtro}
        itens={(Object.keys(FILTROS) as Filtro[]).map((f) => ({
          id: f,
          rotulo: FILTROS[f].rotulo,
          href: href(f),
          contagem: contagem[f],
        }))}
      />

      {pedidos.length === 0 ? (
        <Card className="p-2">
          {contagem.todos === 0 ? (
            <Vazio
              icone="lucide:inbox"
              titulo="Nenhum pedido ainda"
              texto="Quando você comprar um número, ele aparece aqui com o código recebido."
              acao={
                <NextLink href="/app/comprar/numeros" className="button button--primary button--sm">
                  Comprar meu primeiro número
                </NextLink>
              }
            />
          ) : (
            <Vazio
              icone="lucide:list-filter"
              texto="Nenhum pedido neste filtro."
              acao={
                <NextLink href={href("todos")} className="button button--secondary button--sm">
                  Ver todos
                </NextLink>
              }
            />
          )}
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          {/* Cabeçalho das colunas — só no desktop */}
          <div className="hidden md:grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_110px_100px_130px_130px_24px] gap-3 px-4 py-2.5 text-xs text-muted border-b border-separator">
            <span>Serviço</span>
            <span>Número</span>
            <span>Código</span>
            <span className="text-right">Valor</span>
            <span>Quando</span>
            <span>Situação</span>
            <span />
          </div>
          <ul className="divide-y divide-separator">
            {pedidos.map((pedido) => {
              const codigo = codigoDe(pedido.mensagens);
              const pais = paisPorCodigo(pedido.pais);
              const estornado = pedido.estornadoEm !== null;
              return (
                <li key={pedido.id}>
                  <NextLink
                    href={`/app/pedidos/${pedido.id}`}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_110px_100px_130px_130px_24px] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-secondary/60 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  >
                    {/* Serviço */}
                    <div className="flex items-center gap-2.5 min-w-0 row-span-2 md:row-span-1">
                      <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                        <Icon icon={iconeServico(pedido.produto)} className="size-4" aria-hidden />
                      </div>
                      <div className="min-w-0 hidden md:block">
                        <p className="text-sm font-medium truncate">{nomeServico(pedido.produto)}</p>
                        <p className="text-muted text-xs mono">{referencia(pedido.id)}</p>
                      </div>
                    </div>

                    {/* Mobile: bloco central */}
                    <div className="min-w-0 md:hidden">
                      <p className="text-sm font-medium truncate">{nomeServico(pedido.produto)}</p>
                      <p className="mono text-xs text-muted truncate">
                        {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                      </p>
                    </div>
                    <div className="md:hidden justify-self-end">
                      <ChipPedido status={pedido.status} estornado={estornado} />
                    </div>
                    <div className="md:hidden col-start-2 col-span-2 flex items-center justify-between gap-2 text-xs text-muted">
                      <span>
                        {formatarDataHora(pedido.criadoEm)}
                        {codigo && (
                          <>
                            {" · "}
                            <span className="mono text-success">{codigo}</span>
                          </>
                        )}
                      </span>
                      <span className="mono text-foreground">{formatarCentavos(pedido.vendaCentavos)}</span>
                    </div>

                    {/* Desktop: colunas */}
                    <span className="hidden md:flex items-center gap-1.5 mono text-sm min-w-0">
                      <Icon icon={pais.icone} className="size-3.5 shrink-0" aria-label={pais.nome} />
                      <span className="truncate">
                        {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                      </span>
                    </span>
                    <span className={`hidden md:block mono text-sm ${codigo ? "text-success" : "text-muted"}`}>
                      {codigo ?? "—"}
                    </span>
                    <span className="hidden md:block mono text-sm text-right">
                      {formatarCentavos(pedido.vendaCentavos)}
                    </span>
                    <span className="hidden md:block text-xs text-muted">
                      {formatarDataHora(pedido.criadoEm)}
                    </span>
                    <span className="hidden md:block">
                      <ChipPedido status={pedido.status} estornado={estornado} />
                    </span>
                    <Icon icon="lucide:chevron-right" className="hidden md:block size-4 text-muted" aria-hidden />
                  </NextLink>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Paginacao
        pagina={pagina}
        totalPaginas={totalPaginas}
        total={total}
        rotuloItens={total === 1 ? "pedido" : "pedidos"}
        hrefPagina={(p) => href(filtro, p)}
      />
    </div>
  );
}
