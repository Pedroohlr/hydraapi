import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { ThreadTicket } from "@/components/thread-ticket";
import { FormResponderTicket } from "@/components/form-responder-ticket";
import { ConfirmForm } from "@/components/confirm-form";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { situacaoTicket } from "@/lib/suporte";
import { referencia } from "@/lib/dominio";
import { formatarDataHora } from "@/lib/formato";
import {
  responderTicketClienteAction,
  fecharTicketClienteAction,
  reabrirTicketClienteAction,
  type ResultadoTicket,
} from "@/app/(cliente)/app/actions";

export const metadata = { title: "Chamado" };

export default async function TicketPage({ params, searchParams }: PageProps<"/app/suporte/[id]">) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  const { novo } = await searchParams;

  const ticket = await prisma.ticket.findFirst({
    where: { id, usuarioId: usuario.id },
    include: { mensagens: { orderBy: { criadoEm: "asc" } } },
  });
  if (!ticket) notFound();

  const aberto = ticket.status === "ABERTO";
  const situacao = situacaoTicket(ticket.status, ticket.mensagens.at(-1)?.deAdmin ?? false);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-3xl">
      <NextLink
        href="/app/suporte"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
        Meus chamados
      </NextLink>

      <Cabecalho
        titulo={ticket.assunto}
        descricao={`Chamado ${referencia(ticket.id)} · aberto em ${formatarDataHora(ticket.criadoEm)}`}
        acoes={
          <>
            <Chip size="sm" variant="soft" color={situacao.cor}>
              {situacao.rotulo}
            </Chip>
            <ConfirmForm
              action={
                aberto
                  ? fecharTicketClienteAction.bind(null, ticket.id)
                  : reabrirTicketClienteAction.bind(null, ticket.id)
              }
              confirmMessage={aberto ? "Marcar este chamado como resolvido?" : "Reabrir este chamado?"}
              confirmLabel={aberto ? "Marcar como resolvido" : "Reabrir"}
            >
              <button type="submit" className="button button--secondary button--sm">
                <Icon
                  icon={aberto ? "lucide:circle-check" : "lucide:unlock"}
                  className="size-4"
                  aria-hidden
                />
                {aberto ? "Marcar como resolvido" : "Reabrir"}
              </button>
            </ConfirmForm>
          </>
        }
      />

      {novo === "1" && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Chamado aberto</Alert.Title>
            <Alert.Description>
              Recebemos sua mensagem. A resposta aparece aqui e na lista de Suporte.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Card className="p-4 sm:p-6 space-y-5">
        <ThreadTicket mensagens={ticket.mensagens} meSouAdmin={false} nomeCliente="Você" />
        {!aberto && (
          <p className="text-muted text-xs text-center">
            Chamado resolvido. Se você escrever de novo, ele é reaberto.
          </p>
        )}
        <FormResponderTicket<ResultadoTicket>
          acao={responderTicketClienteAction.bind(null, ticket.id)}
          placeholder={aberto ? "Escreva sua resposta…" : "Escreva para reabrir o chamado…"}
        />
      </Card>
    </div>
  );
}
