import "server-only";
import type { Pedido } from "@prisma/client";
import { serializarNumero } from "./api-publica";
import { emitirEvento } from "./webhooks";

const FINAIS = new Set(["CONCLUIDO", "CANCELADO", "EXPIRADO", "REPORTADO", "FALHOU"]);

/**
 * Compara o pedido antes/depois de uma atualização e dispara os webhooks
 * correspondentes. Carregado por import dinâmico em pedidos.ts (evita o ciclo
 * pedidos → api-publica → pedidos). Nunca lança.
 */
export async function notificarMudancas(antes: Pedido, depois: Pedido): Promise<void> {
  if (depois.tipo !== "NUMERO_VIRTUAL") return;
  const numero = serializarNumero(depois);
  const eventos: ("numero.sms_recebido" | "numero.estornado" | "numero.encerrado")[] = [];
  if (!antes.recebeuSms && depois.recebeuSms) eventos.push("numero.sms_recebido");
  if (!antes.estornadoEm && depois.estornadoEm) eventos.push("numero.estornado");
  if (!FINAIS.has(antes.status) && FINAIS.has(depois.status)) eventos.push("numero.encerrado");
  for (const tipo of eventos) await emitirEvento(depois.usuarioId, tipo, { numero });
}
