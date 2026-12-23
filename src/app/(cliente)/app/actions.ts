"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirUsuario, pendenciaParaComprar, pendenciaParaRecarga } from "@/lib/guarda";
import {
  acaoNoPedido,
  comprarNumero,
  cotarNumero,
  ehAcaoCliente,
  mensagemPublica,
  sincronizar,
  type CodigoErroCompra,
} from "@/lib/pedidos";
import { comprarProxyGb } from "@/lib/proxy";
import { ErroRecarga, criarSessaoRecarga, stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, lerConfig } from "@/lib/precos";
import { exigirProdutoAtivo, ProdutoIndisponivel, statusDosProdutos, type IdProduto } from "@/lib/produtos";
import { consumirLimite } from "@/lib/limite-taxa";
import { log } from "@/lib/log";
import { enviarListaEspera } from "@/lib/email";
import { paraCentavos } from "@/lib/formato";
import { CATEGORIAS_SUPORTE, ehServidor, nomeServico, referencia } from "@/lib/dominio";
import { listarPaisesDoServico } from "@/lib/meusms";
import { criarTicket, fecharTicket, reabrirTicket, responderTicket } from "@/lib/suporte";
import { serializarPedido, type PedidoCliente } from "@/components/pedido-cliente";

/* ------------------------------------------------------------- números */

export type ResultadoCompra = { erro: string; codigo?: CodigoErroCompra } | undefined;

const esquemaCompra = z.object({
  produto: z.string().trim().min(1, "Escolha um serviço.").max(64),
  servidor: z.coerce.number().refine(ehServidor, "Escolha uma rota válida."),
  pais: z.string().trim().min(1).max(40).default("brazil"),
  operadora: z.string().trim().max(40).optional(),
  ddd: z.coerce.number().int().min(11, "DDD inválido.").max(99, "DDD inválido.").optional(),
  precoEsperadoCentavos: z.coerce.number().int().positive().optional(),
});

export async function comprar(
  _anterior: ResultadoCompra,
  formData: FormData,
): Promise<ResultadoCompra> {
  const usuario = await exigirUsuario();
  const pendencia = pendenciaParaComprar(usuario);
  if (pendencia) return { erro: pendencia, codigo: "bloqueado" };

  try {
    await exigirProdutoAtivo("numeros");
  } catch (erro) {
    if (erro instanceof ProdutoIndisponivel) return { erro: erro.message, codigo: "indisponivel" };
    throw erro;
  }

  const parse = esquemaCompra.safeParse({
    produto: formData.get("produto"),
    servidor: formData.get("servidor"),
    pais: formData.get("pais") || "brazil",
    operadora: (formData.get("operadora") as string) || undefined,
    ddd: formData.get("ddd") || undefined,
    precoEsperadoCentavos: formData.get("precoEsperadoCentavos") || undefined,
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message, codigo: "regra" };

  const resultado = await comprarNumero({ usuarioId: usuario.id, origem: "web", ...parse.data });
  if (!resultado.ok) return { erro: resultado.erro, codigo: resultado.codigo };

  revalidatePath("/app", "layout");
  redirect(`/app/pedidos/${resultado.pedido.id}`);
}

export type ResultadoCotacao =
  | { ok: true; vendaCentavos: number; estoque: number }
  | { ok: false; erro: string };

/** Preço atual para o país escolhido — só o preço de venda sai daqui, nunca o custo. */
export async function cotar(
  produto: string,
  servidor: number,
  pais?: string,
): Promise<ResultadoCotacao> {
  const usuario = await exigirUsuario();
  if (!ehServidor(servidor) || typeof produto !== "string" || produto.length > 64) {
    return { ok: false, erro: "Opção inválida." };
  }
  const limite = await consumirLimite(`cotar:${usuario.id}`, 60, 60_000);
  if (limite.excedeu) {
    return { ok: false, erro: "Muitas consultas seguidas. Aguarde alguns segundos." };
  }
  try {
    const cotacao = await cotarNumero(produto, servidor, pais || undefined);
    if (!cotacao) {
      return { ok: false, erro: "Este serviço não está disponível para esse país nesta rota." };
    }
    return { ok: true, vendaCentavos: cotacao.vendaCentavos, estoque: cotacao.estoque };
  } catch (erro) {
    return { ok: false, erro: mensagemPublica(erro) };
  }
}

export type ResultadoPaises =
  | { ok: true; paises: { codigo: string; estoque: number }[] }
  | { ok: false; erro: string };

/** Países em que o serviço tem número nesta rota (sem preço: ele vem de `cotar`). */
export async function paisesDisponiveis(
  produto: string,
  servidor: number,
): Promise<ResultadoPaises> {
  await exigirUsuario();
  if (!ehServidor(servidor) || typeof produto !== "string" || produto.length > 64) {
    return { ok: false, erro: "Opção inválida." };
  }
  try {
    const lista = await listarPaisesDoServico(produto, servidor);
    return {
      ok: true,
      paises: lista.map((p) => ({ codigo: p.country.toLowerCase(), estoque: p.count })),
    };
  } catch (erro) {
    return { ok: false, erro: mensagemPublica(erro) };
  }
}

export type ResultadoAcao = { ok: true; pedido: PedidoCliente } | { ok: false; erro: string };

export async function executarAcao(pedidoId: string, acao: string): Promise<ResultadoAcao> {
  const usuario = await exigirUsuario();
  if (!ehAcaoCliente(acao)) return { ok: false, erro: "Ação inválida." };

  // Dono conferido aqui: a action é alcançável por POST direto.
  const pedido = await prisma.pedido.findFirst({
    where: { id: String(pedidoId), usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
  });
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };

  const resultado = await acaoNoPedido(pedido, acao);
  if (!resultado.ok) return { ok: false, erro: resultado.erro };

  revalidatePath("/app", "layout");
  return { ok: true, pedido: serializarPedido(resultado.pedido) };
}

/** Sincroniza o pedido do próprio usuário — usada pela rota de polling. */
export async function atualizarPedido(pedidoId: string) {
  const usuario = await exigirUsuario();
  const pedido = await prisma.pedido.findFirst({
    where: { id: pedidoId, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
  });
  if (!pedido) return null;
  return sincronizar(pedido);
}

/* ------------------------------------------------------------- em breve */

export type ResultadoInteresse = { ok: true } | { ok: false; erro: string };

const PRODUTOS_VALIDOS: IdProduto[] = ["numeros", "proxies", "contas", "email"];

/** Lista de espera: "Quero ser avisado" de um produto em breve. Idempotente. */
export async function registrarInteresse(produto: string): Promise<ResultadoInteresse> {
  const usuario = await exigirUsuario();
  if (!PRODUTOS_VALIDOS.includes(produto as IdProduto)) {
    return { ok: false, erro: "Produto inválido." };
  }
  const status = await statusDosProdutos();
  if (status[produto as IdProduto] === "ativo") {
    return { ok: false, erro: "Este produto já está disponível." };
  }
  const ja = await prisma.interesseProduto.findUnique({
    where: { usuarioId_produto: { usuarioId: usuario.id, produto } },
    select: { id: true },
  });
  await prisma.interesseProduto.upsert({
    where: { usuarioId_produto: { usuarioId: usuario.id, produto } },
    create: { usuarioId: usuario.id, produto },
    update: {},
  });
  if (!ja) after(() => enviarListaEspera({ usuarioId: usuario.id, produto }));
  revalidatePath(`/app/comprar/${produto}`);
  return { ok: true };
}

/* ------------------------------------------------------------- proxies */

export type ResultadoCompraProxy = { erro: string } | undefined;

const esquemaCompraProxy = z.object({
  gb: z.coerce.number().positive("Escolha uma quantidade de GB.").max(1000),
});

export async function comprarProxy(
  _anterior: ResultadoCompraProxy,
  formData: FormData,
): Promise<ResultadoCompraProxy> {
  const usuario = await exigirUsuario();
  const pendencia = pendenciaParaComprar(usuario);
  if (pendencia) return { erro: pendencia };

  try {
    await exigirProdutoAtivo("proxies");
  } catch (erro) {
    if (erro instanceof ProdutoIndisponivel) return { erro: erro.message };
    throw erro;
  }

  const parse = esquemaCompraProxy.safeParse({ gb: formData.get("gb") });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const resultado = await comprarProxyGb({ usuarioId: usuario.id, gb: parse.data.gb });
  if (!resultado.ok) return { erro: resultado.erro };

  revalidatePath("/app", "layout");
  return undefined;
}

/* ------------------------------------------------------------- carteira */

export type ResultadoRecarga = { erro: string } | undefined;

export async function recarregar(
  _anterior: ResultadoRecarga,
  formData: FormData,
): Promise<ResultadoRecarga> {
  const usuario = await exigirUsuario();
  const pendencia = pendenciaParaRecarga(usuario);
  if (pendencia) return { erro: pendencia };

  if (!stripeConfigurada()) {
    return { erro: "A recarga está temporariamente indisponível. Tente mais tarde." };
  }

  const centavos = paraCentavos(String(formData.get("valor") ?? ""));
  if (centavos === null || centavos <= 0) return { erro: "Digite um valor válido, como 50,00." };

  const limite = await consumirLimite(`recarga:${usuario.id}`, 10, 10 * 60_000);
  if (limite.excedeu) {
    return { erro: "Muitas tentativas de recarga seguidas. Aguarde alguns minutos." };
  }

  let url: string;
  try {
    const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);
    const sessao = await criarSessaoRecarga({
      usuarioId: usuario.id,
      email: usuario.email,
      centavos,
      nomeLoja,
    });
    url = sessao.url;
  } catch (erro) {
    if (erro instanceof ErroRecarga) return { erro: erro.message };
    log.error("recarga_sessao_falhou", {
      usuarioId: usuario.id,
      centavos,
      erro: erro instanceof Error ? erro.message : String(erro),
    });
    return { erro: "Não foi possível iniciar o pagamento agora. Tente de novo." };
  }

  // redirect precisa ficar fora do try: ele sinaliza por exceção.
  redirect(url);
}

export type StatusRecarga = {
  saldoCentavos: number;
  pagamento: { status: string; centavos: number } | null;
};

/**
 * Usado pelo aviso "pagamento recebido": a Stripe volta para o site antes de o
 * webhook creditar, então a tela consulta até o pagamento aparecer como pago.
 */
export async function consultarRecarga(sessao?: string): Promise<StatusRecarga> {
  const usuario = await exigirUsuario();
  const pagamento = await prisma.pagamento.findFirst({
    where: {
      usuarioId: usuario.id,
      ...(sessao ? { stripeSessionId: String(sessao).slice(0, 255) } : {}),
    },
    orderBy: { criadoEm: "desc" },
    select: { status: true, centavos: true },
  });
  const atual = await prisma.usuario.findUnique({
    where: { id: usuario.id },
    select: { saldoCentavos: true },
  });
  return { saldoCentavos: atual?.saldoCentavos ?? usuario.saldoCentavos, pagamento };
}

/* ------------------------------------------------------------- suporte */

export type ResultadoTicket = { ok: true } | { ok?: false; erro: string } | undefined;

const LIMITE_ASSUNTO = 120;
const LIMITE_MENSAGEM = 4000;

const esquemaTicket = z.object({
  categoria: z.enum(CATEGORIAS_SUPORTE.map((c) => c.id) as [string, ...string[]], {
    error: "Escolha do que se trata.",
  }),
  assunto: z
    .string()
    .trim()
    .min(3, "Escreva o assunto em poucas palavras.")
    .max(80, "O assunto pode ter até 80 caracteres."),
  mensagem: z
    .string()
    .trim()
    .min(10, "Conte com um pouco mais de detalhe o que aconteceu.")
    .max(LIMITE_MENSAGEM, `A mensagem pode ter até ${LIMITE_MENSAGEM} caracteres.`),
  pedidoId: z.string().trim().max(40).optional(),
});

export async function criarTicketAction(
  _anterior: ResultadoTicket,
  formData: FormData,
): Promise<ResultadoTicket> {
  const usuario = await exigirUsuario();

  const parse = esquemaTicket.safeParse({
    categoria: formData.get("categoria"),
    assunto: formData.get("assunto"),
    mensagem: formData.get("mensagem"),
    pedidoId: (formData.get("pedidoId") as string) || undefined,
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };
  const { categoria, assunto, mensagem, pedidoId } = parse.data;

  const limite = await consumirLimite(`ticket:${usuario.id}`, 5, 60 * 60_000);
  if (limite.excedeu) {
    return {
      erro: "Você abriu vários chamados em pouco tempo. Responda em um chamado existente ou aguarde um pouco.",
    };
  }

  // Sem campo de vínculo no schema: a referência vai no assunto e no texto.
  let sufixo = "";
  let contexto = "";
  if (pedidoId) {
    const pedido = await prisma.pedido.findFirst({
      where: { id: pedidoId, usuarioId: usuario.id },
      select: { id: true, produto: true, telefone: true },
    });
    if (!pedido) return { erro: "Pedido não encontrado." };
    sufixo = ` · pedido ${referencia(pedido.id)}`;
    contexto = `\n\n— Pedido ${referencia(pedido.id)} (${nomeServico(pedido.produto)}${
      pedido.telefone ? `, ${pedido.telefone}` : ""
    }) · id ${pedido.id}`;
  }

  const rotulo = CATEGORIAS_SUPORTE.find((c) => c.id === categoria)!.rotulo;
  const assuntoFinal = `[${rotulo}] ${assunto}${sufixo}`.slice(0, LIMITE_ASSUNTO);

  const ticket = await criarTicket(usuario.id, assuntoFinal, mensagem + contexto);
  revalidatePath("/app/suporte");
  redirect(`/app/suporte/${ticket.id}?novo=1`);
}

/** Dono do ticket é checado aqui, não só na tela — a action é alcançável por POST direto. */
async function ticketDoUsuario(ticketId: string) {
  const usuario = await exigirUsuario();
  const ticket = await prisma.ticket.findFirst({
    where: { id: String(ticketId), usuarioId: usuario.id },
  });
  return { usuario, ticket };
}

export async function responderTicketClienteAction(
  ticketId: string,
  _anterior: ResultadoTicket,
  formData: FormData,
): Promise<ResultadoTicket> {
  const { usuario, ticket } = await ticketDoUsuario(ticketId);
  if (!ticket) return { erro: "Chamado não encontrado." };

  const texto = String(formData.get("texto") ?? "").trim();
  if (texto.length < 2) return { erro: "Escreva sua mensagem." };
  if (texto.length > LIMITE_MENSAGEM) {
    return { erro: `A mensagem pode ter até ${LIMITE_MENSAGEM} caracteres.` };
  }

  const limite = await consumirLimite(`ticket-resposta:${usuario.id}`, 20, 10 * 60_000);
  if (limite.excedeu) return { erro: "Muitas mensagens seguidas. Aguarde alguns minutos." };

  await responderTicket(ticket.id, texto, false);
  revalidatePath(`/app/suporte/${ticket.id}`);
  revalidatePath("/app/suporte");
  return { ok: true };
}

export async function fecharTicketClienteAction(ticketId: string) {
  const { ticket } = await ticketDoUsuario(ticketId);
  if (!ticket) return;
  await fecharTicket(ticket.id);
  revalidatePath(`/app/suporte/${ticket.id}`);
  revalidatePath("/app/suporte");
}

export async function reabrirTicketClienteAction(ticketId: string) {
  const { ticket } = await ticketDoUsuario(ticketId);
  if (!ticket) return;
  await reabrirTicket(ticket.id);
  revalidatePath(`/app/suporte/${ticket.id}`);
  revalidatePath("/app/suporte");
}
