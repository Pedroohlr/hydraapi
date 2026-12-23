import "server-only";
import type { Usuario } from "@prisma/client";
import { autenticarApiKey } from "./chave-api";
import { excedeuLimite } from "./limite-taxa";
import { contaBloqueada } from "./guarda";

/**
 * Porta de entrada comum a toda rota de `/api/v1`: autentica pela chave,
 * aplica o limite de requisição e barra conta suspensa — pra cada rota não
 * reescrever essa checagem três vezes.
 */
export async function comApiPublica(
  req: Request,
  limite: { max: number; janelaMs: number },
  handler: (usuario: Usuario) => Promise<Response>,
): Promise<Response> {
  const usuario = await autenticarApiKey(req);
  if (!usuario) {
    return Response.json(
      { ok: false, erro: "Chave de API inválida, revogada ou ausente (header X-Api-Key)." },
      { status: 401 },
    );
  }

  if (await excedeuLimite(usuario.id, limite.max, limite.janelaMs)) {
    return Response.json(
      { ok: false, erro: "Limite de requisições excedido. Tente de novo em instantes." },
      { status: 429 },
    );
  }

  const bloqueio = contaBloqueada(usuario);
  if (bloqueio) {
    return Response.json({ ok: false, erro: bloqueio }, { status: 403 });
  }

  try {
    return await handler(usuario);
  } catch (erro) {
    console.error("[api/v1]", erro);
    return Response.json(
      { ok: false, erro: erro instanceof Error ? erro.message : "Erro inesperado." },
      { status: 500 },
    );
  }
}
