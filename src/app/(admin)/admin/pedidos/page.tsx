import NextLink from "next/link";
import { Card, Chip, Table } from "@heroui/react";
import { Cabecalho, CartaoMetrica, Vazio } from "@/components/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos } from "@/lib/precos";
import { formatarDataHora, formatarTelefone, infoStatusLocal, nomeServico } from "@/lib/dominio";
import type { StatusPedido } from "@prisma/client";

const POR_PAGINA = 40;

const FILTROS: { chave: string; rotulo: string; status?: StatusPedido[] }[] = [
  { chave: "todos", rotulo: "Todos" },
  { chave: "ativos", rotulo: "Ativos", status: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] },
  { chave: "pagos", rotulo: "Com SMS", status: ["RECEBIDO", "CONCLUIDO"] },
  { chave: "devolvidos", rotulo: "Devolvidos", status: ["CANCELADO", "EXPIRADO", "REPORTADO", "FALHOU"] },
];

export default async function PedidosAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; pagina?: string }>;
}) {
  await exigirAdmin();

  const { filtro: filtroParam, pagina: paginaParam } = await searchParams;
  const filtro = FILTROS.find((f) => f.chave === filtroParam) ?? FILTROS[0]!;
  const pagina = Math.max(1, Number(paginaParam) || 1);

  const where = filtro.status ? { status: { in: filtro.status } } : {};

  const [total, pedidos, agregado] = await Promise.all([
    prisma.pedido.count({ where }),
    prisma.pedido.findMany({
      where,
      orderBy: { criadoEm: "desc" },
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: { usuario: { select: { id: true, nome: true, email: true } } },
    }),
    prisma.pedido.aggregate({
      where: { ...where, estornadoEm: null },
      _sum: { vendaCentavos: true, custoCentavos: true },
    }),
  ]);

  const venda = agregado._sum.vendaCentavos ?? 0;
  const custo = agregado._sum.custoCentavos ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Pedidos"
        descricao="Todo pedido — número ou proxy —, com custo e margem de cada um."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <CartaoMetrica
          icone="lucide:trending-up"
          titulo="Venda (filtro atual)"
          valor={formatarCentavos(venda)}
        />
        <CartaoMetrica
          icone="lucide:server"
          titulo="Custo no fornecedor"
          valor={formatarCentavos(custo)}
        />
        <CartaoMetrica
          icone="lucide:percent"
          titulo="Margem"
          valor={formatarCentavos(venda - custo)}
          detalhe={venda > 0 ? `${Math.round(((venda - custo) / venda) * 100)}% da venda` : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => (
          <NextLink
            key={f.chave}
            href={`/admin/pedidos?filtro=${f.chave}`}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              f.chave === filtro.chave
                ? "bg-accent text-accent-foreground"
                : "bg-surface text-muted hover:text-foreground"
            }`}
          >
            {f.rotulo}
          </NextLink>
        ))}
      </div>

      {pedidos.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:inbox" texto="Nenhum pedido com esse filtro." />
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Todos os pedidos">
                <Table.Header>
                  <Table.Column isRowHeader>Cliente</Table.Column>
                  <Table.Column>Serviço</Table.Column>
                  <Table.Column>Número</Table.Column>
                  <Table.Column>Venda</Table.Column>
                  <Table.Column>Custo</Table.Column>
                  <Table.Column>Margem</Table.Column>
                  <Table.Column>Quando</Table.Column>
                  <Table.Column>Status</Table.Column>
                </Table.Header>
                <Table.Body>
                  {pedidos.map((pedido) => {
                    const status = infoStatusLocal(pedido.status);
                    const margem = pedido.estornadoEm
                      ? 0
                      : pedido.vendaCentavos - pedido.custoCentavos;
                    return (
                      <Table.Row key={pedido.id}>
                        <Table.Cell>
                          <NextLink
                            href={`/admin/usuarios/${pedido.usuario.id}`}
                            className="flex flex-col hover:underline"
                          >
                            <span className="text-sm">{pedido.usuario.nome}</span>
                            <span className="text-muted text-xs">{pedido.usuario.email}</span>
                          </NextLink>
                        </Table.Cell>
                        <Table.Cell className="text-sm">
                          {nomeServico(pedido.produto)}
                          <span className="text-muted text-xs block">
                            {pedido.servidor !== null ? `srv ${pedido.servidor}` : pedido.tipo}
                          </span>
                        </Table.Cell>
                        <Table.Cell className="mono text-xs">
                          {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                        </Table.Cell>
                        <Table.Cell className="mono text-sm">
                          {formatarCentavos(pedido.vendaCentavos)}
                        </Table.Cell>
                        <Table.Cell className="mono text-xs text-muted">
                          {formatarCentavos(pedido.custoCentavos)}
                        </Table.Cell>
                        <Table.Cell
                          className={`mono text-xs ${margem > 0 ? "text-success" : "text-muted"}`}
                        >
                          {pedido.estornadoEm ? "devolvido" : formatarCentavos(margem)}
                        </Table.Cell>
                        <Table.Cell className="text-xs text-muted whitespace-nowrap">
                          {formatarDataHora(pedido.criadoEm.toISOString())}
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" color={status.cor} variant="soft">
                            {status.rotulo}
                          </Chip>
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
                Página {pagina} de {totalPaginas} ({total} pedidos)
              </p>
              <div className="flex gap-2">
                {pagina > 1 && (
                  <NextLink
                    href={`/admin/pedidos?filtro=${filtro.chave}&pagina=${pagina - 1}`}
                    className="button button--secondary button--sm"
                  >
                    Anterior
                  </NextLink>
                )}
                {pagina < totalPaginas && (
                  <NextLink
                    href={`/admin/pedidos?filtro=${filtro.chave}&pagina=${pagina + 1}`}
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
