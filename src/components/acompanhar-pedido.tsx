"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDialog, Button, Card, Chip, Separator, Spinner, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoCopiar, TextoCopiavel } from "@/components/copiar";
import { executarAcao } from "@/app/(cliente)/app/actions";
import type { AcaoCliente } from "@/lib/pedidos";
import type { Mensagem } from "@/lib/meusms";
import {
  INFO_SERVIDOR,
  ehServidor,
  formatarDataHora,
  formatarTelefone,
  iconeServico,
  infoStatusLocal,
  nomeServico,
  paisPorCodigo,
} from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

/** A documentação do fornecedor recomenda consultar a cada 3–5 segundos. */
const INTERVALO_POLL_MS = 4000;

/** Forma serializável do pedido — Server Component não passa objeto Prisma cru. */
export type PedidoCliente = {
  id: string;
  produto: string;
  servidor: number;
  pais: string;
  operadora: string | null;
  telefone: string | null;
  vendaCentavos: number;
  status: string;
  mensagens: Mensagem[];
  recebeuSms: boolean;
  estornado: boolean;
  expiraEm: string | null;
  criadoEm: string;
};

export function AcompanharPedido({ inicial }: { inicial: PedidoCliente }) {
  const router = useRouter();
  const [pedido, setPedido] = useState(inicial);
  const [erroPoll, setErroPoll] = useState<string | null>(null);
  const [acaoEmCurso, setAcaoEmCurso] = useState<AcaoCliente | null>(null);
  const [agora, setAgora] = useState(() => Date.now());

  const ativo = pedido.status === "AGUARDANDO" || pedido.status === "RECEBIDO";
  const mensagens = useMemo(() => pedido.mensagens ?? [], [pedido.mensagens]);
  const recebeuSms = mensagens.length > 0;
  const vistosRef = useRef(mensagens.length);

  const consultar = useCallback(async () => {
    try {
      const resposta = await fetch(`/api/app/pedidos/${pedido.id}`, { cache: "no-store" });
      const dados = await resposta.json();
      if (!resposta.ok) {
        setErroPoll(dados?.erro ?? "Falha ao consultar o pedido.");
        return;
      }
      setErroPoll(null);
      setPedido(dados as PedidoCliente);
    } catch {
      setErroPoll("Sem conexão. Tentando de novo…");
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

  // Avisa quando um SMS novo aparece.
  useEffect(() => {
    if (mensagens.length > vistosRef.current) {
      const ultimo = mensagens.at(-1);
      toast.success(ultimo?.code ? `Código recebido: ${ultimo.code}` : "SMS recebido", {
        description: ultimo?.text ?? undefined,
      });
      router.refresh();
    }
    vistosRef.current = mensagens.length;
  }, [mensagens, router]);

  // Estorno creditado durante o polling: o saldo da sidebar precisa acompanhar.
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

  async function agir(acao: AcaoCliente) {
    setAcaoEmCurso(acao);
    const resultado = await executarAcao(pedido.id, acao);
    setAcaoEmCurso(null);

    if (!resultado.ok) {
      toast.danger("Não deu para concluir a ação", { description: resultado.erro });
      return;
    }

    const avisos: Record<AcaoCliente, string> = {
      finish: "Pedido concluído",
      cancel: "Pedido cancelado — o valor volta para o seu saldo",
      ban: "Número reportado",
      resend: "Pedido de outro SMS enviado",
      reuse: "",
    };
    toast.success(avisos[acao]);
    await consultar();
    router.refresh();
  }

  const servidor = ehServidor(pedido.servidor) ? pedido.servidor : 1;
  const info = INFO_SERVIDOR[servidor];
  const status = infoStatusLocal(pedido.status);

  const criadoEm = new Date(pedido.criadoEm).getTime();
  const expiraEm = pedido.expiraEm ? new Date(pedido.expiraEm).getTime() : null;
  const restanteMs = expiraEm ? expiraEm - agora : null;
  // O fornecedor trata cancelar e reportar como a mesma coisa — devolver o
  // número — e por isso a janela de espera do Servidor 1 vale para os dois.
  // Depois que o SMS chega, reportar deixa de ser devolução e é aceito na hora.
  const faltaParaDevolver = Math.max(0, criadoEm + info.esperaCancelamentoMs - agora);
  const segundosRestantes = Math.ceil(faltaParaDevolver / 1000);
  const podeCancelar = ativo && !recebeuSms && faltaParaDevolver === 0;
  const podeReportar = ativo && (recebeuSms || faltaParaDevolver === 0);
  const ocupado = acaoEmCurso !== null;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <Card className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-lg bg-surface-secondary flex items-center justify-center">
              <Icon icon={iconeServico(pedido.produto)} className="size-5" />
            </div>
            <div>
              <p className="font-medium">{nomeServico(pedido.produto)}</p>
              <p className="text-muted text-xs">
                {formatarCentavos(pedido.vendaCentavos)} · {formatarDataHora(pedido.criadoEm)}
              </p>
            </div>
          </div>
          <Chip size="sm" color={status.cor} variant="soft">
            {status.rotulo}
          </Chip>
        </div>

        {pedido.telefone ? (
          <div className="space-y-1">
            <p className="text-muted text-xs">
              Informe este número no aplicativo que vai enviar o SMS
            </p>
            <TextoCopiavel
              texto={pedido.telefone.replace(/\D/g, "")}
              exibir={formatarTelefone(pedido.telefone)}
              className="text-2xl font-semibold -ml-2"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 text-muted text-sm">
            <Spinner size="sm" /> Reservando o número…
          </div>
        )}

        <Separator />

        {recebeuSms ? (
          <div className="space-y-3">
            <p className="text-sm font-medium flex items-center gap-1.5">
              <Icon icon="lucide:mail-check" className="size-4 text-success" />
              {mensagens.length === 1 ? "SMS recebido" : `${mensagens.length} SMS recebidos`}
            </p>
            {mensagens.map((msg, i) => (
              <div
                key={`${msg.received_at}-${i}`}
                className="rounded-lg bg-surface-secondary p-4 space-y-2"
              >
                {msg.code ? (
                  <div className="flex items-center gap-3">
                    <span className="mono text-3xl font-semibold tracking-widest text-success">
                      {msg.code}
                    </span>
                    <BotaoCopiar texto={msg.code} rotulo="Copiar código" variant="secondary" />
                  </div>
                ) : (
                  <p className="text-muted text-xs">
                    Este SMS não traz código numérico — use o texto inteiro.
                  </p>
                )}
                {msg.text && (
                  <div className="flex items-start gap-2">
                    <p className="text-sm flex-1">{msg.text}</p>
                    <BotaoCopiar texto={msg.text} rotulo="Copiar mensagem" />
                  </div>
                )}
                <p className="text-muted text-xs">
                  {msg.sender ? `De ${msg.sender} · ` : ""}
                  {msg.received_at ? formatarDataHora(msg.received_at) : "agora"}
                </p>
              </div>
            ))}
          </div>
        ) : ativo ? (
          <div className="flex items-center gap-3 rounded-lg bg-surface-secondary p-4">
            <Spinner size="sm" />
            <div>
              <p className="text-sm font-medium">Aguardando o SMS…</p>
              <p className="text-muted text-xs">
                Consultando a cada 4 segundos. Pode deixar esta aba aberta.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg bg-surface-secondary p-4">
            <Icon icon={status.icone} className="size-5 text-muted" />
            <div>
              <p className="text-sm font-medium">{status.rotulo}</p>
              <p className="text-muted text-xs">
                {pedido.estornado
                  ? `${formatarCentavos(pedido.vendaCentavos)} voltaram para o seu saldo.`
                  : recebeuSms
                    ? "Código usado."
                    : "Nenhuma mensagem chegou neste número."}
              </p>
            </div>
          </div>
        )}

        {erroPoll && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{erroPoll}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {ativo && (
          <>
            <Separator />
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {recebeuSms && (
                  <Button
                    variant="primary"
                    size="sm"
                    isPending={acaoEmCurso === "finish"}
                    isDisabled={ocupado}
                    onPress={() => agir("finish")}
                  >
                    <Icon icon="lucide:check" className="size-4" />
                    Concluir
                  </Button>
                )}

                {recebeuSms && (
                  <Button
                    variant="secondary"
                    size="sm"
                    isPending={acaoEmCurso === "resend"}
                    isDisabled={ocupado}
                    onPress={() => agir("resend")}
                  >
                    <Icon icon="lucide:refresh-cw" className="size-4" />
                    Pedir outro SMS (sem custo)
                  </Button>
                )}

                {!recebeuSms && (
                  <Confirmar
                    titulo="Cancelar e receber o valor de volta?"
                    texto="O número é devolvido e o valor retorna ao seu saldo. Só funciona enquanto nenhum SMS chegou."
                    rotulo="Cancelar pedido"
                    aoConfirmar={() => agir("cancel")}
                  >
                    <Button
                      variant="secondary"
                      size="sm"
                      isPending={acaoEmCurso === "cancel"}
                      isDisabled={ocupado || !podeCancelar}
                    >
                      <Icon icon="lucide:x" className="size-4" />
                      {podeCancelar
                        ? "Cancelar e receber de volta"
                        : `Cancelar em ${segundosRestantes}s`}
                    </Button>
                  </Confirmar>
                )}

                <Confirmar
                  titulo="O aplicativo recusou este número?"
                  texto="Use quando o app disser que o número já tem conta, já foi usado ou está bloqueado. Trocamos por outro: este número é devolvido e, se o SMS ainda não tinha chegado, o valor volta para o seu saldo."
                  rotulo="Devolver este número"
                  perigoso
                  aoConfirmar={() => agir("ban")}
                >
                  <Button
                    variant="danger-soft"
                    size="sm"
                    isPending={acaoEmCurso === "ban"}
                    isDisabled={ocupado || !podeReportar}
                  >
                    <Icon icon="lucide:ban" className="size-4" />
                    {podeReportar
                      ? "O app recusou o número"
                      : `Devolver em ${segundosRestantes}s`}
                  </Button>
                </Confirmar>
              </div>

              <div className="space-y-1.5">
                {!recebeuSms && faltaParaDevolver > 0 && (
                  <p className="text-muted text-xs">
                    O {info.rotulo} só aceita devolver o número depois de ~2 minutos da compra —
                    é uma regra da operadora, não do site. Nos Servidores 2 e 3 a devolução é
                    imediata.
                  </p>
                )}
                <p className="text-muted text-xs">
                  <strong className="text-foreground">O app recusou o número</strong> é para
                  quando o aplicativo diz que o número já tem conta ou está bloqueado. Ele é
                  devolvido e o valor volta para o seu saldo — depois é só comprar outro.
                </p>
              </div>
            </div>
          </>
        )}
      </Card>

      <div className="space-y-4">
        {ativo && restanteMs !== null && (
          <Card className="p-4 space-y-2">
            <p className="text-muted text-xs flex items-center gap-1.5">
              <Icon icon="lucide:timer" className="size-3.5" />
              Validade do número
            </p>
            <p
              className={`mono text-2xl font-semibold ${
                restanteMs < 2 * 60 * 1000 ? "text-warning" : ""
              }`}
            >
              {formatarRestante(restanteMs)}
            </p>
            <p className="text-muted text-xs">
              Sem SMS até lá, o valor volta sozinho para o seu saldo.
            </p>
          </Card>
        )}

        <Card className="p-4 space-y-3">
          <p className="text-sm font-medium">Detalhes</p>
          <Detalhe rotulo="Valor" valor={formatarCentavos(pedido.vendaCentavos)} />
          <Detalhe
            rotulo="País"
            valor={
              <>
                <Icon icon={paisPorCodigo(pedido.pais).icone} className="size-4 shrink-0" />
                {paisPorCodigo(pedido.pais).nome}
              </>
            }
          />
          <Detalhe rotulo="Operadora" valor={pedido.operadora || "automática"} />
          <Detalhe rotulo="Pedido" valor={pedido.id.slice(-8)} />
          {pedido.estornado && (
            <Chip size="sm" color="success" variant="soft">
              Valor devolvido
            </Chip>
          )}
        </Card>
      </div>
    </div>
  );
}

function Confirmar({
  titulo,
  texto,
  rotulo,
  perigoso = false,
  aoConfirmar,
  children,
}: {
  titulo: string;
  texto: string;
  rotulo: string;
  perigoso?: boolean;
  aoConfirmar: () => void;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog>
      {children}
      <AlertDialog.Backdrop>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon />
              <AlertDialog.Heading>{titulo}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="text-sm text-muted">{texto}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="secondary" slot="close" type="button">
                Voltar
              </Button>
              <Button variant={perigoso ? "danger" : "primary"} slot="close" onPress={aoConfirmar}>
                {rotulo}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}

function Detalhe({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted">{rotulo}</span>
      <span className="text-right flex items-center justify-end gap-1.5">{valor}</span>
    </div>
  );
}

function formatarRestante(ms: number): string {
  if (ms <= 0) return "expirado";
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
