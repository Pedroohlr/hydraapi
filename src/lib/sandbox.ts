import "server-only";
import type { Pedido, PedidoTeste } from "@prisma/client";
import { prisma } from "./prisma";
import { ErroApi } from "./erros-api";
import { cotarNumero } from "./pedidos";
import { cancelavelEm, momentoCancelarAuto, nomeServico, rotuloServidor } from "./dominio";
import { emitirEvento } from "./webhooks";
import { serializarNumero } from "./api-publica";

/**
 * Sandbox da API (chaves `hyd_test_`). Mesmos endpoints e formatos da produção,
 * mas nada toca saldo, ledger, fornecedor ou métricas: os pedidos ficam em
 * `PedidoTeste` e evoluem sozinhos (lazy na leitura + cron).
 *
 * Comportamento simulado (documentado em /docs):
 *  - qualquer produto do catálogo: o SMS "chega" ~10 s depois da compra,
 *    com o código 123456 e o número é concluído na hora (como na produção);
 *  - produto `teste_sem_sms`: nenhum SMS chega; expira em 2 min e o valor
 *    "volta" (estornado = true), disparando numero.estornado;
 *  - produto `teste_sem_estoque`: a compra responde 409 sem_estoque;
 *  - produto `teste_saldo_insuficiente`: a compra responde 402.
 * O saldo do sandbox é fixo: R$ 1.000,00.
 * Cancelamento automático (Minha conta) também vale aqui. Com ele ligado,
 * `teste_sem_sms` passa a valer 20 min, para dar tempo de ver o cancelamento.
 */

export const SALDO_TESTE_CENTAVOS = 100_000;
const ATRASO_SMS_MS = 10_000;
const VALIDADE_MS = 10 * 60_000;
const VALIDADE_SEM_SMS_MS = 2 * 60_000;
const VALIDADE_SEM_SMS_COM_AUTO_MS = 20 * 60_000;
const PRECO_PRODUTO_ESPECIAL = 100;

export const PRODUTOS_ESPECIAIS = ["teste_sem_sms", "teste_sem_estoque", "teste_saldo_insuficiente"] as const;

function telefoneFicticio(): string {
  // Faixa 5511900000000–5511900099999: inválida para uso real.
  return `55119000${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`;
}

/** Converte para o formato de Pedido e reaproveita a serialização da API. */
export function serializarTeste(p: PedidoTeste) {
  const comoPedido = {
    ...p,
    tipo: "NUMERO_VIRTUAL",
    meusmsId: null,
    quantidade: 1,
    custoCentavos: 0,
    detalhes: {},
    origem: "api",
    chaveApiId: p.chaveApiId,
    erroCodigo: null,
    falhasNaoEncontrado: 0,
    sincronizadoEm: p.atualizadoEm,
  } as unknown as Pedido;
  return { ...serializarNumero(comoPedido), modo: "teste" as const };
}

function ativo(p: PedidoTeste) {
  return p.status === "AGUARDANDO" || p.status === "RECEBIDO";
}

async function avisar(p: PedidoTeste, tipo: "numero.sms_recebido" | "numero.estornado" | "numero.encerrado") {
  await emitirEvento(p.usuarioId, tipo, { numero: serializarTeste(p) }, "TESTE");
}

/** Avança o estado simulado (SMS chegando, expiração). Idempotente. */
export async function avancarTeste(p: PedidoTeste): Promise<PedidoTeste> {
  if (!ativo(p)) return p;
  const agora = Date.now();
  let atual = p;

  if (atual.status === "AGUARDANDO" && atual.produto !== "teste_sem_sms" && agora - atual.criadoEm.getTime() >= ATRASO_SMS_MS) {
    const { count } = await prisma.pedidoTeste.updateMany({
      where: { id: atual.id, status: "AGUARDANDO" },
      data: {
        // Como na produção: chegou o código, o número é concluído na hora.
        status: "CONCLUIDO",
        recebeuSms: true,
        smsRecebidoEm: new Date(),
        mensagens: [
          {
            code: "123456",
            text: `Seu código de verificação ${nomeServico(atual.produto)} é 123456`,
            sender: nomeServico(atual.produto).toUpperCase().slice(0, 11),
            received_at: new Date().toISOString(),
          },
        ],
      },
    });
    atual = await prisma.pedidoTeste.findUniqueOrThrow({ where: { id: atual.id } });
    if (count === 1) {
      await avisar(atual, "numero.sms_recebido");
      await avisar(atual, "numero.encerrado");
    }
  }

  if (atual.status === "AGUARDANDO" && atual.cancelarAutoEm && agora >= atual.cancelarAutoEm.getTime()) {
    const { count } = await prisma.pedidoTeste.updateMany({
      where: { id: atual.id, status: "AGUARDANDO", recebeuSms: false },
      data: { status: "CANCELADO", estornadoEm: new Date(), motivoEstorno: "cancelado" },
    });
    atual = await prisma.pedidoTeste.findUniqueOrThrow({ where: { id: atual.id } });
    if (count === 1) {
      await avisar(atual, "numero.estornado");
      await avisar(atual, "numero.encerrado");
    }
  }

  if (ativo(atual) && agora >= atual.expiraEm.getTime()) {
    const semSms = !atual.recebeuSms;
    const { count } = await prisma.pedidoTeste.updateMany({
      where: { id: atual.id, status: { in: ["AGUARDANDO", "RECEBIDO"] } },
      data: semSms
        ? { status: "EXPIRADO", estornadoEm: new Date(), motivoEstorno: "expirado" }
        : { status: "CONCLUIDO" },
    });
    atual = await prisma.pedidoTeste.findUniqueOrThrow({ where: { id: atual.id } });
    if (count === 1) {
      if (semSms) await avisar(atual, "numero.estornado");
      await avisar(atual, "numero.encerrado");
    }
  }
  return atual;
}

export async function comprarTeste(
  usuarioId: string,
  chaveApiId: string,
  dados: { produto: string; servidor: number; pais?: string; operadora?: string; ddd?: number; preco_maximo_centavos?: number },
): Promise<PedidoTeste> {
  if (dados.produto === "teste_sem_estoque") throw new ErroApi("sem_estoque");
  if (dados.produto === "teste_saldo_insuficiente") throw new ErroApi("saldo_insuficiente");

  let preco = PRECO_PRODUTO_ESPECIAL;
  if (!(PRODUTOS_ESPECIAIS as readonly string[]).includes(dados.produto)) {
    // Preço real do catálogo, para o teste refletir o que a produção cobraria.
    const cotacao = await cotarNumero(dados.produto, dados.servidor, dados.pais).catch(() => null);
    if (!cotacao) throw new ErroApi("produto_indisponivel");
    preco = cotacao.vendaCentavos;
  }
  if (dados.preco_maximo_centavos !== undefined && preco > dados.preco_maximo_centavos) {
    throw new ErroApi("preco_alterado");
  }

  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { cancelarAutoMin: true } });
  const agora = new Date();
  const cancelarAutoEm = momentoCancelarAuto(agora, dados.servidor, usuario?.cancelarAutoMin ?? null);
  const validade =
    dados.produto === "teste_sem_sms" ? (cancelarAutoEm ? VALIDADE_SEM_SMS_COM_AUTO_MS : VALIDADE_SEM_SMS_MS) : VALIDADE_MS;

  return prisma.pedidoTeste.create({
    data: {
      usuarioId,
      chaveApiId,
      produto: dados.produto,
      servidor: dados.servidor,
      pais: dados.pais ?? "brazil",
      operadora: dados.operadora ?? null,
      ddd: dados.ddd ?? null,
      telefone: telefoneFicticio(),
      vendaCentavos: preco,
      criadoEm: agora,
      expiraEm: new Date(agora.getTime() + validade),
      cancelarAutoEm,
    },
  });
}

const FORMATO_ID = /^[a-z0-9]{10,40}$/i;

export async function buscarTeste(usuarioId: string, id: string): Promise<PedidoTeste> {
  if (!FORMATO_ID.test(id)) throw new ErroApi("nao_encontrado", "Número não encontrado.");
  const p = await prisma.pedidoTeste.findFirst({ where: { id, usuarioId } });
  if (!p) throw new ErroApi("nao_encontrado", "Número não encontrado.");
  return avancarTeste(p);
}

/** Ações no sandbox, com as mesmas regras de estado da produção. */
export async function acaoTeste(p: PedidoTeste, acao: "finish" | "cancel" | "ban" | "resend"): Promise<PedidoTeste> {
  if (!ativo(p)) throw new ErroApi("acao_nao_permitida", "Este número já foi encerrado.");
  let fim: PedidoTeste;
  switch (acao) {
    case "finish":
      if (!p.recebeuSms) throw new ErroApi("acao_nao_permitida", "Só dá para concluir depois que o SMS chegar.");
      fim = await prisma.pedidoTeste.update({ where: { id: p.id }, data: { status: "CONCLUIDO" } });
      await avisar(fim, "numero.encerrado");
      return fim;
    case "cancel":
    case "ban":
      if (p.recebeuSms) throw new ErroApi("acao_nao_permitida", "O SMS já chegou: conclua o número em vez de cancelar.");
      {
        const liberaEm = cancelavelEm(p.criadoEm, p.servidor).getTime();
        const faltam = Math.ceil((liberaEm - Date.now()) / 1000);
        if (faltam > 0) {
          throw new ErroApi(
            "acao_nao_permitida",
            `Na ${rotuloServidor(p.servidor)}, ${acao === "cancel" ? "cancelar" : "recusar"} fica disponível ${Math.round(
              (liberaEm - p.criadoEm.getTime()) / 60_000,
            )} minutos após a compra. Faltam ${faltam} s.`,
          );
        }
      }
      fim = await prisma.pedidoTeste.update({
        where: { id: p.id },
        data: {
          status: acao === "cancel" ? "CANCELADO" : "REPORTADO",
          estornadoEm: new Date(),
          motivoEstorno: acao === "cancel" ? "cancelado" : "reportado",
        },
      });
      await avisar(fim, "numero.estornado");
      await avisar(fim, "numero.encerrado");
      return fim;
    case "resend":
      throw new ErroApi(
        "acao_nao_permitida",
        "O número é concluído automaticamente quando o código chega. Para receber outro código, compre um novo número.",
      );
  }
}

/** Cron: faz os pedidos de teste evoluírem mesmo sem ninguém consultar (webhooks). */
export async function avancarPedidosTeste(): Promise<number> {
  const ativos = await prisma.pedidoTeste.findMany({
    where: { status: { in: ["AGUARDANDO", "RECEBIDO"] } },
    orderBy: { criadoEm: "asc" },
    take: 100,
  });
  for (const p of ativos) await avancarTeste(p).catch(() => undefined);
  // Pedidos de teste somem depois de 30 dias.
  await prisma.pedidoTeste
    .deleteMany({ where: { criadoEm: { lt: new Date(Date.now() - 30 * 24 * 3_600_000) } } })
    .catch(() => undefined);
  return ativos.length;
}
