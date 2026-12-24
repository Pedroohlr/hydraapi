import "server-only";
import type { Pedido, StatusPedido } from "@prisma/client";
import { prisma } from "./prisma";
import { SaldoInsuficiente, creditar, debitar } from "./carteira";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "./precos";
import {
  ErroMeuSms,
  agirNoPedido,
  criarPedido as criarNoProvedor,
  falhaAmbigua,
  listarPaisesDoServico,
  listarPedidos as listarNoProvedor,
  listarServicos,
  obterPedido,
  type Mensagem,
  type Pedido as PedidoProvedor,
} from "./meusms";
import {
  ACRESCIMO_DDD,
  INFO_SERVIDOR,
  aceitaOperadora,
  cancelavelEm,
  ehServidor,
  momentoCancelarAuto,
  nomeServico,
  rotuloServidor,
} from "./dominio";
import { formatarCentavos } from "./formato";
import { inicioDoDia } from "./datas";
import { registrarAuditoria } from "./auditoria";
import { alertar } from "./alertas";
import { enviarCodigoSms, enviarEstorno, verificarSaldoBaixo } from "./email";
import { log } from "./log";

/**
 * Compra, sincronização e estorno de pedidos de número virtual.
 *
 * Invariantes que este módulo garante:
 *  1. Débito ANTES do fornecedor. Comprar primeiro e debitar depois abriria a
 *     porta para entregar número sem cobrar.
 *  2. Estorno no máximo uma vez: `estornadoEm` é a trava (update condicional).
 *  3. Falha AMBÍGUA do fornecedor (timeout, rede, 5xx, resposta inválida) não
 *     estorna na hora: o número pode ter sido criado e cobrado lá. O pedido
 *     fica em CRIANDO e é reconciliado (polling do cliente e cron). Só depois
 *     de 5 minutos sem achar o pedido no fornecedor é que o valor volta.
 *  4. Resposta tardia do fornecedor nunca "ressuscita" um pedido já estornado:
 *     o update de sucesso é condicional a `status = CRIANDO, estornadoEm = null`.
 *  5. Ter recebido SMS é permanente: `recebeuSms` e as mensagens nunca
 *     regridem, mesmo se o fornecedor parar de devolvê-las.
 *  6. Mensagens para o cliente nunca citam o fornecedor nem detalhes internos
 *     (`mensagemPublica`); o detalhe vai para o log e para `erroCodigo`.
 */

export type CodigoErroCompra =
  | "saldo"
  | "regra"
  | "indisponivel"
  | "sem_estoque"
  | "preco_alterado"
  | "limite"
  | "bloqueado"
  | "fornecedor";

export type DadosCompra = {
  usuarioId: string;
  produto: string;
  servidor: number;
  pais?: string;
  operadora?: string;
  ddd?: number;
  origem?: "web" | "api";
  /** Chave de API que fez a compra (para o limite diário por chave). */
  chaveApiId?: string;
  /** Preço que o cliente viu. Se o atual for maior, a compra é recusada. */
  precoEsperadoCentavos?: number;
};

export type ResultadoCompra =
  | { ok: true; pedido: Pedido }
  | { ok: false; erro: string; codigo: CodigoErroCompra };

export type MotivoEstorno =
  | "fornecedor_falhou"
  | "sem_sms"
  | "cancelado"
  | "expirado"
  | "reportado"
  | "nao_encontrado"
  | "preso_criando"
  | "manual";

/** Depois disso, pedido em CRIANDO sem correspondência no fornecedor é estornado. */
export const LIMITE_CRIANDO_MS = 5 * 60 * 1000;
/** 404 seguidos do fornecedor antes de considerar o pedido perdido. */
const MAX_NAO_ENCONTRADO = 3;
const PAIS_PADRAO = "brazil";

/** Status do fornecedor → nosso. Desconhecido devolve null (não mexe no status local). */
function traduzirStatus(status: string, temSms: boolean): StatusPedido | null {
  switch (status) {
    case "PENDING":
      return temSms ? "RECEBIDO" : "AGUARDANDO";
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
      return null;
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

/** Texto seguro para o cliente a partir de qualquer erro. */
export function mensagemPublica(erro: unknown): string {
  if (erro instanceof ErroMeuSms) {
    switch (erro.codigo) {
      case "sem_numeros":
        return "Sem números disponíveis nessa rota agora. Tente outra rota ou daqui a pouco.";
      case "requisicao_invalida":
        return "Essa combinação de opções não está disponível agora. Tente outra rota ou outro país.";
      case "nao_encontrado":
        return "Este serviço não está disponível nessa rota no momento.";
      case "limite_excedido":
        return "Muita procura neste momento. Aguarde alguns segundos e tente de novo.";
      default:
        return "Estamos com instabilidade para gerar números agora. Tente de novo em instantes.";
    }
  }
  return "Não foi possível concluir agora. Tente de novo em instantes.";
}

/** Mensagens novas, sem perder as que já tínhamos (dedupe por code+text+received_at). */
function mesclarMensagens(antigas: Mensagem[], novas: Mensagem[]): Mensagem[] {
  if (novas.length === 0) return antigas;
  const chave = (m: Mensagem) => `${m.code ?? ""}|${m.text ?? ""}|${m.received_at ?? ""}`;
  const vistas = new Set(antigas.map(chave));
  const resultado = [...antigas];
  for (const m of novas) {
    if (!vistas.has(chave(m))) {
      resultado.push(m);
      vistas.add(chave(m));
    }
  }
  return resultado;
}

function mensagensDe(pedido: Pedido): Mensagem[] {
  return Array.isArray(pedido.mensagens) ? (pedido.mensagens as unknown as Mensagem[]) : [];
}

/**
 * Cotação atual (preço de venda e custo) de um produto num servidor e país.
 * Retorna null quando o serviço não está à venda (sem regra ativa, fora do
 * catálogo ou país inexistente).
 *
 * O preço por país vem da lista de países do serviço: o fornecedor cobra o
 * custo do país escolhido, então a venda TEM que partir desse custo. Antes,
 * a tela mostrava o preço do país e a compra debitava o preço base.
 */
export async function cotarNumero(produto: string, servidor: number, pais?: string) {
  if (!ehServidor(servidor)) return null;
  const paisAlvo = (pais || PAIS_PADRAO).toLowerCase();

  const [servicos, regras, markupPadraoPct] = await Promise.all([
    listarServicos(servidor),
    prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
    lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
  ]);

  const servico = servicos.find((s) => s.product === produto);
  if (!servico) return null;
  const regra = escolherRegra(regras, produto, servidor);
  if (!regra) return null;

  let custoReais: string = servico.price;
  let estoque = servico.count;

  if (paisAlvo !== PAIS_PADRAO) {
    const paises = await listarPaisesDoServico(produto, servidor);
    const doPais = paises.find((p) => p.country.toLowerCase() === paisAlvo);
    if (!doPais) return null;
    custoReais = doPais.price;
    estoque = doPais.count;
  }

  const preco = calcularPreco(custoReais, regra, markupPadraoPct);
  if (!preco) return null;
  return { ...preco, estoque, pais: paisAlvo };
}

/** @deprecated use `cotarNumero` — mantido para chamadas antigas (país Brasil). */
export async function precoDeVenda(produto: string, servidor: number) {
  return cotarNumero(produto, servidor);
}

async function conferirLimites(usuarioId: string): Promise<string | null> {
  const [maxAtivos, maxDia] = await Promise.all([
    lerConfigNumero(CHAVES_CONFIG.limiteNumerosAtivos),
    lerConfigNumero(CHAVES_CONFIG.limiteComprasDia),
  ]);
  const [ativos, hoje] = await Promise.all([
    prisma.pedido.count({
      where: {
        usuarioId,
        tipo: "NUMERO_VIRTUAL",
        estornadoEm: null,
        status: { in: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] },
      },
    }),
    prisma.pedido.count({
      where: {
        usuarioId,
        tipo: "NUMERO_VIRTUAL",
        criadoEm: { gte: inicioDoDia() },
        estornadoEm: null,
      },
    }),
  ]);
  if (maxAtivos > 0 && ativos >= maxAtivos) {
    return `Você já tem ${ativos} número(s) ativo(s), o máximo permitido ao mesmo tempo. Conclua ou cancele um antes de comprar outro.`;
  }
  if (maxDia > 0 && hoje >= maxDia) {
    return "Você atingiu o limite de compras de hoje. Fale com o suporte se precisar de mais.";
  }
  return null;
}

export async function comprarNumero(dados: DadosCompra): Promise<ResultadoCompra> {
  const { usuarioId, produto, servidor } = dados;
  const pais = (dados.pais || PAIS_PADRAO).toLowerCase();
  const origem = dados.origem ?? "web";

  if (!ehServidor(servidor)) {
    return { ok: false, erro: "Rota inválida.", codigo: "regra" };
  }
  const info = INFO_SERVIDOR[servidor];

  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { bloqueadoEm: true, motivoBloqueio: true, cancelarAutoMin: true },
  });
  if (!usuario) return { ok: false, erro: "Conta não encontrada.", codigo: "bloqueado" };
  if (usuario.bloqueadoEm) {
    return {
      ok: false,
      erro: usuario.motivoBloqueio || "Sua conta está suspensa. Fale com o suporte.",
      codigo: "bloqueado",
    };
  }

  // Regras do fornecedor conferidas aqui: errar isso custaria um débito e um
  // estorno.
  if (dados.operadora) {
    if (!aceitaOperadora(servidor, produto)) {
      return {
        ok: false,
        erro: "Essa rota não permite escolher a operadora para este serviço.",
        codigo: "regra",
      };
    }
    if (!info.operadoras.includes(dados.operadora)) {
      return { ok: false, erro: "Operadora inválida para essa rota.", codigo: "regra" };
    }
  }
  if (dados.ddd !== undefined) {
    if (!info.permiteDdd) {
      return { ok: false, erro: "Escolher DDD não está disponível nessa rota.", codigo: "regra" };
    }
    if (!Number.isInteger(dados.ddd) || dados.ddd < 11 || dados.ddd > 99) {
      return { ok: false, erro: "DDD inválido.", codigo: "regra" };
    }
  }
  if (!/^[a-z_]{2,40}$/.test(pais)) {
    return { ok: false, erro: "País inválido.", codigo: "regra" };
  }

  const limite = await conferirLimites(usuarioId);
  if (limite) return { ok: false, erro: limite, codigo: "limite" };

  let preco: Awaited<ReturnType<typeof cotarNumero>>;
  try {
    preco = await cotarNumero(produto, servidor, pais);
  } catch (erro) {
    log.warn("compra.cotacao_falhou", { usuarioId, produto, servidor, pais, erro });
    return { ok: false, erro: mensagemPublica(erro), codigo: "fornecedor" };
  }
  if (!preco) {
    return {
      ok: false,
      erro:
        pais !== PAIS_PADRAO
          ? "Este serviço não está disponível para esse país nessa rota."
          : "Este serviço não está disponível para compra agora.",
      codigo: "indisponivel",
    };
  }
  if (preco.estoque === 0) {
    return {
      ok: false,
      erro: "Sem números disponíveis nessa rota agora. Tente outra rota.",
      codigo: "sem_estoque",
    };
  }

  // O DDD encarece no fornecedor, então repassamos o mesmo acréscimo.
  const comDdd = dados.ddd !== undefined;
  const custoCentavos = comDdd
    ? Math.ceil(preco.custoCentavos * (1 + ACRESCIMO_DDD))
    : preco.custoCentavos;
  const vendaCentavos = comDdd
    ? Math.ceil(preco.vendaCentavos * (1 + ACRESCIMO_DDD))
    : preco.vendaCentavos;

  if (
    dados.precoEsperadoCentavos !== undefined &&
    Number.isFinite(dados.precoEsperadoCentavos) &&
    vendaCentavos > dados.precoEsperadoCentavos
  ) {
    return {
      ok: false,
      erro: `O preço mudou para ${formatarCentavos(vendaCentavos)}. Confira e confirme de novo.`,
      codigo: "preco_alterado",
    };
  }

  // Passo 1 — reserva: cria o pedido e debita, na mesma transação.
  let pedido: Pedido;
  const agoraCompra = new Date();
  try {
    pedido = await prisma.$transaction(async (tx) => {
      const criado = await tx.pedido.create({
        data: {
          usuarioId,
          tipo: "NUMERO_VIRTUAL",
          produto,
          servidor,
          pais,
          operadora: dados.operadora ?? null,
          ddd: dados.ddd ?? null,
          custoCentavos,
          vendaCentavos,
          status: "CRIANDO",
          origem,
          chaveApiId: dados.chaveApiId ?? null,
          criadoEm: agoraCompra,
          cancelarAutoEm: momentoCancelarAuto(agoraCompra, servidor, usuario.cancelarAutoMin),
        },
      });

      await debitar(
        {
          usuarioId,
          tipo: "COMPRA",
          centavos: vendaCentavos,
          descricao: `Número para ${nomeServico(produto)}`,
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
        erro: `Saldo insuficiente: o número custa ${formatarCentavos(
          erro.necessarioCentavos,
        )} e você tem ${formatarCentavos(erro.disponivelCentavos)}. Recarregue para continuar.`,
        codigo: "saldo",
      };
    }
    throw erro;
  }

  // Passo 2 — compra no fornecedor.
  let noProvedor: PedidoProvedor;
  try {
    noProvedor = await criarNoProvedor({
      product: produto,
      server: servidor,
      ...(pais !== PAIS_PADRAO ? { country: pais } : {}),
      ...(dados.operadora ? { operator: dados.operadora } : {}),
      ...(dados.ddd !== undefined ? { ddd: dados.ddd } : {}),
    });
  } catch (erro) {
    const codigoInterno = erro instanceof ErroMeuSms ? erro.codigo : "desconhecido";

    if (falhaAmbigua(erro)) {
      // Não sabemos se o número foi criado. Fica em CRIANDO e é reconciliado;
      // se não aparecer no fornecedor em 5 minutos, o valor volta sozinho.
      log.warn("compra.ambigua", { pedidoId: pedido.id, usuarioId, codigo: codigoInterno });
      const atualizado = await prisma.pedido.update({
        where: { id: pedido.id },
        data: { erroCodigo: codigoInterno },
      });
      return { ok: true, pedido: atualizado };
    }

    // Recusa definitiva: devolve o dinheiro agora.
    await estornar(pedido.id, "fornecedor_falhou", "Compra não concluída — valor devolvido", {
      status: "FALHOU",
      erroCodigo: codigoInterno,
    });
    log.warn("compra.recusada", { pedidoId: pedido.id, usuarioId, codigo: codigoInterno, erro });

    if (erro instanceof ErroMeuSms) {
      if (erro.codigo === "sem_saldo" || erro.codigo === "chave_invalida" || erro.codigo === "sem_chave") {
        void alertar("critico", "Compras falhando no fornecedor", {
          codigo: erro.codigo,
          detalhe: erro.message,
        }, { chave: `fornecedor:${erro.codigo}` });
      }
      if (erro.codigo === "sem_numeros") {
        return {
          ok: false,
          erro: `${mensagemPublica(erro)} O valor foi devolvido ao seu saldo.`,
          codigo: "sem_estoque",
        };
      }
      if (erro.codigo === "requisicao_invalida" || erro.codigo === "nao_encontrado") {
        return {
          ok: false,
          erro: `${mensagemPublica(erro)} O valor foi devolvido ao seu saldo.`,
          codigo: "regra",
        };
      }
    }
    return {
      ok: false,
      erro: `${mensagemPublica(erro)} O valor foi devolvido ao seu saldo.`,
      codigo: "fornecedor",
    };
  }

  const criado = await aplicarCriacao(pedido, noProvedor);
  void verificarSaldoBaixo(usuarioId);
  return { ok: true, pedido: criado };
}

/**
 * Grava no pedido local o que o fornecedor devolveu na criação. Condicional:
 * se o pedido já foi estornado (cron rodou antes da resposta chegar), não
 * ressuscita — cancela no fornecedor para não pagarmos por um número que o
 * cliente não vai receber.
 */
async function aplicarCriacao(pedido: Pedido, noProvedor: PedidoProvedor): Promise<Pedido> {
  const mensagens = noProvedor.messages ?? [];
  const status = traduzirStatus(noProvedor.status, mensagens.length > 0) ?? "AGUARDANDO";
  const custoReal = Math.round(Number(noProvedor.price) * 100);

  let atualizados = 0;
  try {
    const r = await prisma.pedido.updateMany({
      where: { id: pedido.id, status: "CRIANDO", estornadoEm: null, meusmsId: null },
      data: {
        meusmsId: noProvedor.id,
        telefone: noProvedor.phone,
        operadora: noProvedor.operator ?? pedido.operadora,
        // O custo real pode diferir do catálogo (cache de 60s, DDD): fica o que
        // o fornecedor cobrou, para a margem ser verdadeira.
        custoCentavos: Number.isFinite(custoReal) && custoReal > 0 ? custoReal : pedido.custoCentavos,
        status,
        mensagens: mensagens as unknown as object,
        recebeuSms: mensagens.length > 0,
        smsRecebidoEm: mensagens.length > 0 ? new Date() : null,
        expiraEm: noProvedor.expires ? new Date(noProvedor.expires) : null,
        sincronizadoEm: new Date(),
        erroCodigo: null,
      },
    });
    atualizados = r.count;
  } catch (erro) {
    // meusmsId duplicado (já vinculado a outro pedido) ou falha de banco.
    log.error("compra.vincular_falhou", { pedidoId: pedido.id, meusmsId: noProvedor.id, erro });
  }

  if (atualizados === 0) {
    log.warn("compra.resposta_tardia", { pedidoId: pedido.id, meusmsId: noProvedor.id });
    try {
      await agirNoPedido(noProvedor.id, "cancel");
    } catch (erro) {
      void alertar("aviso", "Número órfão no fornecedor (cancelar manualmente)", {
        pedidoId: pedido.id,
        meusmsId: noProvedor.id,
        erro: erro instanceof Error ? erro.message : String(erro),
      });
    }
    return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
  }

  if (Number.isFinite(custoReal) && custoReal > pedido.vendaCentavos) {
    void alertar(
      "aviso",
      "Venda com margem negativa",
      {
        pedidoId: pedido.id,
        produto: pedido.produto,
        servidor: pedido.servidor,
        custo: formatarCentavos(custoReal),
        venda: formatarCentavos(pedido.vendaCentavos),
      },
      { chave: `margem:${pedido.produto}:${pedido.servidor}` },
    );
  }

  return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
}

/**
 * Devolve o valor à carteira. `estornadoEm` é a trava contra estorno dobrado:
 * o update condicional só passa uma vez, mesmo com cron e polling juntos.
 * O status do pedido continua o real (CANCELADO, EXPIRADO...); "devolvido" é
 * `estornadoEm != null`.
 */
export async function estornar(
  pedidoId: string,
  motivo: MotivoEstorno,
  descricao: string,
  extra?: { status?: StatusPedido; erroCodigo?: string; autorId?: string },
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const marcados = await tx.pedido.updateMany({
      where: { id: pedidoId, estornadoEm: null },
      data: {
        estornadoEm: new Date(),
        motivoEstorno: motivo,
        ...(extra?.status ? { status: extra.status } : {}),
        ...(extra?.erroCodigo ? { erroCodigo: extra.erroCodigo } : {}),
      },
    });
    if (marcados.count === 0) return false;

    const pedido = await tx.pedido.findUniqueOrThrow({ where: { id: pedidoId } });

    await creditar(
      {
        usuarioId: pedido.usuarioId,
        tipo: "ESTORNO",
        centavos: pedido.vendaCentavos,
        descricao,
        pedidoId: pedido.id,
        autorId: extra?.autorId,
      },
      tx,
    );

    return true;
  }).then((feito) => {
    // Fora da transação: e-mail só depois do commit (e nunca derruba nada).
    if (feito) void enviarEstorno(pedidoId, "auto");
    return feito;
  });
}

/** Estorno feito por um admin, com motivo e trilha de auditoria. */
export async function estornarManual(
  pedidoId: string,
  autorId: string,
  motivo: string,
): Promise<{ ok: boolean; erro?: string }> {
  const texto = motivo.trim();
  if (texto.length < 3) return { ok: false, erro: "Informe o motivo do estorno." };

  const feito = await prisma.$transaction(async (tx) => {
    const marcados = await tx.pedido.updateMany({
      where: { id: pedidoId, estornadoEm: null },
      data: { estornadoEm: new Date(), motivoEstorno: "manual" },
    });
    if (marcados.count === 0) return false;
    const pedido = await tx.pedido.findUniqueOrThrow({ where: { id: pedidoId } });
    await creditar(
      {
        usuarioId: pedido.usuarioId,
        tipo: "ESTORNO",
        centavos: pedido.vendaCentavos,
        descricao: `Estorno pelo suporte: ${texto.slice(0, 140)}`,
        pedidoId,
        autorId,
      },
      tx,
    );
    await registrarAuditoria(
      {
        autorId,
        acao: "pedido.estorno_manual",
        alvoTipo: "pedido",
        alvoId: pedidoId,
        detalhes: { motivo: texto, centavos: pedido.vendaCentavos, usuarioId: pedido.usuarioId },
      },
      tx,
    );
    return true;
  });

  if (feito) {
    void enviarEstorno(pedidoId, "manual", texto);
    const antes = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    if (antes) avisarMudancas({ ...antes, estornadoEm: null }, antes);
  }
  return feito ? { ok: true } : { ok: false, erro: "Este pedido já foi estornado." };
}

const MOTIVO_POR_STATUS: Record<string, { motivo: MotivoEstorno; descricao: string }> = {
  TIMEOUT: { motivo: "expirado", descricao: "Número expirou sem receber SMS — valor devolvido" },
  BANNED: { motivo: "reportado", descricao: "Número recusado pelo app, sem SMS — valor devolvido" },
  CANCELED: { motivo: "cancelado", descricao: "Pedido cancelado sem SMS — valor devolvido" },
};

/**
 * Aplica o estado do fornecedor ao pedido local e estorna se ele acabou sem
 * SMS. Nunca regride `recebeuSms` nem apaga mensagens.
 */
async function aplicarEstado(pedido: Pedido, doProvedor: PedidoProvedor): Promise<Pedido> {
  const antigas = mensagensDe(pedido);
  const mensagens = mesclarMensagens(antigas, doProvedor.messages ?? []);
  const recebeuSms = pedido.recebeuSms || mensagens.length > 0;
  const novoStatus = traduzirStatus(doProvedor.status, recebeuSms);
  if (!novoStatus) {
    log.warn("pedido.status_desconhecido", { pedidoId: pedido.id, status: doProvedor.status });
  }

  const atualizado = await prisma.pedido.update({
    where: { id: pedido.id },
    data: {
      ...(novoStatus && pedido.status !== "FALHOU" ? { status: novoStatus } : {}),
      mensagens: mensagens as unknown as object,
      recebeuSms,
      smsRecebidoEm: pedido.smsRecebidoEm ?? (recebeuSms ? new Date() : null),
      telefone: doProvedor.phone || pedido.telefone,
      expiraEm: doProvedor.expires ? new Date(doProvedor.expires) : pedido.expiraEm,
      sincronizadoEm: new Date(),
      falhasNaoEncontrado: 0,
    },
  });

  // Primeiro SMS deste pedido: e-mail com o código (se o cliente pediu).
  if (recebeuSms && !pedido.smsRecebidoEm) void enviarCodigoSms(atualizado.id);

  const fim = MOTIVO_POR_STATUS[doProvedor.status];
  if (fim && !recebeuSms && !atualizado.estornadoEm) {
    await estornar(atualizado.id, fim.motivo, fim.descricao);
    return prisma.pedido.findUniqueOrThrow({ where: { id: atualizado.id } });
  }
  if (recebeuSms && pedidoAtivo(atualizado.status)) return concluirAoReceber(atualizado);
  return atualizado;
}

/**
 * Regra do produto: chegou o código, o número está entregue. Concluímos na
 * hora (no fornecedor e aqui), para não acumular números "esperando
 * confirmação" e para não existir estorno depois do código. Se o fornecedor
 * recusar o finish, o pedido fica CONCLUIDO aqui mesmo: o SMS já foi cobrado
 * e o número expira lá sozinho.
 */
async function concluirAoReceber(pedido: Pedido): Promise<Pedido> {
  if (pedido.meusmsId) {
    await agirNoPedido(pedido.meusmsId, "finish").catch((erro) =>
      log.warn("pedido.concluir_automatico_falhou", {
        pedidoId: pedido.id,
        codigo: erro instanceof ErroMeuSms ? erro.codigo : "desconhecido",
      }),
    );
  }
  await prisma.pedido.updateMany({
    where: { id: pedido.id, status: { in: ["AGUARDANDO", "RECEBIDO"] } },
    data: { status: "CONCLUIDO" },
  });
  return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
}

/**
 * Busca o estado no fornecedor e atualiza o pedido local. Chamado pelo
 * polling do cliente, pela API e pelo cron. NUNCA lança por falha do
 * fornecedor: devolve o estado local (que pode estar levemente desatualizado).
 *
 * `maxIdadeMs`: se o pedido foi sincronizado há menos que isso, devolve o
 * local sem chamar o fornecedor — protege o limite de requisições do
 * fornecedor, que é compartilhado por todos os clientes.
 */
export async function sincronizar(
  pedido: Pedido,
  opcoes?: { maxIdadeMs?: number },
): Promise<Pedido> {
  const depois = await sincronizarSemAvisar(pedido, opcoes);
  if (depois !== pedido) avisarMudancas(pedido, depois);
  return depois;
}

/** Webhooks do cliente (sms recebido, estornado, encerrado). Fora do caminho crítico. */
function avisarMudancas(antes: Pedido, depois: Pedido) {
  void import("./eventos-pedido")
    .then((m) => m.notificarMudancas(antes, depois))
    .catch((erro) => log.warn("pedido.webhook_falhou", { pedidoId: depois.id, erro }));
}

async function sincronizarSemAvisar(
  pedido: Pedido,
  opcoes?: { maxIdadeMs?: number },
): Promise<Pedido> {
  if (pedido.tipo !== "NUMERO_VIRTUAL") return pedido;

  if (!pedido.meusmsId) {
    if (pedido.status === "CRIANDO" && !pedido.estornadoEm) {
      return reconciliarCriando(pedido);
    }
    return pedido;
  }

  // Encerrado e já tratado: não há o que buscar.
  if (
    pedidoEncerrado(pedido.status) &&
    (pedido.estornadoEm || pedido.recebeuSms || pedido.status === "CONCLUIDO")
  ) {
    return pedido;
  }

  if (
    opcoes?.maxIdadeMs &&
    pedido.sincronizadoEm &&
    Date.now() - pedido.sincronizadoEm.getTime() < opcoes.maxIdadeMs
  ) {
    return pedido;
  }

  let doProvedor: PedidoProvedor;
  try {
    doProvedor = await obterPedido(pedido.meusmsId);
  } catch (erro) {
    if (erro instanceof ErroMeuSms && erro.codigo === "nao_encontrado") {
      return tratarNaoEncontrado(pedido);
    }
    log.warn("pedido.sincronizar_falhou", {
      pedidoId: pedido.id,
      codigo: erro instanceof ErroMeuSms ? erro.codigo : "desconhecido",
    });
    return pedido;
  }

  return aplicarEstado(pedido, doProvedor);
}

/**
 * Um 404 isolado (instabilidade, troca de chave) não pode estornar em massa.
 * Só depois de vários 404 seguidos e com a validade vencida é que o pedido é
 * considerado perdido.
 */
async function tratarNaoEncontrado(pedido: Pedido): Promise<Pedido> {
  const atualizado = await prisma.pedido.update({
    where: { id: pedido.id },
    data: { falhasNaoEncontrado: { increment: 1 }, sincronizadoEm: new Date() },
  });
  const vencido = !pedido.expiraEm || pedido.expiraEm.getTime() < Date.now();
  if (
    atualizado.falhasNaoEncontrado >= MAX_NAO_ENCONTRADO &&
    vencido &&
    !atualizado.recebeuSms &&
    !atualizado.estornadoEm
  ) {
    await estornar(
      pedido.id,
      "nao_encontrado",
      "Pedido não localizado após várias tentativas — valor devolvido",
    );
    void alertar(
      "aviso",
      "Pedido estornado por não ser encontrado no fornecedor",
      { pedidoId: pedido.id, meusmsId: pedido.meusmsId },
      { chave: "nao_encontrado" },
    );
    return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
  }
  return atualizado;
}

/** Evita chamar a listagem do fornecedor a cada polling de pedido em CRIANDO. */
const RECONCILIAR_INTERVALO_MS = 15_000;

/**
 * Pedido em CRIANDO sem id do fornecedor (falha ambígua ou processo morto no
 * meio da compra). Procura na conta do fornecedor um pedido compatível que
 * ainda não esteja vinculado; se achar, vincula e segue o fluxo normal. Se
 * passar de `LIMITE_CRIANDO_MS` sem achar, estorna.
 */
export async function reconciliarCriando(
  pedido: Pedido,
  listaPronta?: PedidoProvedor[],
): Promise<Pedido> {
  const idade = Date.now() - pedido.criadoEm.getTime();

  if (
    !listaPronta &&
    pedido.sincronizadoEm &&
    Date.now() - pedido.sincronizadoEm.getTime() < RECONCILIAR_INTERVALO_MS
  ) {
    return pedido;
  }
  // Muito recente: a compra provavelmente ainda está em andamento.
  if (idade < 30_000) return pedido;

  let lista = listaPronta;
  if (!lista) {
    try {
      lista = await listarNoProvedor(100);
    } catch (erro) {
      log.warn("reconciliar.listar_falhou", { pedidoId: pedido.id, erro });
      lista = undefined;
    }
    await prisma.pedido.update({ where: { id: pedido.id }, data: { sincronizadoEm: new Date() } });
  }

  if (lista) {
    const candidato = await acharCorrespondente(pedido, lista);
    if (candidato) {
      log.info("reconciliar.vinculado", { pedidoId: pedido.id, meusmsId: candidato.id });
      const vinculado = await aplicarCriacao(pedido, candidato);
      if (vinculado.meusmsId === candidato.id) return aplicarEstado(vinculado, candidato);
      return vinculado;
    }
  }

  // Só estorna quando a lista do fornecedor foi consultada com sucesso: sem
  // a lista, não dá para afirmar que o número não existe.
  if (idade >= LIMITE_CRIANDO_MS && lista) {
    await estornar(pedido.id, "preso_criando", "Número não foi entregue — valor devolvido", {
      status: "FALHOU",
    });
    return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
  }
  if (idade >= LIMITE_CRIANDO_MS * 3) {
    // Fornecedor fora há 15+ minutos: devolve o valor mesmo sem confirmar e
    // avisa o operador para conferir manualmente.
    await estornar(pedido.id, "preso_criando", "Número não foi entregue — valor devolvido", {
      status: "FALHOU",
    });
    void alertar("aviso", "Pedido estornado sem conferir o fornecedor (fornecedor fora)", {
      pedidoId: pedido.id,
    });
    return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
  }
  return prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
}

async function acharCorrespondente(
  pedido: Pedido,
  lista: PedidoProvedor[],
): Promise<PedidoProvedor | null> {
  const inicio = pedido.criadoEm.getTime() - 60_000;
  const fim = pedido.criadoEm.getTime() + LIMITE_CRIANDO_MS + 60_000;

  const compativeis = lista.filter((p) => {
    if (p.product !== pedido.produto) return false;
    if (pedido.servidor && p.server && p.server !== pedido.servidor) return false;
    const criado = Date.parse(/([zZ]|[+-]\d{2}:?\d{2})$/.test(p.created_at) ? p.created_at : `${p.created_at}Z`);
    if (!Number.isFinite(criado)) return false;
    return criado >= inicio && criado <= fim;
  });
  if (compativeis.length === 0) return null;

  const jaVinculados = await prisma.pedido.findMany({
    where: { meusmsId: { in: compativeis.map((p) => p.id) } },
    select: { meusmsId: true },
  });
  const usados = new Set(jaVinculados.map((p) => p.meusmsId));
  const livres = compativeis.filter((p) => !usados.has(p.id));
  if (livres.length === 0) return null;

  // O mais próximo do horário da nossa compra.
  livres.sort(
    (a, b) =>
      Math.abs(Date.parse(a.created_at) - pedido.criadoEm.getTime()) -
      Math.abs(Date.parse(b.created_at) - pedido.criadoEm.getTime()),
  );
  return livres[0];
}

export type AcaoCliente = "finish" | "cancel" | "ban" | "resend";

const ACOES_VALIDAS: AcaoCliente[] = ["finish", "cancel", "ban", "resend"];

export function ehAcaoCliente(valor: unknown): valor is AcaoCliente {
  return typeof valor === "string" && (ACOES_VALIDAS as string[]).includes(valor);
}

/**
 * Executa no fornecedor uma ação pedida pelo cliente e ressincroniza.
 * Regras de estado conferidas aqui para dar uma mensagem clara (e não
 * depender do erro do fornecedor):
 *  - o número é concluído sozinho quando o código chega (concluirAoReceber),
 *    então cancelar/recusar só existem antes do código, e nunca há estorno
 *    depois dele; `finish` com código é aceito (idempotente) e `resend` não
 *    existe mais;
 *  - cancelar / recusar: só depois da espera da rota.
 */
export async function acaoNoPedido(
  pedido: Pedido,
  acao: AcaoCliente,
): Promise<{ ok: true; pedido: Pedido } | { ok: false; erro: string; codigo: "estado" | "fornecedor" }> {
  if (!ehAcaoCliente(acao)) return { ok: false, erro: "Ação inválida.", codigo: "estado" };
  if (!pedido.meusmsId || pedido.status === "CRIANDO") {
    return { ok: false, erro: "O número ainda está sendo reservado. Aguarde um instante.", codigo: "estado" };
  }
  if (!pedidoAtivo(pedido.status) || pedido.estornadoEm) {
    return { ok: false, erro: "Este pedido já foi encerrado.", codigo: "estado" };
  }
  if (acao === "finish" && !pedido.recebeuSms) {
    return {
      ok: false,
      erro: "Só dá para concluir depois de receber o código. Para desistir, cancele — o valor volta para o seu saldo.",
      codigo: "estado",
    };
  }
  if (pedido.recebeuSms) {
    // Normalmente já está CONCLUIDO; aqui só se o estado local estava atrasado.
    if (acao === "finish") {
      const depois = await concluirAoReceber(pedido);
      avisarMudancas(pedido, depois);
      return { ok: true, pedido: depois };
    }
    return {
      ok: false,
      erro:
        acao === "resend"
          ? "O número é concluído automaticamente quando o código chega. Para receber outro código, compre um novo número."
          : "O código já chegou e o número foi concluído. Depois do código não há cancelamento nem estorno.",
      codigo: "estado",
    };
  }
  if (acao === "resend") {
    return {
      ok: false,
      erro: "O número é concluído automaticamente quando o código chega. Para receber outro código, compre um novo número.",
      codigo: "estado",
    };
  }
  if (acao === "cancel" || acao === "ban") {
    const liberaEm = cancelavelEm(pedido.criadoEm, pedido.servidor).getTime();
    const faltam = Math.ceil((liberaEm - Date.now()) / 1000);
    if (faltam > 0) {
      return {
        ok: false,
        erro: `Na ${rotuloServidor(pedido.servidor)}, ${acao === "cancel" ? "cancelar" : "recusar"} fica disponível ${Math.round(
          (liberaEm - pedido.criadoEm.getTime()) / 60_000,
        )} minutos após a compra. Faltam ${faltam} s.`,
        codigo: "estado",
      };
    }
  }

  try {
    await agirNoPedido(pedido.meusmsId, acao);
  } catch (erro) {
    log.warn("pedido.acao_falhou", {
      pedidoId: pedido.id,
      acao,
      codigo: erro instanceof ErroMeuSms ? erro.codigo : "desconhecido",
    });
    if (erro instanceof ErroMeuSms && erro.codigo === "requisicao_invalida") {
      return {
        ok: false,
        erro:
          acao === "cancel"
            ? "Ainda não é possível cancelar este número. Tente de novo em alguns instantes."
            : "Essa ação não está disponível agora para este número.",
        codigo: "estado",
      };
    }
    return { ok: false, erro: mensagemPublica(erro), codigo: "fornecedor" };
  }

  return { ok: true, pedido: await sincronizar(pedido) };
}

/**
 * Cron: cancela os números cujo cancelamento automático venceu e que ainda
 * não receberam SMS. Sincroniza antes (o SMS pode ter acabado de chegar) e
 * usa a mesma ação do cliente, então o estorno e os webhooks seguem o fluxo
 * normal. Se o fornecedor recusar, tenta de novo na próxima rodada; quando o
 * número expira, sai da fila sozinho.
 */
export async function cancelarAutomaticos(): Promise<{ verificados: number; cancelados: number }> {
  const vencidos = await prisma.pedido.findMany({
    where: {
      tipo: "NUMERO_VIRTUAL",
      status: "AGUARDANDO",
      recebeuSms: false,
      estornadoEm: null,
      meusmsId: { not: null },
      cancelarAutoEm: { lte: new Date() },
    },
    orderBy: { cancelarAutoEm: "asc" },
    take: 50,
  });
  let cancelados = 0;
  for (let i = 0; i < vencidos.length; i += 5) {
    await Promise.all(
      vencidos.slice(i, i + 5).map(async (pedido) => {
        try {
          const atual = await sincronizar(pedido);
          if (!pedidoAtivo(atual.status) || atual.recebeuSms || atual.estornadoEm) return;
          const r = await acaoNoPedido(atual, "cancel");
          if (r.ok) {
            cancelados++;
            log.info("pedido.cancelado_automatico", { pedidoId: pedido.id, usuarioId: pedido.usuarioId });
          } else {
            log.warn("pedido.cancelar_automatico_falhou", { pedidoId: pedido.id, erro: r.erro });
          }
        } catch (erro) {
          log.error("pedido.cancelar_automatico_erro", { pedidoId: pedido.id, erro });
        }
      }),
    );
  }
  return { verificados: vencidos.length, cancelados };
}
