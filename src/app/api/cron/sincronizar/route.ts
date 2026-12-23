import { executarCron, segredoConfere } from "@/lib/cron";
import { log } from "@/lib/log";

/**
 * Rede de segurança do estorno e da saúde financeira. Deve rodar a cada
 * 1 minuto com `Authorization: Bearer $CRON_SECRET` (o segredo NÃO é aceito
 * na query string: URL vai parar em log de acesso).
 */
export const dynamic = "force-dynamic";

let emExecucao = false;

async function executar(req: Request) {
  const enviado = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!segredoConfere(enviado, process.env.CRON_SECRET)) {
    return Response.json({ erro: "Não autorizado." }, { status: 401 });
  }

  // Duas execuções sobrepostas (cron lento) só duplicariam chamadas ao
  // fornecedor — o dinheiro já é protegido pelas travas condicionais.
  if (emExecucao) {
    return Response.json({ ok: true, ignorado: "execução anterior ainda em andamento" });
  }

  emExecucao = true;
  try {
    const resultado = await executarCron();
    return Response.json(resultado);
  } catch (erro) {
    log.error("cron.falhou", { erro });
    return Response.json({ ok: false, erro: "Falha no cron." }, { status: 500 });
  } finally {
    emExecucao = false;
  }
}

export const GET = executar;
export const POST = executar;
