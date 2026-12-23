"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirUsuario, contaBloqueada } from "@/lib/guarda";
import { comprarNumero, acaoNoPedido, sincronizar, type AcaoCliente } from "@/lib/pedidos";
import { comprarProxyGb } from "@/lib/proxy";
import { criarSessaoRecarga, stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, lerConfig, lerConfigNumero, formatarCentavos } from "@/lib/precos";
import { ehServidor } from "@/lib/dominio";
import { listarPaisesDoServico } from "@/lib/meusms";
import { criarChaveApi, revogarChaveApi } from "@/lib/chave-api";
import { criarTicket, fecharTicket, reabrirTicket, responderTicket } from "@/lib/suporte";

export type ResultadoCompra = { erro: string } | undefined;

const esquemaCompra = z.object({
  produto: z.string().trim().min(1, "Escolha um serviço."),
  servidor: z.coerce.number().refine(ehServidor, "Servidor inválido."),
  pais: z.string().trim().min(1).default("brazil"),
  operadora: z.string().trim().optional(),
  ddd: z.coerce.number().int().min(11).max(99).optional(),
});

export async function comprar(
  _anterior: ResultadoCompra,
  formData: FormData,
): Promise<ResultadoCompra> {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);
  if (bloqueio) return { erro: bloqueio };

  const parse = esquemaCompra.safeParse({
    produto: formData.get("produto"),
    servidor: formData.get("servidor"),
    pais: formData.get("pais") || "brazil",
    operadora: (formData.get("operadora") as string) || undefined,
    ddd: formData.get("ddd") || undefined,
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const resultado = await comprarNumero({ usuarioId: usuario.id, ...parse.data });
  if (!resultado.ok) return { erro: resultado.erro };

  revalidatePath("/app", "layout");
  redirect(`/app/pedidos/${resultado.pedido.id}`);
}

export type ResultadoAcao = { ok: true } | { ok: false; erro: string };

export async function executarAcao(pedidoId: string, acao: AcaoCliente): Promise<ResultadoAcao> {
  const usuario = await exigirUsuario();

  // Dono conferido aqui: a action é alcançável por POST direto.
  const pedido = await prisma.pedido.findFirst({
    where: { id: pedidoId, usuarioId: usuario.id },
  });
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };

  const resultado = await acaoNoPedido(pedido, acao);
  if (!resultado.ok) return { ok: false, erro: resultado.erro };

  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Sincroniza o pedido do próprio usuário — usada pelo polling da tela. */
export async function atualizarPedido(pedidoId: string) {
  const usuario = await exigirUsuario();
  const pedido = await prisma.pedido.findFirst({
    where: { id: pedidoId, usuarioId: usuario.id },
  });
  if (!pedido) return null;
  return sincronizar(pedido);
}

export async function paisesDisponiveis(produto: string, servidor: number) {
  await exigirUsuario();
  if (!ehServidor(servidor)) return [];
  try {
    return await listarPaisesDoServico(produto, servidor);
  } catch {
    return [];
  }
}

export type ResultadoCompraProxy = { erro: string } | undefined;

const esquemaCompraProxy = z.object({
  gb: z.coerce.number().positive("Escolha uma quantidade de GB."),
});

export async function comprarProxy(
  _anterior: ResultadoCompraProxy,
  formData: FormData,
): Promise<ResultadoCompraProxy> {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);
  if (bloqueio) return { erro: bloqueio };

  const parse = esquemaCompraProxy.safeParse({ gb: formData.get("gb") });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const resultado = await comprarProxyGb({ usuarioId: usuario.id, gb: parse.data.gb });
  if (!resultado.ok) return { erro: resultado.erro };

  revalidatePath("/app", "layout");
  return undefined;
}

export type ResultadoRecarga = { erro: string } | undefined;

export async function recarregar(
  _anterior: ResultadoRecarga,
  formData: FormData,
): Promise<ResultadoRecarga> {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);
  if (bloqueio) return { erro: bloqueio };

  if (!stripeConfigurada()) {
    return { erro: "Pagamentos ainda não estão configurados. Fale com o suporte." };
  }

  const reais = Number(String(formData.get("valor") ?? "").replace(",", "."));
  if (!Number.isFinite(reais)) return { erro: "Valor inválido." };
  const centavos = Math.round(reais * 100);

  const [minimo, maximo] = await Promise.all([
    lerConfigNumero(CHAVES_CONFIG.recargaMinimaCentavos),
    lerConfigNumero(CHAVES_CONFIG.recargaMaximaCentavos),
  ]);

  if (centavos < minimo) {
    return { erro: `A recarga mínima é ${formatarCentavos(minimo)}.` };
  }
  if (centavos > maximo) {
    return { erro: `A recarga máxima é ${formatarCentavos(maximo)}.` };
  }

  const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);

  let url: string;
  try {
    const sessao = await criarSessaoRecarga({
      usuarioId: usuario.id,
      email: usuario.email,
      centavos,
      nomeLoja,
    });
    url = sessao.url;
  } catch (erro) {
    return {
      erro: `Não deu para abrir o pagamento: ${
        erro instanceof Error ? erro.message : "erro inesperado"
      }`,
    };
  }

  // redirect precisa ficar fora do try: ele sinaliza por exceção.
  redirect(url);
}

/* -------------------------------------------------------------------- API */

export type ResultadoChaveApi = { ok: true; chave: string } | { ok: false; erro: string } | undefined;

export async function criarChaveApiAction(
  _anterior: ResultadoChaveApi,
  formData: FormData,
): Promise<ResultadoChaveApi> {
  const usuario = await exigirUsuario();
  const nome = String(formData.get("nome") ?? "").trim() || "Chave padrão";

  const { chave } = await criarChaveApi(usuario.id, nome);

  revalidatePath("/app/api");
  return { ok: true, chave };
}

export async function revogarChaveApiAction(chaveId: string) {
  const usuario = await exigirUsuario();
  await revogarChaveApi(usuario.id, chaveId);
  revalidatePath("/app/api");
}

/* -------------------------------------------------------------------- suporte */

export type ResultadoTicket = { erro: string } | undefined;

const esquemaTicket = z.object({
  assunto: z.string().trim().min(3, "Diga do que se trata, em poucas palavras."),
  mensagem: z.string().trim().min(5, "Conta com mais detalhes o que está acontecendo."),
});

export async function criarTicketAction(
  _anterior: ResultadoTicket,
  formData: FormData,
): Promise<ResultadoTicket> {
  const usuario = await exigirUsuario();

  const parse = esquemaTicket.safeParse({
    assunto: formData.get("assunto"),
    mensagem: formData.get("mensagem"),
  });
  if (!parse.success) return { erro: parse.error.issues[0]!.message };

  const ticket = await criarTicket(usuario.id, parse.data.assunto, parse.data.mensagem);
  redirect(`/app/suporte/${ticket.id}`);
}

/** Dono do ticket é checado aqui, não só na tela — a action é alcançável por POST direto. */
async function exigirDonoDoTicket(ticketId: string) {
  const usuario = await exigirUsuario();
  const ticket = await prisma.ticket.findFirst({ where: { id: ticketId, usuarioId: usuario.id } });
  if (!ticket) throw new Error("Ticket não encontrado.");
  return ticket;
}

export async function responderTicketClienteAction(
  ticketId: string,
  _anterior: ResultadoTicket,
  formData: FormData,
): Promise<ResultadoTicket> {
  await exigirDonoDoTicket(ticketId);

  const texto = String(formData.get("texto") ?? "").trim();
  if (texto.length < 2) return { erro: "Escreva sua mensagem." };

  await responderTicket(ticketId, texto, false);
  revalidatePath(`/app/suporte/${ticketId}`);
  revalidatePath("/app/suporte");
}

export async function fecharTicketClienteAction(ticketId: string) {
  await exigirDonoDoTicket(ticketId);
  await fecharTicket(ticketId);
  revalidatePath(`/app/suporte/${ticketId}`);
  revalidatePath("/app/suporte");
}

export async function reabrirTicketClienteAction(ticketId: string) {
  await exigirDonoDoTicket(ticketId);
  await reabrirTicket(ticketId);
  revalidatePath(`/app/suporte/${ticketId}`);
  revalidatePath("/app/suporte");
}
