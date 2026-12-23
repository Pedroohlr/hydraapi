import type { Instrumentation } from "next";

/**
 * Roda uma vez quando o servidor sobe. Em produção, variável de ambiente
 * faltando derruba o processo AQUI, com a lista do que falta, em vez de
 * quebrar no primeiro cliente que tentar pagar (ver `lib/env.ts`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` também carrega a instrumentação; lá as variáveis de runtime
  // (banco, segredos) normalmente não existem e não devem ser exigidas.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { validarEnvNoBoot } = await import("@/lib/env");
  validarEnvNoBoot();

  const { log } = await import("@/lib/log");
  log.info("app.boot", {
    versao: process.env.APP_VERSION || process.env.npm_package_version || null,
    node: process.version,
  });
}

/** Todo erro de servidor não tratado vira uma linha de log estruturada. */
export const onRequestError: Instrumentation.onRequestError = async (erro, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    console.error("[onRequestError]", erro);
    return;
  }
  const { log } = await import("@/lib/log");
  const digest =
    typeof erro === "object" && erro !== null && "digest" in erro
      ? String((erro as { digest: unknown }).digest)
      : undefined;
  log.error("request.erro", {
    erro,
    digest,
    // Só o caminho, sem query string (pode carregar token).
    caminho: request.path.split("?")[0],
    metodo: request.method,
    rota: context.routePath,
    tipo: context.routeType,
  });
};
