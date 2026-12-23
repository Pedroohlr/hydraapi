import NextLink from "next/link";
import { Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { exigirAdmin } from "@/lib/guarda";
import { listarTicketsAdmin } from "@/lib/suporte";
import { formatarDataHora } from "@/lib/dominio";

const FILTROS = [
  { chave: "abertos", rotulo: "Abertos", status: "ABERTO" as const },
  { chave: "fechados", rotulo: "Fechados", status: "FECHADO" as const },
  { chave: "todos", rotulo: "Todos", status: undefined },
];

export default async function SuporteAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string }>;
}) {
  await exigirAdmin();
  const { filtro: filtroParam } = await searchParams;
  const filtro = FILTROS.find((f) => f.chave === filtroParam) ?? FILTROS[0]!;

  const tickets = await listarTicketsAdmin(filtro.status);

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Suporte" descricao="Tickets abertos pelos clientes, mais recente primeiro." />

      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => (
          <NextLink
            key={f.chave}
            href={`/admin/suporte?filtro=${f.chave}`}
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

      {tickets.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:life-buoy" texto="Nenhum ticket com esse filtro." />
        </Card>
      ) : (
        <Card className="p-4">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Tickets de suporte">
                <Table.Header>
                  <Table.Column isRowHeader>Cliente</Table.Column>
                  <Table.Column>Assunto</Table.Column>
                  <Table.Column>Atualizado em</Table.Column>
                  <Table.Column>Status</Table.Column>
                  <Table.Column>Abrir</Table.Column>
                </Table.Header>
                <Table.Body>
                  {tickets.map((ticket) => (
                    <Table.Row key={ticket.id}>
                      <Table.Cell>
                        <div className="flex flex-col">
                          <span className="text-sm">{ticket.usuario.nome}</span>
                          <span className="text-muted text-xs">{ticket.usuario.email}</span>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="text-sm">{ticket.assunto}</Table.Cell>
                      <Table.Cell className="text-xs text-muted whitespace-nowrap">
                        {formatarDataHora(ticket.atualizadoEm.toISOString())}
                      </Table.Cell>
                      <Table.Cell>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={ticket.status === "ABERTO" ? "warning" : "default"}
                        >
                          {ticket.status === "ABERTO" ? "aberto" : "fechado"}
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        <NextLink
                          href={`/admin/suporte/${ticket.id}`}
                          className="text-sm text-muted hover:text-foreground inline-flex items-center gap-1"
                        >
                          Ver <Icon icon="lucide:arrow-right" className="size-3.5" />
                        </NextLink>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </Card>
      )}
    </div>
  );
}
