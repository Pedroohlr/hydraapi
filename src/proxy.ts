import { NextResponse, type NextRequest } from "next/server";
import {
  NOME_COOKIE_SESSAO,
  assinarSessao,
  lerTokenSessao,
  opcoesCookieSessao,
  sessaoDeveRenovar,
} from "@/lib/auth";

/**
 * Porteiro de /app e /admin. Faz três coisas:
 *
 * 1. Sem JWT válido (assinatura HS256, expiração, teto de vida) → /entrar.
 *    Falha fechada: sem JWT_SECRET em produção nenhum token é aceito.
 *    A revogação por `sessaoVersao` precisa do banco e é refeita em
 *    `usuarioAtual` (guarda.ts) — aqui só a porta.
 * 2. Renovação deslizante: passou da metade dos 14 dias, reemite o cookie
 *    com a mesma `ver` e o mesmo `ini` (o teto absoluto continua valendo).
 * 3. CSP com nonce nas áreas logadas (que já são dinâmicas). O resto do site
 *    usa a CSP estática do next.config.ts, que permite ISR/estático.
 */

const AREA_PROTEGIDA = /^\/(app|admin)(\/|$)/;

function montarCsp(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    // 'strict-dynamic': os chunks carregados pelos scripts com nonce herdam a confiança.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Atributos style="" (HeroUI/React Aria posicionam popovers assim) não aceitam nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!AREA_PROTEGIDA.test(pathname)) return NextResponse.next();

  const sessao = await lerTokenSessao(req.cookies.get(NOME_COOKIE_SESSAO)?.value);

  if (!sessao) {
    const destino = new URL("/entrar", req.url);
    destino.searchParams.set("voltar", `${pathname}${search}`);
    const resposta = NextResponse.redirect(destino);
    // Cookie inválido/expirado: limpa para não ficar sendo reenviado.
    if (req.cookies.has(NOME_COOKIE_SESSAO)) {
      // `__Host-` só é apagado com os mesmos atributos (Secure, Path=/).
      resposta.cookies.set(NOME_COOKIE_SESSAO, "", { ...opcoesCookieSessao(), maxAge: 0 });
    }
    return resposta;
  }

  if (pathname.startsWith("/admin") && sessao.papel !== "ADMIN") {
    return NextResponse.redirect(new URL("/app", req.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = montarCsp(nonce);

  // O Next lê o nonce do cabeçalho CSP da REQUISIÇÃO e o aplica nos próprios scripts.
  const cabecalhos = new Headers(req.headers);
  cabecalhos.set("x-nonce", nonce);
  cabecalhos.set("Content-Security-Policy", csp);

  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set("Content-Security-Policy", csp);
  resposta.headers.set("X-Robots-Tag", "noindex, nofollow");

  if (sessaoDeveRenovar(sessao)) {
    try {
      const token = await assinarSessao({
        sub: sessao.sub,
        papel: sessao.papel,
        email: sessao.email,
        ver: sessao.ver,
        ini: sessao.ini,
      });
      resposta.cookies.set(NOME_COOKIE_SESSAO, token, opcoesCookieSessao());
    } catch {
      // Sem segredo não chegaria aqui; renovação nunca bloqueia a navegação.
    }
  }

  return resposta;
}

export const config = {
  // `/app/:path*` casa também `/app` (zero segmentos) e não casa `/application`.
  matcher: ["/app/:path*", "/admin/:path*"],
};
