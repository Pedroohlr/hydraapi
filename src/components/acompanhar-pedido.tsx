"use client";

import NextLink from "next/link";
import { Alert, Button, Card, Separator, Spinner } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoCopiar, TextoCopiavel } from "@/components/copiar";
import { Confirmar } from "@/components/confirmar";
import { ChipPedido } from "@/components/ui";
import { usePedido, formatarRestante } from "@/components/use-pedido";
import type { PedidoCliente } from "@/components/pedido-cliente";
import {
  descreverPedido,
  formatarTelefone,
  iconeServico,
  nomeServico,
  paisPorCodigo,
  referencia,
  rotuloOperadora,
  rotuloServidor,
  textoDevolucao,
} from "@/lib/dominio";
import { formatarCentavos, formatarDataHora, formatarHora } from "@/lib/formato";

export type { PedidoCliente } from "@/components/pedido-cliente";

export function AcompanharPedido({
  inicial,
  agoraServidor,
}: {
  inicial: PedidoCliente;
  agoraServidor: string;
}) {
  const p = usePedido(inicial, { agoraServidor, intervaloMs: 4000 });
  const { pedido } = p;
  const estado = descreverPedido(pedido);
  const pais = paisPorCodigo(pedido.pais);
  const segundosParaDevolver = Math.ceil(p.faltaParaDevolverMs / 1000);

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 sm:gap-6 items-start">
      <Card className="p-4 sm:p-6 space-y-5">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-11 rounded-xl bg-surface-secondary flex items-center justify-center shrink-0">
              <Icon icon={iconeServico(pedido.produto)} className="size-6" aria-hidden />
            </div>
            <div className="min-w-0">
              <h1 className="font-semibold text-lg leading-tight truncate">
                {nomeServico(pedido.produto)}
              </h1>
              <p className="text-muted text-xs">
                Pedido {referencia(pedido.id)} · {formatarDataHora(pedido.criadoEm)}
              </p>
            </div>
          </div>
          <ChipPedido status={pedido.status} estornado={pedido.estornado} />
        </div>

        {/* Número */}
        {pedido.telefone ? (
          <div className="space-y-1.5">
            <p className="text-muted text-xs">
              {p.ativo
                ? "Informe este número no aplicativo que vai enviar o SMS"
                : "Número"}
            </p>
            <TextoCopiavel
              texto={pedido.telefone.replace(/\D/g, "")}
              exibir={
                <>
                  <Icon icon={pais.icone} className="size-5 shrink-0" aria-hidden />
                  {formatarTelefone(pedido.telefone)}
                </>
              }
              className="text-xl sm:text-2xl font-semibold -ml-2"
            />
          </div>
        ) : p.reservando ? (
          <div className="flex items-center gap-3 rounded-xl bg-surface-secondary p-4">
            <Spinner size="sm" />
            <div>
              <p className="text-sm font-medium">Reservando seu número…</p>
              <p className="text-muted text-xs">
                Normalmente leva segundos. Se demorar, confirmamos sozinhos em até 5 minutos — e,
                se não der certo, o valor volta para o seu saldo.
              </p>
            </div>
          </div>
        ) : null}

        <Separator />

        {/* Código — região viva para leitor de tela */}
        <div aria-live="polite" aria-atomic="true">
          {p.recebeuSms ? (
            <div className="space-y-3">
              {p.codigo && (
                <div className="rounded-2xl border border-success/30 bg-success/10 p-4 sm:p-5">
                  <p className="text-xs text-success font-medium flex items-center gap-1.5">
                    <Icon icon="lucide:mail-check" className="size-3.5" aria-hidden />
                    Seu código
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="mono text-4xl sm:text-5xl font-semibold tracking-[0.2em] text-success break-all">
                      {p.codigo}
                    </span>
                    <BotaoCopiar texto={p.codigo} rotulo="Copiar código" variant="secondary" size="md" />
                  </div>
                </div>
              )}

              <details className="group rounded-xl bg-surface-secondary" open={!p.codigo}>
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium flex items-center justify-between">
                  {p.mensagens.length === 1 ? "Mensagem recebida" : `${p.mensagens.length} mensagens recebidas`}
                  <Icon icon="lucide:chevron-right" className="size-4 text-muted transition-transform group-open:rotate-90" aria-hidden />
                </summary>
                <ul className="px-4 pb-4 space-y-3">
                  {p.mensagens.map((msg, i) => (
                    <li key={`${msg.received_at}-${i}`} className="space-y-1">
                      <div className="flex items-start gap-2">
                        <p className="text-sm flex-1 break-words">{msg.text ?? msg.code ?? "SMS sem texto"}</p>
                        {msg.text && <BotaoCopiar texto={msg.text} rotulo="Copiar mensagem" />}
                      </div>
                      <p className="text-muted text-xs">
                        {msg.sender ? `De ${msg.sender} · ` : ""}
                        {msg.received_at ? formatarHora(msg.received_at) : "agora"}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ) : p.ativo ? (
            <div className="flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
              <Spinner size="sm" className="mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">{estado.titulo}…</p>
                <p className="text-muted text-xs">{estado.texto}</p>
              </div>
            </div>
          ) : !p.reservando ? (
            <div className="flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
              <Icon
                icon={pedido.estornado ? "lucide:undo-2" : "lucide:circle-check"}
                className={`size-5 shrink-0 mt-0.5 ${pedido.estornado ? "text-success" : "text-muted"}`}
                aria-hidden
              />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">{estado.titulo}</p>
                <p className="text-muted text-sm">{estado.texto}</p>
              </div>
            </div>
          ) : null}
        </div>

        {p.erroPoll && (
          <p className="text-warning text-xs flex items-center gap-1.5" role="status">
            <Icon icon="lucide:wifi-off" className="size-3.5" aria-hidden />
            {p.erroPoll}
          </p>
        )}

        {/* Ações */}
        {p.ativo && (
          <>
            <Separator />
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
                {p.podeConcluir && (
                  <Button
                    variant="primary"
                    isPending={p.acaoEmCurso === "finish"}
                    isDisabled={p.ocupado}
                    onPress={() => p.agir("finish")}
                  >
                    <Icon icon="lucide:check" className="size-4" />
                    Concluir
                  </Button>
                )}

                {p.podePedirOutro && (
                  <Button
                    variant="secondary"
                    isPending={p.acaoEmCurso === "resend"}
                    isDisabled={p.ocupado}
                    onPress={() => p.agir("resend")}
                  >
                    <Icon icon="lucide:refresh-cw" className="size-4" />
                    Pedir outro SMS
                  </Button>
                )}

                {!p.recebeuSms && (
                  <Confirmar
                    titulo="Cancelar este pedido?"
                    texto={`O número é devolvido e ${formatarCentavos(pedido.vendaCentavos)} voltam para o seu saldo na hora.`}
                    rotulo="Cancelar pedido"
                    aoConfirmar={() => p.agir("cancel")}
                  >
                    <Button
                      variant="secondary"
                      isPending={p.acaoEmCurso === "cancel"}
                      isDisabled={p.ocupado || !p.podeCancelar}
                    >
                      <Icon icon="lucide:x" className="size-4" />
                      {p.podeCancelar ? "Cancelar e receber de volta" : `Cancelar em ${segundosParaDevolver}s`}
                    </Button>
                  </Confirmar>
                )}

                <Confirmar
                  titulo="O aplicativo recusou este número?"
                  texto={
                    p.recebeuSms
                      ? "Use quando o app disser que o número já tem conta ou está bloqueado. O número é devolvido e você pode comprar outro."
                      : `Use quando o app disser que o número já tem conta ou está bloqueado. O número é devolvido e ${formatarCentavos(pedido.vendaCentavos)} voltam para o seu saldo.`
                  }
                  rotulo="Devolver número"
                  perigoso
                  aoConfirmar={() => p.agir("ban")}
                >
                  <Button
                    variant="danger-soft"
                    isPending={p.acaoEmCurso === "ban"}
                    isDisabled={p.ocupado || !p.podeRecusar}
                  >
                    <Icon icon="lucide:ban" className="size-4" />
                    {p.podeRecusar ? "O app recusou o número" : `Recusar em ${segundosParaDevolver}s`}
                  </Button>
                </Confirmar>
              </div>

              {!p.recebeuSms && p.faltaParaDevolverMs > 0 && (
                <p className="text-muted text-xs">
                  Nesta rota, cancelar ou devolver o número fica disponível cerca de 2 minutos
                  após a compra. Enquanto isso, o SMS pode chegar normalmente.
                </p>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Lateral */}
      <div className="space-y-4">
        {p.ativo && (
          <Card className="p-4 space-y-2">
            <p className="text-muted text-xs flex items-center gap-1.5">
              <Icon icon="lucide:timer" className="size-3.5" aria-hidden />
              Validade do número
            </p>
            <p
              className={`mono text-3xl font-semibold ${
                p.restanteMs < 2 * 60 * 1000 ? "text-warning" : ""
              }`}
              suppressHydrationWarning
            >
              {p.restanteMs > 0 ? formatarRestante(p.restanteMs) : "encerrando…"}
            </p>
            <p className="text-muted text-xs">
              {p.recebeuSms
                ? "Você pode pedir outro SMS sem custo enquanto o número estiver válido."
                : "Se o SMS não chegar até lá, o valor volta sozinho para o seu saldo."}
            </p>
            {p.cancelaSozinhoEmMs !== null && p.cancelaSozinhoEmMs < p.restanteMs && (
              <p className="text-xs flex items-center gap-1.5 pt-1 border-t border-border mt-2" suppressHydrationWarning>
                <Icon icon="lucide:alarm-clock" className="size-3.5 text-muted" aria-hidden />
                {p.cancelaSozinhoEmMs > 0
                  ? `Cancela sozinho em ${formatarRestante(p.cancelaSozinhoEmMs)} se o SMS não chegar`
                  : "Cancelando automaticamente…"}
              </p>
            )}
          </Card>
        )}

        {p.emCurso && p.notificacao.permissao === "default" && (
          <Card className="p-4 space-y-3">
            <div className="flex items-start gap-3">
              <Icon icon="lucide:bell" className="size-5 text-accent shrink-0 mt-0.5" aria-hidden />
              <div>
                <p className="text-sm font-medium">Quer ser avisado?</p>
                <p className="text-muted text-xs">
                  Mostramos uma notificação quando o código chegar, mesmo com a aba em segundo plano.
                </p>
              </div>
            </div>
            <Button size="sm" variant="secondary" fullWidth onPress={p.notificacao.pedir}>
              Ativar notificação
            </Button>
          </Card>
        )}

        {p.emCurso && p.notificacao.permissao === "granted" && (
          <p className="text-muted text-xs flex items-center gap-1.5 px-1">
            <Icon icon="lucide:bell-ring" className="size-3.5" aria-hidden />
            Notificação ativa para este pedido.
          </p>
        )}

        <Card className="p-4 space-y-3">
          <p className="text-sm font-medium">Detalhes</p>
          <Detalhe rotulo="Valor" valor={<span className="mono">{formatarCentavos(pedido.vendaCentavos)}</span>} />
          <Detalhe
            rotulo="País"
            valor={
              <>
                <Icon icon={pais.icone} className="size-4 shrink-0" aria-hidden />
                {pais.nome}
              </>
            }
          />
          <Detalhe rotulo="Rota" valor={rotuloServidor(pedido.servidor)} />
          <Detalhe rotulo="Operadora" valor={rotuloOperadora(pedido.operadora)} />
          <Detalhe
            rotulo="Pedido"
            valor={<TextoCopiavel texto={pedido.id} exibir={referencia(pedido.id)} className="text-sm -mr-2" />}
          />
        </Card>

        {pedido.estornado && (
          <Alert status="success">
            <Alert.Indicator>
              <Icon icon="lucide:undo-2" className="size-4" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{formatarCentavos(pedido.vendaCentavos)} devolvidos</Alert.Title>
              <Alert.Description>
                {textoDevolucao(pedido.motivoEstorno)}
                {pedido.estornadoEm ? ` Crédito em ${formatarDataHora(pedido.estornadoEm)}.` : ""}
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {!p.emCurso && (
          <div className="grid gap-2">
            <NextLink href="/app/comprar/numeros" className="button button--primary">
              <Icon icon="lucide:plus" className="size-4" />
              Comprar outro número
            </NextLink>
            <NextLink
              href={`/app/suporte/novo?pedido=${pedido.id}`}
              className="button button--ghost"
            >
              <Icon icon="lucide:life-buoy" className="size-4" />
              Algo deu errado? Fale com a gente
            </NextLink>
          </div>
        )}
      </div>
    </div>
  );
}

function Detalhe({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{rotulo}</span>
      <span className="text-right flex items-center justify-end gap-1.5 min-w-0">{valor}</span>
    </div>
  );
}
