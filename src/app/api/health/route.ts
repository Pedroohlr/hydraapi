import { prisma } from "@/lib/prisma";

// Healthcheck do container/Easypanel: sempre na hora, nunca do cache.
export const dynamic = "force-dynamic";

/** Cron roda a cada 1 min; acima disso por 10 min algo está errado. */
const CRON_ATRASADO_MS = 10 * 60 * 1000;

function comTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rejeitar) => setTimeout(() => rejeitar(new Error("timeout")), ms)),
  ]);
}

/**
 * GET /api/health — 200 se o banco responde, 503 se não. O cron atrasado é
 * informado (`cron.ok=false`) mas não derruba o status: reiniciar o app não
 * conserta um agendador parado e o Easypanel entraria em loop de restart.
 * Não expõe segredos nem detalhes de erro.
 */
export async function GET() {
  const inicio = Date.now();
  let banco: { ok: boolean; latenciaMs?: number } = { ok: false };
  let cron: { ok: boolean; ultimaExecucao: string | null; idadeSegundos: number | null } = {
    ok: false,
    ultimaExecucao: null,
    idadeSegundos: null,
  };

  try {
    await comTimeout(prisma.$queryRaw`SELECT 1`, 3000);
    banco = { ok: true, latenciaMs: Date.now() - inicio };

    const registro = await comTimeout(
      prisma.config.findUnique({ where: { chave: "cron_ultima_execucao" } }),
      3000,
    );
    if (registro) {
      // Aceita ISO ou epoch em ms; se não parsear, vale o atualizadoEm da linha.
      const bruto = registro.valor?.trim() ?? "";
      const comoNumero = /^\d+$/.test(bruto) ? Number(bruto) : NaN;
      const data = new Date(Number.isFinite(comoNumero) ? comoNumero : bruto);
      const quando = Number.isNaN(data.getTime()) ? registro.atualizadoEm : data;
      const idade = Date.now() - quando.getTime();
      cron = {
        ok: idade < CRON_ATRASADO_MS,
        ultimaExecucao: quando.toISOString(),
        idadeSegundos: Math.max(0, Math.round(idade / 1000)),
      };
    }
  } catch {
    // Detalhe do erro fica fora da resposta pública.
  }

  const corpo = {
    status: banco.ok ? "ok" : "erro",
    versao: process.env.APP_VERSION || process.env.npm_package_version || null,
    agora: new Date().toISOString(),
    banco,
    cron,
  };

  return Response.json(corpo, {
    status: banco.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
