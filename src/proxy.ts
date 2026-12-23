import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const encoder = new TextEncoder();

async function lerSessao(req: NextRequest) {
  const token = req.cookies.get("sessao")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(
      token,
      encoder.encode(process.env.JWT_SECRET ?? "dev-secret-nao-use-em-producao"),
    );
    return payload as { sub?: string; papel?: "CLIENTE" | "ADMIN" };
  } catch {
    return null;
  }
}

/**
 * Só decide quem passa pela porta. Autorização de verdade (papel, bloqueio,
 * saldo) é refeita nas páginas e actions, porque o JWT não reflete mudanças
 * feitas depois que o cookie foi emitido.
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const sessao = await lerSessao(req);

  if (pathname === "/entrar" || pathname === "/cadastrar") {
    if (sessao) {
      return NextResponse.redirect(
        new URL(sessao.papel === "ADMIN" ? "/admin" : "/app", req.url),
      );
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/app") || pathname.startsWith("/admin")) {
    if (!sessao) {
      const destino = new URL("/entrar", req.url);
      destino.searchParams.set("voltar", pathname);
      return NextResponse.redirect(destino);
    }
    if (pathname.startsWith("/admin") && sessao.papel !== "ADMIN") {
      return NextResponse.redirect(new URL("/app", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*", "/entrar", "/cadastrar"],
};
