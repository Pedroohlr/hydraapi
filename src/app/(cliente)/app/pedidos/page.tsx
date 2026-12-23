import NextLink from "next/link";
import { Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { TextoCopiavel } from "@/components/copiar";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos } from "@/lib/precos";
import type { Mensagem } from "@/lib/meusms";
import {
  formatarDataHora,
  formatarTelefone,
  iconeServico,
  infoStatusLocal,
  nomeServico,
  paisPorCodigo,
} from "@/lib/dominio";

const POR_PAGINA = 30;

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string }>;
}) {
  const usuario = await exigirUsuario();
  const { pagina: paginaParam } = await searchParams;
  const pagina = Math.max(1, Number(paginaParam) || 1);

  const [total, pedidos] = await Promise.all([
    prisma.pedido.count({ where: { usuarioId: usuario.id } }),
    prisma.pedido.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { criadoEm: "desc" },
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
  ]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Meus pedidos"
        descricao="Todos os números que você comprou."
        acoes={
          <NextLink className="button button--primary button--sm" href="/app/comprar">
            <Icon icon="lucide:plus" className="size-4" />
            Comprar número
          </NextLink>
        }
      />

      {pedidos.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:inbox" texto="Você ainda não comprou nenhum número." />
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Meus pedidos">
                <Table.Header>
                  <Table.Column isRowHeader>Serviço</Table.Column>
                  <Table.Column>Número</Table.Column>
                  <Table.Column>Código</Table.Column>
                  <Table.Column>Valor</Table.Column>
                  <Table.Column>Quando</Table.Column>
                  <Table.Column>Status</Table.Column>
                  <Table.Column>Abrir</Table.Column>
                </Table.Header>
                <Table.Body>
                  {pedidos.map((pedido) => {
                    const status = infoStatusLocal(pedido.status);
                    const mensagens = pedido.mensagens as unknown as Mensagem[];
                    const codigo = mensagens?.at(-1)?.code || null;
                    const pais = paisPorCodigo(pedido.pais);
                    return (
                      <Table.Row key={pedido.id}>
                        <Table.Cell>
                          <div className="flex items-center gap-2">
                            <Icon
                              icon={iconeServico(pedido.produto)}
                              className="size-4 shrink-0"
                            />
                            <span className="text-sm">{nomeServico(pedido.produto)}</span>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          {pedido.telefone ? (
                            <TextoCopiavel
                              texto={pedido.telefone.replace(/\D/g, "")}
                              exibir={
                                <>
                                  <Icon icon={pais.icone} className="size-3.5 shrink-0" />
                                  {formatarTelefone(pedido.telefone)}
                                </>
                              }
                              className="text-xs -ml-2"
                            />
                          ) : (
                            <span className="text-muted text-xs">—</span>
                          )}
                        </Table.Cell>
                        <Table.Cell>
                          {codigo ? (
                            <TextoCopiavel texto={codigo} className="text-sm -ml-2" />
                          ) : (
                            <span className="text-muted text-xs">—</span>
                          )}
                        </Table.Cell>
                        <Table.Cell className="mono text-sm">
                          {formatarCentavos(pedido.vendaCentavos)}
                        </Table.Cell>
                        <Table.Cell className="text-xs text-muted">
                          {formatarDataHora(pedido.criadoEm.toISOString())}
                        </Table.Cell>
                        <Table.Cell>
                          <Chip
                            size="sm"
                            color={pedido.estornadoEm ? "success" : status.cor}
                            variant="soft"
                          >
                            {pedido.estornadoEm ? "Devolvido" : status.rotulo}
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          <NextLink
                            href={`/app/pedidos/${pedido.id}`}
                            className="button button--ghost button--sm button--icon-only"
                            aria-label="Abrir pedido"
                          >
                            <Icon icon="lucide:arrow-right" className="size-4" />
                          </NextLink>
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
                    href={`/app/pedidos?pagina=${pagina - 1}`}
                    className="button button--secondary button--sm"
                  >
                    Anterior
                  </NextLink>
                )}
                {pagina < totalPaginas && (
                  <NextLink
                    href={`/app/pedidos?pagina=${pagina + 1}`}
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
