"use client";

import NextLink from "next/link";
import { Button, Card, Separator, Spinner } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoCopiar, TextoCopiavel } from "@/components/copiar";
import { Confirmar } from "@/components/confirmar";
import { ChipPedido } from "@/components/ui";
import { usePedido, formatarRestante } from "@/components/use-pedido";
import type { PedidoCliente } from "@/components/pedido-cliente";
import { formatarTelefone, iconeServico, nomeServico, textoDevolucao } from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

/**
 * Cartão de número em andamento na visão geral: pegar o código e encerrar
 * sem precisar abrir o pedido. Polling um pouco mais espaçado que o da tela
 * de detalhe, porque pode haver vários cartões.
 */
export function CartaoPedidoAtivo({
  inicial,
  agoraServidor,
}: {
  inicial: PedidoCliente;
  agoraServidor: string;
}) {
  const p = usePedido(inicial, { agoraServidor, intervaloMs: 5000 });
  const { pedido } = p;
  const segundos = Math.ceil(p.faltaParaDevolverMs / 1000);

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
            <Icon icon={iconeServico(pedido.produto)} className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="font-medium text-sm truncate">{nomeServico(pedido.produto)}</p>
            <p className="text-muted text-xs" suppressHydrationWarning>
              <span className="mono">{formatarCentavos(pedido.vendaCentavos)}</span>
              {p.ativo && p.restanteMs > 0 && (
                <>
                  {" · "}
                  <span className={p.restanteMs < 2 * 60 * 1000 ? "text-warning" : ""}>
                    {formatarRestante(p.restanteMs)} restantes
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
        <ChipPedido status={pedido.status} estornado={pedido.estornado} />
      </div>

      {pedido.telefone ? (
        <TextoCopiavel
          texto={pedido.telefone.replace(/\D/g, "")}
          exibir={formatarTelefone(pedido.telefone)}
          className="text-base -ml-2 self-start"
        />
      ) : null}

      <div aria-live="polite" aria-atomic="true">
        {p.codigo ? (
          <div className="rounded-xl border border-success/30 bg-success/10 px-3 py-2.5 flex items-center justify-between gap-3">
            <span className="mono text-3xl font-semibold tracking-[0.18em] text-success break-all">
              {p.codigo}
            </span>
            <BotaoCopiar texto={p.codigo} rotulo="Copiar código" variant="secondary" />
          </div>
        ) : p.recebeuSms && p.ultima?.text ? (
          <div className="rounded-xl bg-surface-secondary px-3 py-2.5 flex items-start justify-between gap-2">
            <p className="text-sm break-words">{p.ultima.text}</p>
            <BotaoCopiar texto={p.ultima.text} rotulo="Copiar mensagem" />
          </div>
        ) : p.emCurso ? (
          <div className="flex items-center gap-2 text-muted text-xs">
            <Spinner size="sm" />
            {p.reservando ? "Reservando seu número…" : "Aguardando o SMS…"}
          </div>
        ) : pedido.estornado ? (
          <p className="text-muted text-xs">
            {textoDevolucao(pedido.motivoEstorno)} O valor voltou para o seu saldo.
          </p>
        ) : null}
      </div>

      <Separator />

      <div className="flex flex-wrap items-center gap-2">
        {p.podeConcluir && (
          <Button
            size="sm"
            variant="primary"
            isPending={p.acaoEmCurso === "finish"}
            isDisabled={p.ocupado}
            onPress={() => p.agir("finish")}
          >
            <Icon icon="lucide:check" className="size-4" />
            Concluir
          </Button>
        )}

        {p.ativo && !p.recebeuSms && (
          <Confirmar
            titulo="Cancelar este pedido?"
            texto={`O número é devolvido e ${formatarCentavos(pedido.vendaCentavos)} voltam para o seu saldo na hora.`}
            rotulo="Cancelar pedido"
            aoConfirmar={() => p.agir("cancel")}
          >
            <Button
              size="sm"
              variant="secondary"
              isPending={p.acaoEmCurso === "cancel"}
              isDisabled={p.ocupado || !p.podeCancelar}
            >
              <Icon icon="lucide:x" className="size-4" />
              {p.podeCancelar ? "Cancelar" : `Cancelar em ${segundos}s`}
            </Button>
          </Confirmar>
        )}

        <NextLink
          href={`/app/pedidos/${pedido.id}`}
          className="button button--ghost button--sm ml-auto"
        >
          {p.ativo ? "Mais opções" : "Abrir pedido"}
          <Icon icon="lucide:arrow-right" className="size-4" aria-hidden />
        </NextLink>
      </div>
    </Card>
  );
}
