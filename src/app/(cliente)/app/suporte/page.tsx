import NextLink from "next/link";
import { Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { exigirUsuario } from "@/lib/guarda";
import { listarTicketsUsuario } from "@/lib/suporte";
import { formatarDataHora } from "@/lib/dominio";

export default async function SuportePage() {
  const usuario = await exigirUsuario();
  const tickets = await listarTicketsUsuario(usuario.id);

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Suporte"
        descricao="Abra um chamado e acompanhe a resposta por aqui."
        acoes={
          <NextLink href="/app/suporte/novo" className="button button--primary button--sm">
            <Icon icon="lucide:plus" className="size-4" />
            Novo ticket
          </NextLink>
        }
      />

      {tickets.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:life-buoy" texto="Você ainda não abriu nenhum ticket." />
        </Card>
      ) : (
        <Card className="p-4">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Meus tickets">
                <Table.Header>
                  <Table.Column isRowHeader>Assunto</Table.Column>
                  <Table.Column>Atualizado em</Table.Column>
                  <Table.Column>Status</Table.Column>
                  <Table.Column>Abrir</Table.Column>
                </Table.Header>
                <Table.Body>
                  {tickets.map((ticket) => (
                    <Table.Row key={ticket.id}>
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
                          href={`/app/suporte/${ticket.id}`}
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
