import { usuarioAtual } from "@/lib/guarda";
import { IDS_MODELOS, previaModelo, type IdModelo } from "@/lib/email";

/**
 * Prévia de um modelo com os dados de exemplo, exatamente como chega na
 * caixa de entrada. `?formato=texto` mostra a versão em texto puro.
 */
export async function GET(req: Request, ctx: RouteContext<"/admin/emails/previa/[modelo]">) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.papel !== "ADMIN") return new Response("Não autorizado", { status: 403 });

  const { modelo } = await ctx.params;
  if (!IDS_MODELOS.includes(modelo as IdModelo)) return new Response("Modelo inexistente", { status: 404 });

  const p = await previaModelo(modelo as IdModelo);
  const texto = new URL(req.url).searchParams.get("formato") === "texto";
  const corpo = texto ? `Assunto: ${p.assunto}\n\n${p.texto}` : p.html;
  return new Response(corpo, {
    headers: {
      "Content-Type": texto ? "text/plain; charset=utf-8" : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
