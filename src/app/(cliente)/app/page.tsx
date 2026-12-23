import NextLink from "next/link";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, CartaoMetrica, Vazio } from "@/components/ui";
import { CartaoPedidoAtivo } from "@/components/cartao-pedido-ativo";
import type { PedidoCliente } from "@/components/acompanhar-pedido";
import { exigirUsuario, contaBloqueada } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos } from "@/lib/precos";
import type { Mensagem } from "@/lib/meusms";
import {
  formatarDataHora,
  formatarTelefone,
  iconeServico,
  infoStatusLocal,
  nomeServico,
} from "@/lib/dominio";

export default async function VisaoGeralCliente() {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);

  const [ativos, recentes, totalPedidos, comCodigo] = await Promise.all([
    prisma.pedido.findMany({
      where: {
        usuarioId: usuario.id,
        tipo: "NUMERO_VIRTUAL",
        status: { in: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] },
      },
      orderBy: { criadoEm: "desc" },
    }),
    prisma.pedido.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { criadoEm: "desc" },
      take: 8,
    }),
    prisma.pedido.count({ where: { usuarioId: usuario.id } }),
    prisma.pedido.count({ where: { usuarioId: usuario.id, recebeuSms: true } }),
  ]);

  const taxa = totalPedidos > 0 ? Math.round((comCodigo / totalPedidos) * 100) : null;

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo={`Olá, ${usuario.nome.split(" ")[0]}`}
        descricao="Seu saldo, os números ativos e os últimos pedidos."
        acoes={
          <NextLink className="button button--primary button--sm" href="/app/comprar">
            <Icon icon="lucide:plus" className="size-4" />
            Comprar número
          </NextLink>
        }
      />

      {bloqueio && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Conta suspensa</Alert.Title>
            <Alert.Description>{bloqueio}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {usuario.saldoCentavos === 0 && !bloqueio && (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Seu saldo está zerado</Alert.Title>
            <Alert.Description>
              Adicione crédito para comprar números. Você só paga pelos que recebem SMS.
            </Alert.Description>
          </Alert.Content>
          <NextLink className="button button--primary button--sm" href="/app/carteira">
            Adicionar saldo
          </NextLink>
        </Alert>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <CartaoMetrica
          icone="lucide:wallet"
          titulo="Saldo"
          valor={formatarCentavos(usuario.saldoCentavos)}
        />
        <CartaoMetrica
          icone="lucide:signal"
          titulo="Números ativos"
          valor={ativos.length}
          detalhe="Aguardando SMS"
        />
        <CartaoMetrica icone="lucide:inbox" titulo="Pedidos" valor={totalPedidos} />
        <CartaoMetrica
          icone="lucide:mail-check"
          titulo="Receberam código"
          valor={taxa === null ? "—" : `${taxa}%`}
          detalhe={`${comCodigo} de ${totalPedidos}`}
        />
      </div>

      {ativos.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-medium text-sm">Em andamento</h2>
          <div className="grid md:grid-cols-2 gap-4">
            {ativos.map((pedido) => (
              <CartaoPedidoAtivo
                key={pedido.id}
                inicial={
                  {
                    id: pedido.id,
                    produto: pedido.produto,
                    // Sempre não-nulo: a query acima já filtra por NUMERO_VIRTUAL.
                    servidor: pedido.servidor!,
                    pais: pedido.pais,
                    operadora: pedido.operadora,
                    telefone: pedido.telefone,
                    vendaCentavos: pedido.vendaCentavos,
                    status: pedido.status,
                    mensagens: pedido.mensagens as unknown as Mensagem[],
                    recebeuSms: pedido.recebeuSms,
                    estornado: pedido.estornadoEm !== null,
                    expiraEm: pedido.expiraEm?.toISOString() ?? null,
                    criadoEm: pedido.criadoEm.toISOString(),
                  } satisfies PedidoCliente
                }
              />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-sm">Últimos pedidos</h2>
          <NextLink href="/app/pedidos" className="text-sm text-muted hover:text-foreground">
            Ver todos
          </NextLink>
        </div>

        {recentes.length === 0 ? (
          <Card className="p-4">
            <Vazio
              icone="lucide:inbox"
              texto="Nenhum pedido ainda. Comece comprando um número."
            />
          </Card>
        ) : (
          <Card className="divide-y divide-separator p-0 overflow-hidden">
            {recentes.map((pedido) => {
              const status = infoStatusLocal(pedido.status);
              const mensagens = pedido.mensagens as unknown as Mensagem[];
              const codigo = mensagens?.at(-1)?.code || null;
              // "Devolvido" diz mais que "Não concluído" para quem teve o
              // dinheiro de volta — que é o caso de todo pedido estornado.
              const devolvido = pedido.estornadoEm !== null;
              return (
                <NextLink
                  key={pedido.id}
                  href={`/app/pedidos/${pedido.id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-surface-hover transition-colors"
                >
                  <div className="size-8 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                    <Icon icon={iconeServico(pedido.produto)} className="size-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {nomeServico(pedido.produto)}
                    </p>
                    <p className="mono text-xs text-muted">
                      {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                    </p>
                  </div>
                  {codigo && (
                    <span className="mono text-sm text-success hidden md:block">{codigo}</span>
                  )}
                  <span className="text-xs text-muted hidden lg:block">
                    {formatarDataHora(pedido.criadoEm.toISOString())}
                  </span>
                  <span className="mono text-sm">{formatarCentavos(pedido.vendaCentavos)}</span>
                  <Chip
                    size="sm"
                    color={devolvido ? "success" : status.cor}
                    variant="soft"
                  >
                    {devolvido ? "Devolvido" : status.rotulo}
                  </Chip>
                </NextLink>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
}
