import "server-only";
import type { Pedido, StatusPedido } from "@prisma/client";
import { prisma } from "./prisma";
import { SaldoInsuficiente, creditar, debitar } from "./carteira";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "./precos";
import {
  ErroMeuSms,
  agirNoPedido,
  criarPedido as criarNoProvedor,
  listarServicos,
  obterPedido,
  mensagemDeErro,
  type Mensagem,
} from "./meusms";
import { ACRESCIMO_DDD, INFO_SERVIDOR, aceitaOperadora, ehServidor, nomeServico } from "./dominio";

/**
 * Compra e sincronização de pedidos.
 *
 * O ponto delicado é a ordem das operações na compra. Debitamos a carteira
 * ANTES de pedir o número ao meusms e estornamos se o provedor falhar. O
 * inverso — comprar primeiro e debitar depois — deixaria a porta aberta para
 * entregar número sem cobrar se o débito falhasse, e número entregue não
 * volta.
 */

export type DadosCompra = {
  usuarioId: string;
  produto: string;
  servidor: number;
  pais?: string;
  operadora?: string;
  ddd?: number;
};

export type ResultadoCompra =
  | { ok: true; pedido: Pedido }
  | { ok: false; erro: string; codigo: "saldo" | "regra" | "provedor" | "indisponivel" };

/** Traduz o status do meusms para o nosso. */
function traduzirStatus(status: string, temSms: boolean): StatusPedido {
  switch (status) {
    case "PENDING":
      return "AGUARDANDO";
    case "RECEIVED":
      // RECEIVED sem mensagem é só "número ativo" em alguns servidores.
      return temSms ? "RECEBIDO" : "AGUARDANDO";
    case "FINISHED":
      return "CONCLUIDO";
    case "CANCELED":
      return "CANCELADO";
    case "TIMEOUT":
      return "EXPIRADO";
    case "BANNED":
      return "REPORTADO";
    default:
      return "AGUARDANDO";
  }
}

export function pedidoEncerrado(status: StatusPedido): boolean {
  return (
    status === "CONCLUIDO" ||
    status === "CANCELADO" ||
    status === "EXPIRADO" ||
    status === "REPORTADO" ||
    status === "FALHOU"
  );
}

export function pedidoAtivo(status: StatusPedido): boolean {
  return status === "AGUARDANDO" || status === "RECEBIDO";
}

/**
 * Preço de venda atual de um produto num servidor, consultando o custo no
 * meusms. Retorna null quando o serviço não está à venda.
 */
export async function precoDeVenda(produto: string, servidor: number) {
  if (!ehServidor(servidor)) return null;

  const [servicos, regras, markupPadraoPct] = await Promise.all([
    listarServicos(servidor),
    prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
    lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
  ]);

  const servico = servicos.find((s) => s.product === produto);
  if (!servico) return null;

  const regra = escolherRegra(regras, produto, servidor);
  const preco = calcularPreco(servico.price, regra, markupPadraoPct);
  if (!preco) return null;

  return { ...preco, estoque: servico.count };
}

export async function comprarNumero(dados: DadosCompra): Promise<ResultadoCompra> {
  const { usuarioId, produto, servidor } = dados;
  const pais = dados.pais || "brazil";

  if (!ehServidor(servidor)) {
    return { ok: false, erro: "Servidor inválido.", codigo: "regra" };
  }
  const info = INFO_SERVIDOR[servidor];

  // Regras do fornecedor conferidas aqui: errar isso custaria uma ida e volta
  // à API e, pior, um débito que precisaria de estorno.
  if (dados.operadora) {
    if (!aceitaOperadora(servidor, produto)) {
      return {
        ok: false,
        erro: `O ${info.rotulo} não aceita escolha de ${info.rotuloOperadora.toLowerCase()} para esse serviço.`,
        codigo: "regra",
      };
    }
    if (!info.operadoras.includes(dados.operadora)) {
      return {
        ok: false,
        erro: `${info.rotuloOperadora} "${dados.operadora}" não existe no ${info.rotulo}.`,
        codigo: "regra",
      };
    }
  }
  if (dados.ddd !== undefined && !info.permiteDdd) {
    return { ok: false, erro: "Escolher DDD só funciona no Servidor 3.", codigo: "regra" };
  }

  const preco = await precoDeVenda(produto, servidor);
  if (!preco) {
    return {
      ok: false,
      erro: "Este serviço não está disponível para compra agora.",
      codigo: "indisponivel",
    };
  }
  if (preco.estoque === 0) {
    return {
      ok: false,
      erro: `Sem números no ${info.rotulo} agora. Tente outro servidor.`,
      codigo: "indisponivel",
    };
  }

  // O DDD encarece 30% no fornecedor, então repassamos o mesmo acréscimo.
  const comDdd = dados.ddd !== undefined;
  const custoCentavos = comDdd
    ? Math.ceil(preco.custoCentavos * (1 + ACRESCIMO_DDD))
    : preco.custoCentavos;
  const vendaCentavos = comDdd
    ? Math.ceil(preco.vendaCentavos * (1 + ACRESCIMO_DDD))
    : preco.vendaCentavos;

  // Passo 1 — reserva: cria o pedido e debita, na mesma transação.
  let pedido: Pedido;
  try {
    pedido = await prisma.$transaction(async (tx) => {
      const criado = await tx.pedido.create({
        data: {
          usuarioId,
          produto,
          servidor,
          pais,
          operadora: dados.operadora ?? null,
          ddd: dados.ddd ?? null,
          custoCentavos,
          vendaCentavos,
          status: "CRIANDO",
        },
      });

      await debitar(
        {
          usuarioId,
          tipo: "COMPRA",
          centavos: vendaCentavos,
          descricao: `Número de ${nomeServico(produto)} (servidor ${servidor})`,
          pedidoId: criado.id,
        },
        tx,
      );

      return criado;
    });
  } catch (erro) {
    if (erro instanceof SaldoInsuficiente) {
      return {
        ok: false,
        erro: `Saldo insuficiente: precisa de ${(erro.necessarioCentavos / 100).toFixed(
          2,
        )} e você tem ${(erro.disponivelCentavos / 100).toFixed(2)}. Recarregue para continuar.`,
        codigo: "saldo",
      };
    }
    throw erro;
  }

  // Passo 2 — compra no fornecedor. Daqui em diante, qualquer falha precisa
  // devolver o dinheiro.
  try {
    const noProvedor = await criarNoProvedor({
      product: produto,
      server: servidor,
      ...(pais !== "brazil" ? { country: pais } : {}),
      ...(dados.operadora ? { operator: dados.operadora } : {}),
      ...(dados.ddd !== undefined ? { ddd: dados.ddd } : {}),
    });

    const mensagens = noProvedor.messages ?? [];
    return {
      ok: true,
      pedido: await prisma.pedido.update({
        where: { id: pedido.id },
        data: {
          meusmsId: noProvedor.id,
          telefone: noProvedor.phone,
          operadora: noProvedor.operator ?? dados.operadora ?? null,
          // O custo real pode diferir do catálogo (DDD, país): registramos o
          // que o fornecedor cobrou, para a margem ficar correta.
          custoCentavos: Math.round(Number(noProvedor.price) * 100) || custoCentavos,
          status: traduzirStatus(noProvedor.status, mensagens.length > 0),
          mensagens: mensagens as unknown as object,
          recebeuSms: mensagens.length > 0,
          expiraEm: noProvedor.expires ? new Date(noProvedor.expires) : null,
          sincronizadoEm: new Date(),
        },
      }),
    };
  } catch (erro) {
    await estornar(pedido.id, `Compra não concluída: ${mensagemDeErro(erro)}`);
    const codigo =
      erro instanceof ErroMeuSms && erro.codigo === "sem_numeros" ? "indisponivel" : "provedor";
    return {
      ok: false,
      erro: `${mensagemDeErro(erro)} O valor foi devolvido ao seu saldo.`,
      codigo,
    };
  }
}

/**
 * Devolve o valor à carteira e marca o pedido. `estornadoEm` é a trava contra
 * estorno dobrado: o update condicional só passa uma vez, mesmo com o worker
 * e o polling do cliente rodando ao mesmo tempo.
 */
export async function estornar(pedidoId: string, motivo: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const marcados = await tx.pedido.updateMany({
      where: { id: pedidoId, estornadoEm: null },
      data: { estornadoEm: new Date(), status: "FALHOU" },
    });
    if (marcados.count === 0) return false;

    const pedido = await tx.pedido.findUniqueOrThrow({ where: { id: pedidoId } });

    await creditar(
      {
        usuarioId: pedido.usuarioId,
        tipo: "ESTORNO",
        centavos: pedido.vendaCentavos,
        descricao: motivo,
        pedidoId: pedido.id,
      },
      tx,
    );

    return true;
  });
}

/**
 * Busca o estado no meusms, atualiza o pedido local e estorna se ele acabou
 * sem SMS. Chamado pelo polling do cliente e pelo cron de sincronização.
 */
export async function sincronizar(pedido: Pedido): Promise<Pedido> {
  if (!pedido.meusmsId) return pedido;

  let doProvedor;
  try {
    doProvedor = await obterPedido(pedido.meusmsId);
  } catch (erro) {
    // Pedido que o fornecedor não conhece mais e que nunca recebeu SMS: o
    // dinheiro tem que voltar em vez de ficar preso.
    if (erro instanceof ErroMeuSms && erro.codigo === "nao_encontrado" && !pedido.recebeuSms) {
      await estornar(pedido.id, "Pedido não encontrado no fornecedor — valor devolvido");
      return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
    }
    throw erro;
  }

  const mensagens = (doProvedor.messages ?? []) as Mensagem[];
  const recebeuSms = mensagens.length > 0;
  const status = traduzirStatus(doProvedor.status, recebeuSms);

  const atualizado = await prisma.pedido.update({
    where: { id: pedido.id },
    data: {
      status: pedido.estornadoEm ? pedido.status : status,
      mensagens: mensagens as unknown as object,
      recebeuSms,
      telefone: doProvedor.phone,
      expiraEm: doProvedor.expires ? new Date(doProvedor.expires) : pedido.expiraEm,
      sincronizadoEm: new Date(),
    },
  });

  // Encerrou sem código: devolve o valor. O fornecedor faz o mesmo com o
  // nosso saldo, então a margem fecha.
  const terminouSemSms =
    !recebeuSms &&
    (doProvedor.status === "CANCELED" ||
      doProvedor.status === "TIMEOUT" ||
      doProvedor.status === "BANNED");

  if (terminouSemSms && !atualizado.estornadoEm) {
    const motivo =
      doProvedor.status === "TIMEOUT"
        ? "Número expirou sem receber SMS — valor devolvido"
        : doProvedor.status === "BANNED"
          ? "Número reportado sem SMS — valor devolvido"
          : "Pedido cancelado sem SMS — valor devolvido";
    await estornar(atualizado.id, motivo);
    return prisma.pedido.findUniqueOrThrow({ where: { id: atualizado.id } });
  }

  return atualizado;
}

export type AcaoCliente = "finish" | "cancel" | "ban" | "resend" | "reuse";

/**
 * Executa no fornecedor uma ação pedida pelo cliente e ressincroniza.
 * `reuse` é bloqueado porque gera cobrança nova no fornecedor: para o cliente
 * isso tem que virar uma compra normal, com débito na carteira.
 */
export async function acaoNoPedido(
  pedido: Pedido,
  acao: AcaoCliente,
): Promise<{ ok: true; pedido: Pedido } | { ok: false; erro: string }> {
  if (!pedido.meusmsId) return { ok: false, erro: "Este pedido não chegou a ser criado." };
  if (acao === "reuse") {
    return {
      ok: false,
      erro: "Reusar o número não está disponível — compre um número novo.",
      };
  }

  try {
    await agirNoPedido(pedido.meusmsId, acao);
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }

  return { ok: true, pedido: await sincronizar(pedido) };
}
