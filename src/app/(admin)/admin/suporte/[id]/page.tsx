import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Card, Chip } from "@heroui/react";
import { Cabecalho } from "@/components/ui";
import { ChipStatusPagamento, ChipStatusPedido, LinkVoltar, Secao } from "@/components/admin/ui";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { ResponderTicketAdmin } from "@/components/admin/responder-ticket";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { nomeServico } from "@/lib/dominio";
import { rotuloMetodo } from "@/lib/metricas";
import { fecharTicketAdminAction, reabrirTicketAdminAction, responderTicketAdminAction } from "../../actions";

export const metadata = { title: "Chamado — Admin" };

export default async function TicketAdminPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAdmin();
  const { id } = await params;

  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      mensagens: { orderBy: { criadoEm: "asc" }, take: 500 },
      usuario: {
        select: { id: true, nome: true, email: true, saldoCentavos: true, bloqueadoEm: true, motivoBloqueio: true, criadoEm: true },
      },
    },
  });
  if (!ticket) notFound();

  // Pedidos citados no chamado ("#abc12345" ou id completo) viram links.
  const textoTodo = [ticket.assunto, ...ticket.mensagens.map((m) => m.texto)].join(" ");
  const citados = [...new Set([...textoTodo.matchAll(/#([a-z0-9]{6,30})\b/gi)].map((m) => m[1]!.toLowerCase()))].slice(0, 10);

  const [pedidos, pagamentos, citadosEncontrados] = await Promise.all([
    prisma.pedido.findMany({
      where: { usuarioId: ticket.usuario.id },
      orderBy: { criadoEm: "desc" },
      take: 6,
    }),
    prisma.pagamento.findMany({
      where: { usuarioId: ticket.usuario.id },
      orderBy: { criadoEm: "desc" },
      take: 5,
    }),
    citados.length
      ? prisma.pedido.findMany({
          where: { usuarioId: ticket.usuario.id, OR: citados.map((c) => ({ id: { endsWith: c } })) },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  const aberto = ticket.status === "ABERTO";
  const ultima = ticket.mensagens[ticket.mensagens.length - 1];
  const aguardando = aberto && (!ultima || !ultima.deAdmin);

  return (
    <div className="space-y-6">
      <LinkVoltar href="/admin/suporte" rotulo="Chamados" />

      <Cabecalho
        titulo={ticket.assunto}
        descricao={`Aberto em ${formatarDataHora(ticket.criadoEm)} · #${ticket.id.slice(-8)}`}
        acoes={
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" color={!aberto ? "default" : aguardando ? "warning" : "accent"}>
              {!aberto ? "fechado" : aguardando ? "aguardando você" : "respondido"}
            </Chip>
            <BotaoAcao
              acao={(aberto ? fecharTicketAdminAction : reabrirTicketAdminAction).bind(null, ticket.id)}
              rotulo={aberto ? "Fechar" : "Reabrir"}
              icone={aberto ? "lucide:circle-check" : "lucide:unlock"}
              titulo={aberto ? "Marcar como resolvido?" : "Reabrir chamado?"}
              texto={
                aberto
                  ? "O chamado sai da fila. Se o cliente responder, ele reabre sozinho."
                  : "O chamado volta para a fila de abertos."
              }
              confirmar={aberto ? "Fechar" : "Reabrir"}
            />
          </div>
        }
      />

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <Card className="p-4 sm:p-5 space-y-3">
            {ticket.mensagens.map((m) => (
              <div key={m.id} className={`flex ${m.deAdmin ? "justify-end" : "justify-start"}`}>
                <div className={`rounded-lg p-3 max-w-[90%] space-y-1 ${m.deAdmin ? "bg-accent-soft" : "bg-surface-secondary"}`}>
                  <p className="text-sm whitespace-pre-wrap break-words">{m.texto}</p>
                  <p className="text-muted text-xs">
                    {m.deAdmin ? "Suporte" : ticket.usuario.nome} · {formatarDataHora(m.criadoEm)}
                  </p>
                </div>
              </div>
            ))}
          </Card>
          <Card className="p-4 sm:p-5">
            <ResponderTicketAdmin acao={responderTicketAdminAction.bind(null, ticket.id)} />
          </Card>
        </div>

        <aside className="space-y-4 min-w-0">
          <Secao titulo="Cliente">
            <Card className="p-4 space-y-2 text-sm">
              <NextLink href={`/admin/usuarios/${ticket.usuario.id}`} className="font-medium hover:underline block">
                {ticket.usuario.nome}
              </NextLink>
              <p className="text-muted text-xs break-all">{ticket.usuario.email}</p>
              <p>
                Saldo: <span className="mono">{formatarCentavos(ticket.usuario.saldoCentavos)}</span>
              </p>
              <p className="text-muted text-xs">Cliente desde {formatarDataHora(ticket.usuario.criadoEm)}</p>
              {ticket.usuario.bloqueadoEm && (
                <Chip size="sm" color="danger" variant="soft">
                  suspensa{ticket.usuario.motivoBloqueio ? `: ${ticket.usuario.motivoBloqueio.slice(0, 60)}` : ""}
                </Chip>
              )}
            </Card>
          </Secao>

          {citadosEncontrados.length > 0 && (
            <Secao titulo="Pedidos citados no chamado">
              <Card className="p-4">
                <ListaPedidos pedidos={citadosEncontrados} />
              </Card>
            </Secao>
          )}

          <Secao
            titulo="Últimos pedidos"
            acao={
              <NextLink href={`/admin/pedidos?q=${encodeURIComponent(ticket.usuario.email)}`} className="text-xs text-muted hover:text-foreground">
                Ver todos
              </NextLink>
            }
          >
            <Card className="p-4">
              {pedidos.length === 0 ? <p className="text-muted text-sm">Nenhum pedido.</p> : <ListaPedidos pedidos={pedidos} />}
            </Card>
          </Secao>

          <Secao
            titulo="Últimos pagamentos"
            acao={
              <NextLink href={`/admin/pagamentos?q=${encodeURIComponent(ticket.usuario.email)}`} className="text-xs text-muted hover:text-foreground">
                Ver todos
              </NextLink>
            }
          >
            <Card className="p-4">
              {pagamentos.length === 0 ? (
                <p className="text-muted text-sm">Nenhum pagamento.</p>
              ) : (
                <ul className="divide-y divide-separator">
                  {pagamentos.map((pg) => (
                    <li key={pg.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="mono text-sm">{formatarCentavos(pg.centavos)}</p>
                        <p className="text-muted text-xs">
                          {rotuloMetodo(pg.metodo)} · {formatarDataHora(pg.criadoEm)}
                        </p>
                      </div>
                      <ChipStatusPagamento status={pg.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </Secao>
        </aside>
      </div>
    </div>
  );
}

function ListaPedidos({
  pedidos,
}: {
  pedidos: { id: string; produto: string; status: string; estornadoEm: Date | null; vendaCentavos: number; criadoEm: Date }[];
}) {
  return (
    <ul className="divide-y divide-separator">
      {pedidos.map((p) => (
        <li key={p.id} className="py-2 space-y-1">
          <div className="flex justify-between gap-2 text-sm">
            <NextLink href={`/admin/pedidos/${p.id}`} className="hover:underline truncate">
              {nomeServico(p.produto)} <span className="mono text-xs text-muted">#{p.id.slice(-8)}</span>
            </NextLink>
            <span className="mono shrink-0">{formatarCentavos(p.vendaCentavos)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <ChipStatusPedido status={p.status} estornado={Boolean(p.estornadoEm)} />
            <span>{formatarDataHora(p.criadoEm)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
