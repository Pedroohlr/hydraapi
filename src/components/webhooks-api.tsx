"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button, Chip, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import {
  alternarWebhook,
  criarWebhook,
  excluirWebhook,
  reenviarEntrega,
  rotacionarSegredo,
  testarWebhook,
  type ResultadoWebhook,
} from "@/app/(cliente)/app/api/actions";
import { BotaoCopiar } from "@/components/copiar";
import { AlertaForm } from "@/components/conta-ui";

export type EntregaResumo = {
  id: string;
  tipo: string;
  status: "PENDENTE" | "ENTREGUE" | "FALHOU";
  tentativas: number;
  ultimoStatusHttp: number | null;
  ultimoErro: string | null;
  criadoEm: string;
};

export type EndpointResumo = {
  id: string;
  url: string;
  descricao: string | null;
  eventos: string[];
  modo: "LIVE" | "TESTE";
  ativo: boolean;
  falhasSeguidas: number;
  desativadoEm: string | null;
  entregas: EntregaResumo[];
};

type Resultado = { ok: true; mensagem: string } | { ok: false; erro: string };

function SegredoUmaVez({ segredo, aoFechar }: { segredo: string; aoFechar: () => void }) {
  return (
    <div className="rounded-2xl border-2 border-warning/60 bg-warning/5 p-4 space-y-3" role="region" aria-label="Segredo do webhook">
      <p className="font-medium text-sm">Guarde o segredo de assinatura agora</p>
      <p className="text-muted text-sm">
        Use-o para conferir o header <code className="mono text-xs">Hydra-Signature</code> de cada chamada. Ele não será
        exibido de novo; se perder, gere outro.
      </p>
      <div className="flex items-center gap-2 rounded-xl bg-surface p-2 pl-3">
        <code className="mono text-xs sm:text-sm break-all flex-1 select-all">{segredo}</code>
        <BotaoCopiar texto={segredo} rotulo="Copiar segredo" />
      </div>
      <div className="flex justify-end">
        <Button variant="primary" size="sm" onPress={aoFechar}>
          <Icon icon="lucide:check" className="size-4" />
          Já guardei
        </Button>
      </div>
    </div>
  );
}

export function FormNovoWebhook({ eventos, maximo, total }: { eventos: [string, string][]; maximo: number; total: number }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [estado, acao, enviando] = useActionState<ResultadoWebhook, FormData>(criarWebhook, undefined);
  const [fechado, setFechado] = useState<string | null>(null);
  const ultimo = useRef<ResultadoWebhook>(undefined);

  useEffect(() => {
    if (!estado || estado === ultimo.current) return;
    ultimo.current = estado;
    if (estado.ok) {
      toast.success(estado.mensagem);
      formRef.current?.reset();
    }
  }, [estado]);

  if (estado?.ok && estado.segredo && estado.id !== fechado) {
    return <SegredoUmaVez segredo={estado.segredo} aoFechar={() => setFechado(estado.id ?? "x")} />;
  }

  const noLimite = total >= maximo;
  return (
    <form ref={formRef} action={acao} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">
          <span className="font-medium">URL do seu servidor</span>
          <input name="url" type="url" required placeholder="https://seu-sistema.com/webhooks/hydra" className="input w-full mt-1" disabled={noLimite} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Ambiente</span>
          <select name="modo" className="input w-full mt-1" defaultValue="LIVE" disabled={noLimite}>
            <option value="LIVE">Produção</option>
            <option value="TESTE">Teste (sandbox)</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="font-medium">Descrição (opcional)</span>
        <input name="descricao" maxLength={80} placeholder="Ex.: servidor principal" className="input w-full mt-1" disabled={noLimite} />
      </label>
      <fieldset className="space-y-2" disabled={noLimite}>
        <legend className="text-sm font-medium mb-1">Eventos</legend>
        {eventos.map(([id, desc]) => (
          <label key={id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="eventos" value={id} defaultChecked className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span>
              <code className="mono text-xs">{id}</code>
              <span className="block text-xs text-muted">{desc}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {estado && !estado.ok && <AlertaForm>{estado.erro}</AlertaForm>}
      {noLimite && <p className="text-sm text-muted">Limite de {maximo} webhooks atingido.</p>}
      <Button type="submit" variant="primary" size="sm" isPending={enviando} isDisabled={noLimite}>
        <Icon icon="lucide:plus" className="size-4" />
        {enviando ? "Criando…" : "Adicionar webhook"}
      </Button>
    </form>
  );
}

const COR_ENTREGA = { ENTREGUE: "success", PENDENTE: "warning", FALHOU: "danger" } as const;
const ROTULO_ENTREGA = { ENTREGUE: "Entregue", PENDENTE: "Tentando de novo", FALHOU: "Falhou" } as const;

export function CartaoWebhook({ e }: { e: EndpointResumo }) {
  const [pendente, iniciar] = useTransition();
  const [segredo, setSegredo] = useState<string | null>(null);
  const router = useRouter();

  function rodar(fn: () => Promise<Resultado | ({ ok: true; mensagem: string; segredo: string })>) {
    iniciar(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          toast.success(r.mensagem);
          if ("segredo" in r) setSegredo(r.segredo);
        } else toast.danger(r.erro);
        router.refresh();
      } catch {
        toast.danger("Não foi possível concluir. Tente de novo.");
      }
    });
  }

  return (
    <li className="py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mono text-xs sm:text-sm break-all">{e.url}</p>
            <Chip size="sm" variant="soft" color={e.modo === "TESTE" ? "warning" : "default"}>
              {e.modo === "TESTE" ? "Teste" : "Produção"}
            </Chip>
            {!e.ativo && (
              <Chip size="sm" variant="soft" color="danger">
                {e.desativadoEm ? "Desativado por falhas" : "Pausado"}
              </Chip>
            )}
          </div>
          {e.descricao && <p className="text-xs text-muted">{e.descricao}</p>}
          <p className="text-xs text-muted">{e.eventos.join(" · ")}</p>
          {e.falhasSeguidas > 0 && e.ativo && (
            <p className="text-xs text-warning">{e.falhasSeguidas} falha(s) seguida(s) — confira se seu servidor responde 2xx.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 sm:shrink-0">
          <Button size="sm" variant="secondary" isPending={pendente} onPress={() => rodar(() => testarWebhook(e.id))}>
            <Icon icon="lucide:send" className="size-4" />
            Testar
          </Button>
          <Button size="sm" variant="ghost" isDisabled={pendente} onPress={() => rodar(() => alternarWebhook(e.id))}>
            {e.ativo ? "Pausar" : "Reativar"}
          </Button>
          <Button size="sm" variant="ghost" isDisabled={pendente} onPress={() => rodar(() => rotacionarSegredo(e.id))}>
            Novo segredo
          </Button>
          <Button
            size="sm"
            variant="danger-soft"
            isDisabled={pendente}
            onPress={() => {
              if (window.confirm("Apagar este webhook? As entregas pendentes serão descartadas.")) rodar(() => excluirWebhook(e.id));
            }}
          >
            <Icon icon="lucide:trash-2" className="size-4" />
          </Button>
        </div>
      </div>

      {segredo && <SegredoUmaVez segredo={segredo} aoFechar={() => setSegredo(null)} />}

      {e.entregas.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-muted select-none">Últimas entregas ({e.entregas.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {e.entregas.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <Chip size="sm" variant="soft" color={COR_ENTREGA[x.status]}>
                  {ROTULO_ENTREGA[x.status]}
                </Chip>
                <code className="mono">{x.tipo}</code>
                <span className="text-muted mono">{new Date(x.criadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                <span className="text-muted">
                  {x.ultimoStatusHttp ? `HTTP ${x.ultimoStatusHttp}` : x.ultimoErro ?? ""} · {x.tentativas} tentativa(s)
                </span>
                {x.status !== "ENTREGUE" && (
                  <button type="button" className="underline text-muted hover:text-foreground" onClick={() => rodar(() => reenviarEntrega(x.id))}>
                    reenviar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
