import { resumoStatus, serializarStatus } from "@/lib/status";
import { log } from "@/lib/log";

// Calculado na hora; quem cacheia é o cliente/CDN (Cache-Control abaixo).
export const dynamic = "force-dynamic";

/**
 * GET /api/status — status público da plataforma (o mesmo da página /status),
 * para monitores externos e integrações. Sem dados internos.
 */
export async function GET() {
  try {
    const corpo = serializarStatus(await resumoStatus());
    return Response.json(corpo, {
      headers: {
        "Cache-Control": "public, max-age=60",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (erro) {
    log.error("status.api", { erro });
    return Response.json(
      { status_geral: "desconhecido", componentes: [], incidentes_ativos: [], atualizado_em: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
