import "server-only";
import type { Pedido } from "@prisma/client";
import { prisma } from "./prisma";
import { SaldoInsuficiente, debitar } from "./carteira";
import { CHAVES_CONFIG, calcularPreco, lerConfigNumero } from "./precos";
import {
  atualizarLimiteSubUsuario,
  criarSubUsuario,
  mensagemDeErro,
  montarConexao,
  obterConfigProxy,
  webshareConfigurado,
} from "./webshare";
import { estornar } from "./pedidos";

/**
 * Compra de proxy residencial (Webshare). Ao contrário do número, aqui não
 * existe "pedido novo = credencial nova": o cliente tem UM sub-usuário fixo
 * no Webshare, e cada compra só soma GB no limite dele — por isso o estado
 * vivo mora em `UsuarioFornecedor`, e o `Pedido` guarda só o retrato daquele
 * top-up específico (quanto comprou, qual era o limite total depois).
 *
 * Sem polling, sem estorno por timeout: a entrega é na hora, e só estorna se
 * a chamada ao Webshare falhar (igual ao número, mas sem a janela de espera).
 */

export const PRODUTO_PROXY = "residential";
export const FORNECEDOR_WEBSHARE = "webshare";

/**
 * Chave-geral do produto. Com `false`, a loja empurra qualquer acesso direto
 * de volta pra números — independe de ter chave/preço configurados, porque
 * às vezes o motivo de desligar é de negócio (ex.: sub-usuário no fornecedor
 * zerado), não técnico. O resto do código (schema, adapter, admin) fica
 * intacto; é só essa chave que trava a loja.
 */
export const PROXY_LOJA_ATIVA = false;

export function bandeiraPais(codigoIso2: string): string {
  return `circle-flags:${codigoIso2.toLowerCase()}`;
}

/** `aggregate_stats` do Webshare vem em MB, mesma convenção do /public/usage. */
export function mbParaGb(mb: number): number {
  return mb / 1000;
}

export type DetalhesFornecedor = {
  proxyLimitGb: number;
  username: string;
  senha: string;
  host: string;
  porta: number;
  countries: Record<string, number>;
};

export type ResultadoCompraProxy =
  | { ok: true; pedido: Pedido }
  | { ok: false; erro: string; codigo: "saldo" | "regra" | "indisponivel" | "provedor" };

/** Preço de venda por GB, a partir do custo manual configurado pelo admin. */
export async function precoProxyPorGb() {
  const regra = await prisma.precoServico.findFirst({
    where: { tipo: "PROXY", produto: PRODUTO_PROXY, ativo: true },
  });
  if (!regra || regra.custoManualCentavos === null) return null;

  const markupPadraoPct = await lerConfigNumero(CHAVES_CONFIG.markupPadraoPct);
  return calcularPreco(regra.custoManualCentavos / 100, regra, markupPadraoPct);
}

export async function comprarProxyGb(dados: {
  usuarioId: string;
  gb: number;
}): Promise<ResultadoCompraProxy> {
  const { usuarioId, gb } = dados;

  if (!Number.isFinite(gb) || gb <= 0) {
    return { ok: false, erro: "Quantidade de GB inválida.", codigo: "regra" };
  }
  if (!webshareConfigurado()) {
    return {
      ok: false,
      erro: "Fornecedor de proxy ainda não configurado.",
      codigo: "indisponivel",
    };
  }

  const preco = await precoProxyPorGb();
  if (!preco) {
    return {
      ok: false,
      erro: "Proxy não está disponível para compra agora.",
      codigo: "indisponivel",
    };
  }

  const vendaCentavos = Math.ceil(preco.vendaCentavos * gb);
  const custoCentavos = Math.round(preco.custoCentavos * gb);

  // Passo 1 — reserva: cria o pedido e debita, na mesma transação.
  let pedido: Pedido;
  try {
    pedido = await prisma.$transaction(async (tx) => {
      const criado = await tx.pedido.create({
        data: {
          usuarioId,
          tipo: "PROXY",
          produto: PRODUTO_PROXY,
          quantidade: gb,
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
          descricao: `${gb} GB de proxy residencial`,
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

  // Passo 2 — provisiona no Webshare. Daqui em diante, qualquer falha precisa
  // devolver o dinheiro.
  try {
    const existente = await prisma.usuarioFornecedor.findUnique({
      where: { usuarioId_fornecedor: { usuarioId, fornecedor: FORNECEDOR_WEBSHARE } },
    });

    let subUsuarioId: number;
    let limiteTotalGb: number;

    if (existente) {
      subUsuarioId = Number(existente.referencia);
      const anterior = existente.detalhes as unknown as DetalhesFornecedor;
      limiteTotalGb = (anterior?.proxyLimitGb ?? 0) + gb;
      await atualizarLimiteSubUsuario(subUsuarioId, limiteTotalGb);
    } else {
      const criado = await criarSubUsuario({
        label: `hydra-${usuarioId}`,
        proxyLimitGb: gb,
      });
      subUsuarioId = criado.id;
      limiteTotalGb = gb;
    }

    const config = await obterConfigProxy(subUsuarioId);
    const conexao = montarConexao(config);

    const detalhesFornecedor: DetalhesFornecedor = {
      proxyLimitGb: limiteTotalGb,
      username: conexao.usuario,
      senha: conexao.senha,
      host: conexao.host,
      porta: conexao.porta,
      countries: config.countries,
    };

    await prisma.usuarioFornecedor.upsert({
      where: { usuarioId_fornecedor: { usuarioId, fornecedor: FORNECEDOR_WEBSHARE } },
      create: {
        usuarioId,
        fornecedor: FORNECEDOR_WEBSHARE,
        referencia: String(subUsuarioId),
        detalhes: detalhesFornecedor,
      },
      update: { detalhes: detalhesFornecedor },
    });

    const atualizado = await prisma.pedido.update({
      where: { id: pedido.id },
      data: {
        status: "CONCLUIDO",
        detalhes: {
          host: conexao.host,
          porta: conexao.porta,
          usuario: conexao.usuario,
          senha: conexao.senha,
          gbComprado: gb,
          gbLimiteTotal: limiteTotalGb,
        },
      },
    });

    return { ok: true, pedido: atualizado };
  } catch (erro) {
    await estornar(pedido.id, `Compra não concluída: ${mensagemDeErro(erro)}`);
    return {
      ok: false,
      erro: `${mensagemDeErro(erro)} O valor foi devolvido ao seu saldo.`,
      codigo: "provedor",
    };
  }
}
