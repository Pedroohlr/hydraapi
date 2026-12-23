"use client";

import { startTransition, useActionState, useState } from "react";
import NextLink from "next/link";
import {
  Alert,
  Button,
  Description,
  Input,
  Label,
  ListBox,
  Select,
  TextArea,
  TextField,
} from "@heroui/react";
import { Icon } from "@iconify/react";
import { criarTicketAction, type ResultadoTicket } from "@/app/(cliente)/app/actions";
import { CATEGORIAS_SUPORTE, referencia, textoDevolucao } from "@/lib/dominio";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";

export type PedidoParaTicket = {
  id: string;
  servico: string;
  telefone: string | null;
  vendaCentavos: number;
  criadoEm: string;
  emCurso: boolean;
  estornadoEm: string | null;
  motivoEstorno: string | null;
  recebeuSms: boolean;
};

const LIMITE_MENSAGEM = 4000;

export function FormNovoTicket({
  pedidos,
  pedidoInicial,
  categoriaInicial,
}: {
  pedidos: PedidoParaTicket[];
  pedidoInicial?: string;
  categoriaInicial?: string;
}) {
  const [estado, enviar, enviando] = useActionState<ResultadoTicket, FormData>(
    criarTicketAction,
    undefined,
  );
  // Tudo controlado: em erro nada se perde (o form não é resetado).
  const [categoria, setCategoria] = useState<string>(
    CATEGORIAS_SUPORTE.some((c) => c.id === categoriaInicial) ? categoriaInicial! : "",
  );
  const [pedidoId, setPedidoId] = useState<string>(
    pedidos.some((p) => p.id === pedidoInicial) ? pedidoInicial! : "",
  );
  const [assunto, setAssunto] = useState("");
  const [mensagem, setMensagem] = useState("");

  const pedido = pedidos.find((p) => p.id === pedidoId) ?? null;
  const erro = estado && "erro" in estado ? estado.erro : null;
  const perguntaSms = categoria === "sms";

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
      <input type="hidden" name="categoria" value={categoria} />
      <input type="hidden" name="pedidoId" value={pedidoId} />

      {/* Categoria */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium mb-2">Do que se trata?</legend>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CATEGORIAS_SUPORTE.map((c) => {
            const selecionada = c.id === categoria;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={selecionada}
                onClick={() => setCategoria(c.id)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                  selecionada
                    ? "border-accent bg-accent/10 text-foreground"
                    : "border-border text-muted hover:text-foreground hover:bg-surface"
                }`}
              >
                <Icon icon={c.icone} className={`size-4 shrink-0 ${selecionada ? "text-accent" : ""}`} aria-hidden />
                {c.rotulo}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Pedido */}
      {pedidos.length > 0 && (
        <Select
          fullWidth
          placeholder="Nenhum pedido específico"
          value={pedidoId || null}
          onChange={(v) => setPedidoId(v ? String(v) : "")}
          onClear={() => setPedidoId("")}
        >
          <Label>Pedido relacionado (opcional)</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.ClearButton />
            <Select.Indicator />
          </Select.Trigger>
          <Description>Ajuda a gente a resolver mais rápido.</Description>
          <Select.Popover>
            <ListBox>
              {pedidos.map((p) => (
                <ListBox.Item
                  key={p.id}
                  id={p.id}
                  textValue={`${p.servico} ${referencia(p.id)}`}
                >
                  <Label>
                    {p.servico} · {referencia(p.id)}
                  </Label>
                  <Description>
                    {formatarDataHora(p.criadoEm)} · {formatarCentavos(p.vendaCentavos)}
                    {p.estornadoEm ? " · devolvido" : ""}
                  </Description>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      )}

      {/* Antes de escrever: o caso mais comum já se resolve sozinho. */}
      {perguntaSms && pedido?.estornadoEm && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Esse pedido já foi devolvido</Alert.Title>
            <Alert.Description>
              {textoDevolucao(pedido.motivoEstorno)} {formatarCentavos(pedido.vendaCentavos)} voltaram
              para o seu saldo em {formatarDataHora(pedido.estornadoEm)}. Não é preciso abrir
              chamado — mas, se ainda tiver dúvida, pode enviar abaixo.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {perguntaSms && pedido && !pedido.estornadoEm && pedido.emCurso && (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Esse número ainda está ativo</Alert.Title>
            <Alert.Description>
              O SMS ainda pode chegar. Se não chegar dentro da validade, o valor volta sozinho
              para o seu saldo.{" "}
              <NextLink href={`/app/pedidos/${pedido.id}`} className="underline underline-offset-2">
                Abrir o pedido
              </NextLink>
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {perguntaSms && !pedido && (
        <p className="text-muted text-sm flex items-start gap-2">
          <Icon icon="lucide:circle-help" className="size-4 shrink-0 mt-0.5" aria-hidden />
          Quando o SMS não chega, o valor volta automaticamente para o seu saldo. Escolha o pedido
          acima para conferirmos a situação.
        </p>
      )}

      <TextField name="assunto" isRequired fullWidth value={assunto} onChange={setAssunto} maxLength={80}>
        <Label>Assunto</Label>
        <Input placeholder="Resuma em poucas palavras" />
      </TextField>

      <TextField
        name="mensagem"
        isRequired
        fullWidth
        value={mensagem}
        onChange={setMensagem}
        maxLength={LIMITE_MENSAGEM}
      >
        <Label>Mensagem</Label>
        <TextArea
          placeholder="Conte o que aconteceu: o que você tentou fazer, o que apareceu na tela, horário aproximado…"
          rows={6}
        />
        <Description>
          <span className="mono">
            {mensagem.length.toLocaleString("pt-BR")}/{LIMITE_MENSAGEM.toLocaleString("pt-BR")}
          </span>
        </Description>
      </TextField>

      {erro && !enviando && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Não deu para abrir o chamado</Alert.Title>
            <Alert.Description>{erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
        <NextLink href="/app/suporte" className="button button--ghost">
          Cancelar
        </NextLink>
        <Button type="submit" variant="primary" isPending={enviando} isDisabled={!categoria}>
          <Icon icon="lucide:send" className="size-4" aria-hidden />
          {enviando ? "Enviando…" : "Abrir chamado"}
        </Button>
      </div>
    </form>
  );
}
