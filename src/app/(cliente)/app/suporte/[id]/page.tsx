import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { ThreadTicket } from "@/components/thread-ticket";
import { FormResponderTicket } from "@/components/form-responder-ticket";
import { ConfirmForm } from "@/components/confirm-form";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import {
  responderTicketClienteAction,
  fecharTicketClienteAction,
  reabrirTicketClienteAction,
  type ResultadoTicket,
} from "@/app/(cliente)/app/actions";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirUsuario();
  const { id } = await params;

  const ticket = await prisma.ticket.findFirst({
    where: { id, usuarioId: usuario.id },
    include: { mensagens: { orderBy: { criadoEm: "asc" } } },
  });
  if (!ticket) notFound();

  const aberto = ticket.status === "ABERTO";

  return (
    <div className="space-y-6">
      <NextLink
        href="/app/suporte"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" />
        Meus tickets
      </NextLink>

      <Cabecalho
        titulo={ticket.assunto}
        descricao={`Ticket #${ticket.id.slice(-8)}`}
        acoes={
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" color={aberto ? "warning" : "default"}>
              {aberto ? "aberto" : "fechado"}
            </Chip>
            <ConfirmForm
              action={
                aberto
                  ? fecharTicketClienteAction.bind(null, ticket.id)
                  : reabrirTicketClienteAction.bind(null, ticket.id)
              }
              confirmMessage={
                aberto
                  ? "Marcar esse ticket como resolvido?"
                  : "Reabrir esse ticket? Ele volta pra fila do suporte."
              }
            >
              <button type="submit" className="button button--secondary button--sm">
                <Icon icon={aberto ? "lucide:circle-check" : "lucide:unlock"} className="size-4" />
                {aberto ? "Marcar como resolvido" : "Reabrir"}
              </button>
            </ConfirmForm>
          </div>
        }
      />

      <Card className="p-5 space-y-5">
        <ThreadTicket mensagens={ticket.mensagens} meSouAdmin={false} />
        <FormResponderTicket<ResultadoTicket>
          acao={responderTicketClienteAction.bind(null, ticket.id)}
          placeholder="Escreva sua resposta…"
        />
      </Card>
    </div>
  );
}
