"use client";

import { useActionState, useEffect, useRef } from "react";
import { Alert, Button, Description, Input, Label, TextArea, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import {
  atualizarIncidenteAction,
  criarIncidenteAction,
  type ResultadoIncidente,
} from "@/app/(admin)/admin/status/actions";

export type OpcaoStatus = { valor: string; rotulo: string };
export type OpcaoComponente = { id: string; nome: string };

/** Toast uma vez por resultado novo (useActionState devolve o mesmo objeto em re-renders). */
function useAvisoResultado(estado: ResultadoIncidente, aoSucesso?: () => void) {
  const ultimo = useRef<ResultadoIncidente>(undefined);
  useEffect(() => {
    if (!estado || estado === ultimo.current) return;
    ultimo.current = estado;
    if (estado.ok) {
      toast.success(estado.mensagem);
      aoSucesso?.();
    }
  }, [estado, aoSucesso]);
}

function ErroForm({ estado }: { estado: ResultadoIncidente }) {
  if (!estado || estado.ok) return null;
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Description>{estado.erro}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

function SelectStatus({ opcoes, valor }: { opcoes: OpcaoStatus[]; valor?: string }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-sm font-medium">Status</span>
      <select name="status" defaultValue={valor ?? opcoes[0]?.valor} className="input w-full" required>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Novo incidente: título, mensagem pública, serviços afetados e status inicial. */
export function FormNovoIncidente({
  componentes,
  status,
}: {
  componentes: OpcaoComponente[];
  status: OpcaoStatus[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [estado, acao, enviando] = useActionState<ResultadoIncidente, FormData>(criarIncidenteAction, undefined);
  useAvisoResultado(estado, () => formRef.current?.reset());

  return (
    <form ref={formRef} action={acao} className="space-y-4">
      <TextField name="titulo" isRequired fullWidth maxLength={120}>
        <Label>Título</Label>
        <Input placeholder="Atraso no recebimento de SMS" />
      </TextField>
      <TextField name="mensagem" isRequired fullWidth maxLength={4000}>
        <Label>Mensagem pública</Label>
        <TextArea rows={4} placeholder="Alguns códigos estão chegando com atraso. Pedidos sem SMS continuam sendo reembolsados automaticamente." />
        <Description>Aparece em /status. Não cite fornecedores nem detalhes internos.</Description>
      </TextField>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Serviços afetados</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {componentes.map((c) => (
            <label key={c.id} className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
              <input type="checkbox" name="componentes" value={c.id} className="size-4 accent-[var(--accent)]" />
              {c.nome}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="max-w-xs">
        <SelectStatus opcoes={status} />
      </div>
      <ErroForm estado={estado} />
      <Button type="submit" variant="primary" isPending={enviando}>
        <Icon icon="lucide:send" className="size-4" aria-hidden />
        {enviando ? "Publicando…" : "Publicar incidente"}
      </Button>
    </form>
  );
}

/** Atualização de um incidente aberto: novo status e, se quiser, nova mensagem. */
export function FormAtualizarIncidente({
  id,
  statusAtual,
  mensagemAtual,
  status,
}: {
  id: string;
  statusAtual: string;
  mensagemAtual: string;
  status: OpcaoStatus[];
}) {
  const [estado, acao, enviando] = useActionState<ResultadoIncidente, FormData>(atualizarIncidenteAction, undefined);
  useAvisoResultado(estado);

  return (
    <form action={acao} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <TextField name="mensagem" fullWidth maxLength={4000} defaultValue={mensagemAtual}>
        <Label>Mensagem</Label>
        <TextArea rows={3} />
        <Description>Edite para contar a novidade, ou deixe como está e só troque o status.</Description>
      </TextField>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56">
          <SelectStatus opcoes={status} valor={statusAtual} />
        </div>
        <Button type="submit" variant="secondary" isPending={enviando}>
          <Icon icon="lucide:save" className="size-4" aria-hidden />
          {enviando ? "Salvando…" : "Publicar atualização"}
        </Button>
      </div>
      <ErroForm estado={estado} />
    </form>
  );
}
