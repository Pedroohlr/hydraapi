import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { ThreadTicket } from "@/components/thread-ticket";
import { FormResponderTicket } from "@/components/form-responder-ticket";
import { ConfirmForm } from "@/components/confirm-form";
import { exigirAdmin } from "@/lib/guarda";
import { obterTicket } from "@/lib/suporte";
import {
  responderTicketAdminAction,
  fecharTicketAdminAction,
  reabrirTicketAdminAction,
  type Resultado,
} from "../../actions";

export default async function TicketAdminPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAdmin();
  const { id } = await params;

  const ticket = await obterTicket(id);
  if (!ticket) notFound();

  const aberto = ticket.status === "ABERTO";

  return (
    <div className="space-y-6">
      <NextLink
        href="/admin/suporte"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" />
        Todos os tickets
      </NextLink>

      <Cabecalho
        titulo={ticket.assunto}
        descricao={`${ticket.usuario.nome} · ${ticket.usuario.email}`}
        acoes={
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" color={aberto ? "warning" : "default"}>
              {aberto ? "aberto" : "fechado"}
            </Chip>
            <ConfirmForm
              action={
                aberto
                  ? fecharTicketAdminAction.bind(null, ticket.id)
                  : reabrirTicketAdminAction.bind(null, ticket.id)
              }
              confirmMessage={
                aberto ? "Marcar esse ticket como fechado?" : "Reabrir esse ticket?"
              }
            >
              <button type="submit" className="button button--secondary button--sm">
                <Icon icon={aberto ? "lucide:circle-check" : "lucide:unlock"} className="size-4" />
                {aberto ? "Fechar" : "Reabrir"}
              </button>
            </ConfirmForm>
          </div>
        }
      />

      <Card className="p-5 space-y-5">
        <ThreadTicket
          mensagens={ticket.mensagens}
          meSouAdmin
          nomeCliente={ticket.usuario.nome}
        />
        <FormResponderTicket<Resultado>
          acao={responderTicketAdminAction.bind(null, ticket.id)}
          placeholder="Responder ao cliente…"
        />
      </Card>
    </div>
  );
}
