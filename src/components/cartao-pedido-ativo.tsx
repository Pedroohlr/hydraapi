"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, Chip, Separator, Spinner, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoCopiar, TextoCopiavel } from "@/components/copiar";
import { executarAcao } from "@/app/(cliente)/app/actions";
import type { AcaoCliente } from "@/lib/pedidos";
import type { PedidoCliente } from "@/components/acompanhar-pedido";
import {
  INFO_SERVIDOR,
  ehServidor,
  formatarTelefone,
  iconeServico,
  nomeServico,
} from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

/**
 * Card de número ativo na visão geral. Tem as mesmas ações da tela de
 * acompanhamento para o caso comum — pegar o código e encerrar — sem obrigar
 * a abrir o pedido.
 *
 * O polling aqui é mais lento (6s) que o da tela de detalhe: a visão geral
 * pode ter vários cards, e cada consulta vira uma chamada ao fornecedor.
 */
const INTERVALO_POLL_MS = 6000;

export function CartaoPedidoAtivo({ inicial }: { inicial: PedidoCliente }) {
  const router = useRouter();
  const [pedido, setPedido] = useState(inicial);
  const [acaoEmCurso, setAcaoEmCurso] = useState<AcaoCliente | null>(null);
  const [agora, setAgora] = useState(() => Date.now());

  const mensagens = pedido.mensagens ?? [];
  const ultima = mensagens.at(-1);
  const codigo = ultima?.code || null;
  const textoSms = ultima?.text || null;
  const recebeuSms = mensagens.length > 0;
  const ativo = pedido.status === "AGUARDANDO" || pedido.status === "RECEBIDO";

  const vistosRef = useRef(mensagens.length);

  const consultar = useCallback(async () => {
    try {
      const resposta = await fetch(`/api/app/pedidos/${pedido.id}`, { cache: "no-store" });
      if (!resposta.ok) return;
      setPedido((await resposta.json()) as PedidoCliente);
    } catch {
      // Sem rede: a próxima tentativa resolve, e a tela de detalhe mostra o erro.
    }
  }, [pedido.id]);

  useEffect(() => {
    if (!ativo) return;
    const timer = setInterval(consultar, INTERVALO_POLL_MS);
    return () => clearInterval(timer);
  }, [ativo, consultar]);

  useEffect(() => {
    if (!ativo) return;
    const timer = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ativo]);

  useEffect(() => {
    if (mensagens.length > vistosRef.current) {
      toast.success(codigo ? `Código recebido: ${codigo}` : "SMS recebido", {
        description: textoSms ?? undefined,
      });
      router.refresh();
    }
    vistosRef.current = mensagens.length;
  }, [mensagens.length, codigo, textoSms, router]);

  async function agir(acao: AcaoCliente) {
    setAcaoEmCurso(acao);
    const resultado = await executarAcao(pedido.id, acao);
    setAcaoEmCurso(null);

    if (!resultado.ok) {
      toast.danger("Não deu para concluir a ação", { description: resultado.erro });
      return;
    }

    toast.success(
      acao === "finish"
        ? "Pedido concluído"
        : acao === "cancel"
          ? "Cancelado — o valor volta para o seu saldo"
          : "Número devolvido",
    );
    await consultar();
    router.refresh();
  }

  const servidor = ehServidor(pedido.servidor) ? pedido.servidor : 1;
  const info = INFO_SERVIDOR[servidor];

  const criadoEm = new Date(pedido.criadoEm).getTime();
  const expiraEm = pedido.expiraEm ? new Date(pedido.expiraEm).getTime() : null;
  const restanteMs = expiraEm ? expiraEm - agora : null;
  const faltaParaDevolver = Math.max(0, criadoEm + info.esperaCancelamentoMs - agora);
  const segundosRestantes = Math.ceil(faltaParaDevolver / 1000);
  const podeCancelar = ativo && !recebeuSms && faltaParaDevolver === 0;
  const ocupado = acaoEmCurso !== null;

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
            <Icon icon={iconeServico(pedido.produto)} className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="font-medium text-sm truncate">{nomeServico(pedido.produto)}</p>
            <p className="text-muted text-xs">
              {formatarCentavos(pedido.vendaCentavos)}
              {restanteMs !== null && restanteMs > 0 && (
                <>
                  {" · "}
                  <span className={restanteMs < 2 * 60 * 1000 ? "text-warning" : ""}>
                    {formatarRestante(restanteMs)} restantes
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
        <Chip size="sm" color={codigo ? "success" : "warning"} variant="soft">
          {codigo ? "Código recebido" : "Aguardando SMS"}
        </Chip>
      </div>

      {pedido.telefone && (
        <TextoCopiavel
          texto={pedido.telefone.replace(/\D/g, "")}
          exibir={formatarTelefone(pedido.telefone)}
          className="text-base -ml-2 self-start"
        />
      )}

      {codigo ? (
        <div className="rounded-lg bg-surface-secondary px-3 py-2.5 flex items-center justify-between gap-3">
          <span className="mono text-2xl font-semibold tracking-widest text-success">
            {codigo}
          </span>
          <BotaoCopiar texto={codigo} rotulo="Copiar código" variant="secondary" />
        </div>
      ) : recebeuSms && textoSms ? (
        <div className="rounded-lg bg-surface-secondary px-3 py-2.5 flex items-start justify-between gap-2">
          <p className="text-sm">{textoSms}</p>
          <BotaoCopiar texto={textoSms} rotulo="Copiar mensagem" />
        </div>
      ) : (
        <div className="flex items-center gap-2 text-muted text-xs">
          <Spinner size="sm" />
          Aguardando o SMS…
        </div>
      )}

      <Separator />

      <div className="flex flex-wrap items-center gap-2">
        {recebeuSms && (
          <Button
            size="sm"
            variant="primary"
            isPending={acaoEmCurso === "finish"}
            isDisabled={ocupado}
            onPress={() => agir("finish")}
          >
            <Icon icon="lucide:check" className="size-4" />
            Concluir
          </Button>
        )}

        {!recebeuSms && (
          <Button
            size="sm"
            variant="secondary"
            isPending={acaoEmCurso === "cancel"}
            isDisabled={ocupado || !podeCancelar}
            onPress={() => agir("cancel")}
          >
            <Icon icon="lucide:x" className="size-4" />
            {podeCancelar ? "Cancelar" : `Cancelar em ${segundosRestantes}s`}
          </Button>
        )}

        <NextLink
          href={`/app/pedidos/${pedido.id}`}
          className="button button--ghost button--sm ml-auto"
        >
          Abrir pedido
          <Icon icon="lucide:arrow-right" className="size-4" />
        </NextLink>
      </div>
    </Card>
  );
}

function formatarRestante(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
