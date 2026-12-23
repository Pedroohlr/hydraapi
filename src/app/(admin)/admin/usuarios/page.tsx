import NextLink from "next/link";
import { Card, Chip, Input, Label, Table, TextField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos } from "@/lib/precos";
import { formatarDataHora } from "@/lib/dominio";

const POR_PAGINA = 30;

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; pagina?: string }>;
}) {
  await exigirAdmin();

  const { q, pagina: paginaParam } = await searchParams;
  const busca = (q ?? "").trim();
  const pagina = Math.max(1, Number(paginaParam) || 1);

  const where = busca
    ? {
        OR: [
          { email: { contains: busca, mode: "insensitive" as const } },
          { nome: { contains: busca, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [total, usuarios] = await Promise.all([
    prisma.usuario.count({ where }),
    prisma.usuario.findMany({
      where,
      orderBy: { criadoEm: "desc" },
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: {
        _count: { select: { pedidos: true } },
      },
    }),
  ]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Clientes" descricao="Saldo, consumo e situação de cada conta." />

      <form className="flex items-end gap-2" action="/admin/usuarios">
        <TextField name="q" defaultValue={busca} fullWidth className="max-w-sm">
          <Label className="text-sm">Buscar por nome ou e-mail</Label>
          <Input placeholder="cliente@exemplo.com" />
        </TextField>
        <button type="submit" className="button button--secondary">
          <Icon icon="lucide:search" className="size-4" />
          Buscar
        </button>
        {busca && (
          <NextLink href="/admin/usuarios" className="button button--ghost">
            Limpar
          </NextLink>
        )}
      </form>

      {usuarios.length === 0 ? (
        <Card className="p-4">
          <Vazio
            icone="lucide:users"
            texto={busca ? `Nenhum cliente para "${busca}".` : "Nenhum cliente cadastrado ainda."}
          />
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Clientes">
                <Table.Header>
                  <Table.Column isRowHeader>Cliente</Table.Column>
                  <Table.Column>Saldo</Table.Column>
                  <Table.Column>Pedidos</Table.Column>
                  <Table.Column>Cadastro</Table.Column>
                  <Table.Column>Situação</Table.Column>
                  <Table.Column>Abrir</Table.Column>
                </Table.Header>
                <Table.Body>
                  {usuarios.map((usuario) => (
                    <Table.Row key={usuario.id}>
                      <Table.Cell>
                        <div className="flex flex-col">
                          <span className="text-sm">{usuario.nome}</span>
                          <span className="text-muted text-xs">{usuario.email}</span>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="mono text-sm">
                        {formatarCentavos(usuario.saldoCentavos)}
                      </Table.Cell>
                      <Table.Cell className="text-sm">{usuario._count.pedidos}</Table.Cell>
                      <Table.Cell className="text-xs text-muted">
                        {formatarDataHora(usuario.criadoEm.toISOString())}
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-wrap gap-1">
                          {usuario.bloqueadoEm ? (
                            <Chip size="sm" color="danger" variant="soft">
                              suspensa
                            </Chip>
                          ) : (
                            <Chip size="sm" color="success" variant="soft">
                              ativa
                            </Chip>
                          )}
                          {usuario.papel === "ADMIN" && (
                            <Chip size="sm" variant="soft">
                              admin
                            </Chip>
                          )}
                        </div>
                      </Table.Cell>
                      <Table.Cell>
                        <NextLink
                          href={`/admin/usuarios/${usuario.id}`}
                          className="button button--ghost button--sm button--icon-only"
                          aria-label={`Abrir ${usuario.nome}`}
                        >
                          <Icon icon="lucide:arrow-right" className="size-4" />
                        </NextLink>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>

          {totalPaginas > 1 && (
            <div className="flex items-center justify-between text-sm text-muted">
              <p>
                Página {pagina} de {totalPaginas} ({total} clientes)
              </p>
              <div className="flex gap-2">
                {pagina > 1 && (
                  <NextLink
                    href={`/admin/usuarios?${new URLSearchParams({
                      ...(busca ? { q: busca } : {}),
                      pagina: String(pagina - 1),
                    })}`}
                    className="button button--secondary button--sm"
                  >
                    Anterior
                  </NextLink>
                )}
                {pagina < totalPaginas && (
                  <NextLink
                    href={`/admin/usuarios?${new URLSearchParams({
                      ...(busca ? { q: busca } : {}),
                      pagina: String(pagina + 1),
                    })}`}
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
