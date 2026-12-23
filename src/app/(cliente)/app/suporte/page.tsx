import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { exigirUsuario } from "@/lib/guarda";
import { listarTicketsUsuario, situacaoTicket } from "@/lib/suporte";
import { referencia } from "@/lib/dominio";
import { formatarDataHora } from "@/lib/formato";

export const metadata = { title: "Suporte" };

/** "[Categoria] resto" → categoria e título para exibir com destaque. */
function separarAssunto(assunto: string) {
  const m = assunto.match(/^\[([^\]]{1,40})\]\s*(.*)$/);
  return m ? { categoria: m[1]!, titulo: m[2] || assunto } : { categoria: null, titulo: assunto };
}

export default async function SuportePage() {
  const usuario = await exigirUsuario();
  const tickets = await listarTicketsUsuario(usuario.id);
  const comResposta = tickets.filter((t) => t.status === "ABERTO" && t.mensagens[0]?.deAdmin).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Suporte"
        descricao="Abra um chamado e acompanhe a resposta por aqui."
        acoes={
          <NextLink href="/app/suporte/novo" className="button button--primary button--sm">
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            Novo chamado
          </NextLink>
        }
      />

      {comResposta > 0 && (
        <p className="text-sm flex items-center gap-2 text-success" role="status">
          <Icon icon="lucide:message-circle" className="size-4" aria-hidden />
          {comResposta === 1
            ? "Você tem 1 chamado com resposta nova."
            : `Você tem ${comResposta} chamados com resposta nova.`}
        </p>
      )}

      {tickets.length === 0 ? (
        <Card className="p-2">
          <Vazio
            icone="lucide:life-buoy"
            titulo="Nenhum chamado por aqui"
            texto="Se algo não saiu como esperado — SMS, pagamento, conta — abra um chamado e a gente resolve."
            acao={
              <NextLink href="/app/suporte/novo" className="button button--primary button--sm">
                Abrir chamado
              </NextLink>
            }
          />
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <ul className="divide-y divide-separator">
            {tickets.map((ticket) => {
              const ultima = ticket.mensagens[0];
              const situacao = situacaoTicket(ticket.status, ultima?.deAdmin ?? false);
              const { categoria, titulo } = separarAssunto(ticket.assunto);
              return (
                <li key={ticket.id}>
                  <NextLink
                    href={`/app/suporte/${ticket.id}`}
                    className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-secondary/60 transition-colors"
                  >
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-sm font-medium truncate">{titulo}</p>
                      <p className="text-muted text-xs truncate">
                        {categoria ? `${categoria} · ` : ""}
                        {referencia(ticket.id)} · atualizado {formatarDataHora(ticket.atualizadoEm)}
                      </p>
                    </div>
                    <Chip size="sm" variant="soft" color={situacao.cor}>
                      {situacao.rotulo}
                    </Chip>
                    <Icon
                      icon="lucide:chevron-right"
                      className="size-4 text-muted hidden sm:block"
                      aria-hidden
                    />
                  </NextLink>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
