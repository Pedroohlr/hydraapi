import NextLink from "next/link";
import { Icone } from "./icone";
import { MenuMobile } from "./menu-mobile";

const MARCA = "Hydra";

const LINKS = [
  { href: "/#como-funciona", rotulo: "Como funciona" },
  { href: "/#precos", rotulo: "Preços" },
  { href: "/numero-virtual", rotulo: "Serviços" },
  { href: "/docs", rotulo: "API" },
  { href: "/#faq", rotulo: "Dúvidas" },
];

export function Marca() {
  return (
    <NextLink href="/" className="flex items-center gap-2 font-semibold" aria-label={`${MARCA} — início`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
      <img src="/logo-icone.svg" alt="" width={32} height={32} className="size-8 rounded-lg" />
      <span>{MARCA}</span>
    </NextLink>
  );
}

/**
 * Cabeçalho das páginas públicas. O menu mobile é um <details> nativo: abre
 * e fecha sem JavaScript, funciona antes da hidratação e é acessível.
 */
export function Cabecalho() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Marca />

        <nav aria-label="Principal" className="hidden md:flex items-center gap-1 text-sm">
          {LINKS.map((l) => (
            <NextLink
              key={l.href}
              href={l.href}
              className="px-3 py-2 rounded-lg text-muted hover:text-foreground transition-colors"
            >
              {l.rotulo}
            </NextLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          <NextLink href="/entrar" className="button button--ghost button--sm">
            Entrar
          </NextLink>
          <NextLink href="/cadastrar" className="button button--primary button--sm">
            Criar conta
          </NextLink>
        </div>

        <MenuMobile className="md:hidden group relative">
          <summary
            className="list-none [&::-webkit-details-marker]:hidden cursor-pointer size-10 -mr-2 flex items-center justify-center rounded-lg hover:bg-surface"
            aria-label="Abrir menu"
          >
            <Icone nome="menu" className="size-6 group-open:hidden" />
            <Icone nome="x" className="size-6 hidden group-open:block" />
          </summary>
          <div className="fixed left-0 right-0 top-16 border-b border-border bg-background px-4 pb-6 pt-2 shadow-xl">
            <nav aria-label="Menu" className="flex flex-col text-base">
              {LINKS.map((l) => (
                <NextLink
                  key={l.href}
                  href={l.href}
                  className="py-3 border-b border-separator text-foreground"
                >
                  {l.rotulo}
                </NextLink>
              ))}
            </nav>
            <div className="grid grid-cols-2 gap-3 pt-4">
              <NextLink href="/entrar" className="button button--secondary">
                Entrar
              </NextLink>
              <NextLink href="/cadastrar" className="button button--primary">
                Criar conta
              </NextLink>
            </div>
          </div>
        </MenuMobile>
      </div>
    </header>
  );
}
