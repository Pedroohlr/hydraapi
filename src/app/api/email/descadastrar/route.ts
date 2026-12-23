import { prisma } from "@/lib/prisma";
import { conferirDescadastro } from "@/lib/email";
import { log } from "@/lib/log";

/**
 * One-click unsubscribe (RFC 8058): Gmail/Yahoo/Apple chamam este endpoint
 * com POST quando o cliente clica em "Cancelar inscrição" no próprio app de
 * e-mail. Só desliga o marketing — e-mails transacionais continuam.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u");
  const t = url.searchParams.get("t");
  if (!conferirDescadastro(u, t)) {
    return Response.json({ ok: false }, { status: 400 });
  }
  await prisma.usuario.updateMany({
    where: { id: u!, emailMarketing: true },
    data: { emailMarketing: false, emailMarketingEm: new Date() },
  });
  log.info("email.descadastro", { usuarioId: u, via: "one-click" });
  return Response.json({ ok: true });
}

/** Navegador abrindo o link do cabeçalho: leva para a página com confirmação. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const destino = new URL("/descadastrar", url);
  destino.search = url.search;
  return Response.redirect(destino, 303);
}
