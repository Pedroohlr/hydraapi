import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { ChipStatusPedido, LinkVoltar, Secao, Tabela, VazioAdmin } from "@/components/admin/ui";
import { ModalMotivo } from "@/components/admin/modal-motivo";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos, formatarDataHora, formatarDuracao, formatarPct } from "@/lib/formato";
import { formatarTelefone, nomeServico, paisPorCodigo } from "@/lib/dominio";
import { rotuloMotivoEstorno } from "@/lib/metricas";
import { estornarPedidoManual } from "../../actions";

export const metadata = { title: "Pedido — Admin" };

type MensagemSms = { code?: string | null; text?: string | null; sender?: string | null; received_at?: string | null };

function lerMensagens(valor: unknown): MensagemSms[] {
  return Array.isArray(valor) ? (valor.filter((m) => m && typeof m === "object") as MensagemSms[]) : [];
}

export default async function PedidoAdminPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAdmin();
  const { id } = await params;

  const pedido = await prisma.pedido.findUnique({
    where: { id },
    include: {
      usuario: { select: { id: true, nome: true, email: true, saldoCentavos: true, bloqueadoEm: true } },
      lancamentos: { orderBy: { criadoEm: "asc" }, take: 50 },
    },
  });
  if (!pedido) notFound();

  const auditoria = await prisma.auditoriaAdmin.findMany({
    where: { alvoTipo: "pedido", alvoId: pedido.id },
    orderBy: { criadoEm: "desc" },
    take: 20,
  });
  const autores = auditoria.length
    ? await prisma.usuario.findMany({
        where: { id: { in: [...new Set(auditoria.map((a) => a.autorId))] } },
        select: { id: true, nome: true },
      })
    : [];
  const nomeAutor = new Map(autores.map((a) => [a.id, a.nome]));

  const mensagens = lerMensagens(pedido.mensagens);
  const valida = !pedido.estornadoEm && pedido.status !== "CRIANDO" && pedido.status !== "FALHOU";
  const margem = pedido.vendaCentavos - pedido.custoCentavos;
  const podeEstornar = !pedido.estornadoEm && pedido.vendaCentavos > 0;

  const eventos: { quando: Date; titulo: string; detalhe?: string; icone: string }[] = [
    { quando: pedido.criadoEm, titulo: "Pedido criado", detalhe: `Origem: ${pedido.origem === "api" ? "API" : "painel"}`, icone: "lucide:shopping-cart" },
  ];
  if (pedido.smsRecebidoEm) {
    eventos.push({
      quando: pedido.smsRecebidoEm,
      titulo: "Primeiro SMS recebido",
      detalhe: `após ${formatarDuracao(pedido.smsRecebidoEm.getTime() - pedido.criadoEm.getTime())}`,
      icone: "lucide:mail-check",
    });
  }
  for (const m of mensagens) {
    if (!m.received_at) continue;
    const d = new Date(m.received_at);
    if (Number.isNaN(d.getTime())) continue;
    eventos.push({ quando: d, titulo: "SMS", detalhe: m.sender ?? undefined, icone: "lucide:message-circle" });
  }
  if (pedido.estornadoEm) {
    eventos.push({
      quando: pedido.estornadoEm,
      titulo: "Valor devolvido",
      detalhe: rotuloMotivoEstorno(pedido.motivoEstorno),
      icone: "lucide:undo-2",
    });
  }
  if (pedido.sincronizadoEm) {
    eventos.push({ quando: pedido.sincronizadoEm, titulo: "Última sincronização com o fornecedor", icone: "lucide:refresh-cw" });
  }
  for (const a of auditoria) {
    eventos.push({ quando: a.criadoEm, titulo: `Admin: ${a.acao}`, detalhe: nomeAutor.get(a.autorId) ?? a.autorId, icone: "lucide:shield" });
  }
  eventos.sort((a, b) => a.quando.getTime() - b.quando.getTime());

  return (
    <div className="space-y-6">
      <LinkVoltar href="/admin/pedidos" rotulo="Pedidos" />

      <Cabecalho
        titulo={`${nomeServico(pedido.produto)} · #${pedido.id.slice(-8)}`}
        descricao={`Criado em ${formatarDataHora(pedido.criadoEm)}`}
        acoes={
          podeEstornar ? (
            <ModalMotivo
              acao={estornarPedidoManual}
              camposOcultos={{ pedidoId: pedido.id }}
              rotuloBotao="Estornar manualmente"
              iconeBotao="lucide:undo-2"
              titulo="Estornar pedido"
              descricao={
                <>
                  Devolve {formatarCentavos(pedido.vendaCentavos)} para a carteira de {pedido.usuario.nome}.
                  O pedido sai das vendas válidas. Não dá para desfazer (só com ajuste de saldo).
                </>
              }
              rotuloMotivo="Motivo do estorno"
              ajudaMotivo="Aparece no extrato do cliente e na auditoria."
              placeholder="Ex.: código chegou inválido, confirmado com o cliente no chamado #…"
              confirmar="Estornar"
              max={200}
            />
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2 items-center">
        <ChipStatusPedido status={pedido.status} estornado={Boolean(pedido.estornadoEm)} />
        <Chip size="sm" variant="soft">{pedido.tipo === "NUMERO_VIRTUAL" ? "Número (SMS)" : "Proxy"}</Chip>
        {pedido.servidor !== null && <Chip size="sm" variant="soft">Servidor {pedido.servidor}</Chip>}
        <Chip size="sm" variant="soft">{pedido.origem === "api" ? "Via API" : "Via painel"}</Chip>
        {pedido.recebeuSms && <Chip size="sm" variant="soft" color="success">SMS recebido</Chip>}
      </div>

      {pedido.estornadoEm && (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Valor devolvido em {formatarDataHora(pedido.estornadoEm)}</Alert.Title>
            <Alert.Description>Motivo: {rotuloMotivoEstorno(pedido.motivoEstorno)}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {pedido.erroCodigo && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Erro registrado: {pedido.erroCodigo}</Alert.Title>
            {pedido.falhasNaoEncontrado > 0 && (
              <Alert.Description>
                O fornecedor respondeu &quot;não encontrado&quot; {pedido.falhasNaoEncontrado} vez(es) seguidas.
              </Alert.Description>
            )}
          </Alert.Content>
        </Alert>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-4 space-y-3">
          <p className="font-medium text-sm">Cliente</p>
          <NextLink href={`/admin/usuarios/${pedido.usuario.id}`} className="block hover:underline">
            {pedido.usuario.nome}
          </NextLink>
          <p className="text-muted text-xs break-all">{pedido.usuario.email}</p>
          <p className="text-sm">
            Saldo atual: <span className="mono">{formatarCentavos(pedido.usuario.saldoCentavos)}</span>
          </p>
          {pedido.usuario.bloqueadoEm && <Chip size="sm" color="danger" variant="soft">conta suspensa</Chip>}
          <NextLink href={`/admin/pedidos?q=${encodeURIComponent(pedido.usuario.email)}`} className="text-xs text-muted hover:text-foreground block">
            Outros pedidos deste cliente
          </NextLink>
        </Card>

        <Card className="p-4 space-y-2">
          <p className="font-medium text-sm">Valores</p>
          <Linha rotulo="Venda" valor={formatarCentavos(pedido.vendaCentavos)} />
          <Linha rotulo="Custo no fornecedor" valor={formatarCentavos(pedido.custoCentavos)} />
          <Linha
            rotulo="Margem"
            valor={
              valida ? (
                <span className={margem < 0 ? "text-danger" : "text-success"}>
                  {formatarCentavos(margem)}
                  {pedido.vendaCentavos > 0 && ` (${formatarPct((margem / pedido.vendaCentavos) * 100)})`}
                </span>
              ) : (
                <span className="text-muted">não conta (pedido não é venda válida)</span>
              )
            }
          />
          {pedido.quantidade !== 1 && <Linha rotulo="Quantidade" valor={pedido.quantidade} />}
        </Card>

        <Card className="p-4 space-y-2">
          <p className="font-medium text-sm">Número</p>
          <Linha rotulo="Telefone" valor={pedido.telefone ? formatarTelefone(pedido.telefone) : "—"} />
          <Linha rotulo="País" valor={paisPorCodigo(pedido.pais).nome} />
          {pedido.operadora && <Linha rotulo="Operadora" valor={pedido.operadora} />}
          {pedido.ddd !== null && <Linha rotulo="DDD" valor={pedido.ddd} />}
          <Linha rotulo="Id no fornecedor" valor={pedido.meusmsId ?? "—"} />
          <Linha rotulo="Expira em" valor={pedido.expiraEm ? formatarDataHora(pedido.expiraEm) : "—"} />
          <Linha rotulo="Id interno" valor={<span className="break-all">{pedido.id}</span>} />
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Secao titulo="Linha do tempo">
          <Card className="p-4">
            <ol className="space-y-3">
              {eventos.map((ev, i) => (
                <li key={i} className="flex gap-3">
                  <Icon icon={ev.icone} className="size-4 mt-0.5 text-muted shrink-0" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm">{ev.titulo}</p>
                    <p className="text-muted text-xs">
                      {formatarDataHora(ev.quando)}
                      {ev.detalhe ? ` · ${ev.detalhe}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </Secao>

        <Secao titulo={`Mensagens recebidas (${mensagens.length})`}>
          <Card className="p-4">
            {mensagens.length === 0 ? (
              <VazioAdmin icone="lucide:message-circle" texto="Nenhum SMS recebido." />
            ) : (
              <ul className="space-y-3">
                {mensagens.map((m, i) => (
                  <li key={i} className="rounded-lg bg-surface-secondary p-3 space-y-1">
                    {m.code && <p className="mono text-lg font-semibold">{m.code}</p>}
                    {m.text && <p className="text-sm whitespace-pre-wrap break-words">{m.text}</p>}
                    <p className="text-muted text-xs">
                      {m.sender ?? "remetente desconhecido"}
                      {m.received_at ? ` · ${formatarDataHora(m.received_at)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Secao>
      </div>

      <Secao titulo="Lançamentos ligados a este pedido">
        <Card className="p-4">
          {pedido.lancamentos.length === 0 ? (
            <VazioAdmin icone="lucide:scroll-text" texto="Nenhum lançamento." />
          ) : (
            <Tabela rotulo="Lançamentos do pedido">
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Descrição</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Saldo depois</th>
                </tr>
              </thead>
              <tbody>
                {pedido.lancamentos.map((l) => (
                  <tr key={l.id}>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(l.criadoEm)}</td>
                    <td>
                      <Chip size="sm" variant="soft">{l.tipo}</Chip>
                    </td>
                    <td>
                      {l.descricao}
                      {l.autorId && <span className="block text-muted text-xs">feito por admin</span>}
                    </td>
                    <td className={`mono whitespace-nowrap ${l.centavos > 0 ? "text-success" : ""}`}>
                      {l.centavos > 0 ? "+" : "−"}
                      {formatarCentavos(Math.abs(l.centavos))}
                    </td>
                    <td className="mono text-xs text-muted whitespace-nowrap">{formatarCentavos(l.saldoDepoisCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </Card>
      </Secao>
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted shrink-0">{rotulo}</span>
      <span className="mono text-right min-w-0">{valor}</span>
    </div>
  );
}
