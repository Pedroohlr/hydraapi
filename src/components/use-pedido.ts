"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "@heroui/react";
import { executarAcao } from "@/app/(cliente)/app/actions";
import { normalizarPedido, type PedidoCliente } from "@/components/pedido-cliente";
import {
  INFO_SERVIDOR,
  VALIDADE_NUMERO_MS,
  ehServidor,
  nomeServico,
  pedidoAtivoLocal,
  pedidoEmCurso,
} from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

export type AcaoPedido = "finish" | "cancel" | "ban" | "resend";

const AVISO_SUCESSO: Record<AcaoPedido, string> = {
  finish: "Pedido concluído",
  cancel: "Pedido cancelado — o valor volta para o seu saldo",
  ban: "Número devolvido",
  resend: "Pedimos outro SMS. Ele aparece aqui assim que chegar.",
};

type Permissao = "indisponivel" | "default" | "granted" | "denied";

/**
 * Estado vivo de um pedido de número: polling, relógio, ações e avisos.
 * Compartilhado pela tela do pedido e pelo cartão da visão geral.
 *
 * - Polling com `setTimeout` encadeado (nunca duas consultas ao mesmo tempo),
 *   pausado com a aba oculta e retomado na volta; para quando o pedido encerra.
 * - O relógio parte do `agora` do servidor (sem `Date.now()` no estado
 *   inicial — o HTML do servidor e o do navegador batem) e corrige a
 *   diferença de relógio com o `agora` de cada resposta.
 */
export function usePedido(
  inicial: PedidoCliente,
  { agoraServidor, intervaloMs = 4500 }: { agoraServidor: string; intervaloMs?: number },
) {
  const router = useRouter();
  const pathname = usePathname();
  const [pedido, setPedido] = useState(inicial);
  const [erroPoll, setErroPoll] = useState<string | null>(null);
  const [acaoEmCurso, setAcaoEmCurso] = useState<AcaoPedido | null>(null);
  const [agora, setAgora] = useState(() => new Date(agoraServidor).getTime());
  const [permissao, setPermissao] = useState<Permissao>("indisponivel");
  const desvioRef = useRef(0); // relógio do servidor − relógio do navegador

  const emCurso = pedidoEmCurso(pedido.status) && !pedido.estornado;
  const ativo = pedidoAtivoLocal(pedido.status) && !pedido.estornado;
  const mensagens = pedido.mensagens;
  const ultima = mensagens.at(-1) ?? null;
  const codigo = [...mensagens].reverse().find((m) => m.code)?.code ?? null;
  const recebeuSms = mensagens.length > 0;

  /* ---------------------------------------------------------- consulta */

  const pedidoRef = useRef(pedido);
  useEffect(() => {
    pedidoRef.current = pedido;
  }, [pedido]);

  /** Uma consulta. Devolve quanto esperar até a próxima (ou null para parar). */
  const consultar = useCallback(async (): Promise<number | null> => {
    try {
      const resposta = await fetch(`/api/app/pedidos/${pedidoRef.current.id}`, {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      if (resposta.status === 401) {
        router.replace(`/entrar?voltar=${encodeURIComponent(pathname)}`);
        return null;
      }
      if (resposta.status === 404) {
        setErroPoll("Não encontramos este pedido. Atualize a página.");
        return null;
      }
      if (resposta.status === 429) {
        const espera = Number(resposta.headers.get("retry-after"));
        return Number.isFinite(espera) && espera > 0 ? espera * 1000 : intervaloMs * 2;
      }
      if (!resposta.ok) {
        setErroPoll("Instabilidade momentânea. Continuamos tentando…");
        return intervaloMs * 2;
      }
      const dados: unknown = await resposta.json();
      const agoraResposta = (dados as { agora?: unknown })?.agora;
      if (typeof agoraResposta === "string") {
        const t = new Date(agoraResposta).getTime();
        if (Number.isFinite(t)) desvioRef.current = t - Date.now();
      }
      setErroPoll(null);
      setPedido((anterior) => normalizarPedido(dados, anterior));
      return intervaloMs;
    } catch {
      setErroPoll("Sem conexão. Tentando de novo…");
      return intervaloMs * 2;
    }
  }, [intervaloMs, pathname, router]);

  useEffect(() => {
    if (!emCurso) return;
    let parado = false;
    let emVoo = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const agendar = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(rodar, ms);
    };

    async function rodar() {
      timer = null;
      if (parado || emVoo) return;
      // Aba oculta: não agenda; a volta para a aba retoma na hora.
      if (document.visibilityState === "hidden") return;
      emVoo = true;
      const proxima = await consultar();
      emVoo = false;
      if (!parado && proxima !== null) agendar(proxima);
    }

    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible" && !timer && !emVoo) agendar(0);
    };

    agendar(intervaloMs);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => {
      parado = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [emCurso, consultar, intervaloMs]);

  /* ---------------------------------------------------------- relógio */

  useEffect(() => {
    if (!emCurso) return;
    const tick = () => setAgora(Date.now() + desvioRef.current);
    const primeiro = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(primeiro);
      clearInterval(timer);
    };
  }, [emCurso]);

  /* ---------------------------------------------------------- notificação */

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const t = setTimeout(() => setPermissao(Notification.permission as Permissao), 0);
    return () => clearTimeout(t);
  }, []);

  const pedirPermissao = useCallback(async () => {
    if (!("Notification" in window)) return;
    try {
      const resultado = await Notification.requestPermission();
      setPermissao(resultado as Permissao);
      if (resultado === "granted") {
        toast.success("Pronto! Avisamos quando o código chegar, mesmo com a aba em segundo plano.");
      } else if (resultado === "denied") {
        toast.warning("Notificações bloqueadas no navegador.", {
          description: "Você pode liberar nas configurações do site.",
        });
      }
    } catch {
      // Navegador sem suporte à versão com Promise: ignora.
    }
  }, []);

  /* ---------------------------------------------------------- avisos */

  const vistosRef = useRef(mensagens.length);
  useEffect(() => {
    if (mensagens.length > vistosRef.current) {
      const nova = mensagens.at(-1);
      toast.success(nova?.code ? `Código recebido: ${nova.code}` : "SMS recebido", {
        description: nova?.code ? undefined : (nova?.text ?? undefined),
      });
      if (
        permissao === "granted" &&
        document.visibilityState === "hidden" &&
        "Notification" in window
      ) {
        try {
          new Notification(`Código do ${nomeServico(pedido.produto)}`, {
            body: nova?.code ? `Seu código: ${nova.code}` : (nova?.text ?? "Chegou um SMS."),
            tag: `pedido-${pedido.id}`,
          });
        } catch {
          // Alguns navegadores móveis só notificam via service worker.
        }
      }
      router.refresh();
    }
    vistosRef.current = mensagens.length;
  }, [mensagens, permissao, pedido.id, pedido.produto, router]);

  const estornoVistoRef = useRef(pedido.estornado);
  useEffect(() => {
    if (pedido.estornado && !estornoVistoRef.current) {
      toast.success("Valor devolvido ao seu saldo", {
        description: `${formatarCentavos(pedido.vendaCentavos)} de volta na carteira.`,
      });
      router.refresh();
    }
    estornoVistoRef.current = pedido.estornado;
  }, [pedido.estornado, pedido.vendaCentavos, router]);

  /* ---------------------------------------------------------- ações */

  const agir = useCallback(
    async (acao: AcaoPedido) => {
      setAcaoEmCurso(acao);
      try {
        const resultado = await executarAcao(pedidoRef.current.id, acao);
        if (!resultado.ok) {
          toast.danger("Não deu para concluir a ação", { description: resultado.erro });
          return;
        }
        setPedido(resultado.pedido);
        toast.success(AVISO_SUCESSO[acao]);
        router.refresh();
      } catch {
        toast.danger("Não deu para concluir a ação", {
          description: "Verifique sua conexão e tente de novo.",
        });
      } finally {
        setAcaoEmCurso(null);
      }
    },
    [router],
  );

  /* ---------------------------------------------------------- derivados */

  const info = ehServidor(pedido.servidor) ? INFO_SERVIDOR[pedido.servidor] : INFO_SERVIDOR[1];
  const criadoEm = new Date(pedido.criadoEm).getTime();
  const expiraEm = pedido.expiraEm
    ? new Date(pedido.expiraEm).getTime()
    : criadoEm + VALIDADE_NUMERO_MS;
  const restanteMs = Math.max(0, expiraEm - agora);
  // Cancelar e "o app recusou" devolvem o número, e por isso respeitam a
  // mesma espera da rota. Depois que o SMS chega, recusar é aceito na hora.
  const faltaParaDevolverMs = Math.max(0, criadoEm + info.esperaCancelamentoMs - agora);
  const cancelaSozinhoEmMs =
    pedido.cancelarAutoEm && !recebeuSms ? Math.max(0, new Date(pedido.cancelarAutoEm).getTime() - agora) : null;

  return {
    pedido,
    ativo,
    emCurso,
    reservando: pedido.status === "CRIANDO" && !pedido.estornado,
    mensagens,
    ultima,
    codigo,
    recebeuSms,
    erroPoll,
    acaoEmCurso,
    ocupado: acaoEmCurso !== null,
    agir,
    restanteMs,
    faltaParaDevolverMs,
    cancelaSozinhoEmMs,
    podeConcluir: ativo && recebeuSms,
    podePedirOutro: ativo && recebeuSms,
    podeCancelar: ativo && !recebeuSms && faltaParaDevolverMs === 0,
    podeRecusar: ativo && (recebeuSms || faltaParaDevolverMs === 0),
    notificacao: { permissao, pedir: pedirPermissao },
  };
}

/** "mm:ss" para o contador de validade. */
export function formatarRestante(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
