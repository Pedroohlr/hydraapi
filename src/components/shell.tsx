"use client";

import { useState } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Button, Drawer, Separator } from "@heroui/react";
import { Icon } from "@iconify/react";
// Ícones embutidos (sem depender de rede). O Shell é o primeiro client
// component de /app e /admin, então registrar aqui cobre as duas áreas
// mesmo que o layout raiz deixe de importar o pacote.
import "@/lib/icons-bootstrap";
import "@/components/icones-extras";

export type ItemNav = {
  href: string;
  rotulo: string;
  icone: string;
  /** Rota raiz da área: casa exato em vez de por prefixo. */
  exato?: boolean;
  /** Contador de pendências (ex.: chamados não lidos). */
  badge?: number;
};

function estaAtivo(item: ItemNav, pathname: string) {
  return item.exato
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Casca das áreas logadas. Desktop: sidebar fixa. Mobile: barra no topo com
 * menu em gaveta. A API de props é a mesma para cliente e admin; `destaqueTopo`
 * (opcional) aparece na barra do mobile — o cliente usa para o saldo.
 */
export function Shell({
  titulo,
  subtitulo,
  itens,
  rodape,
  destaqueTopo,
  hrefInicio,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  itens: ItemNav[];
  rodape: React.ReactNode;
  destaqueTopo?: React.ReactNode;
  /** Para onde a logo leva. Padrão: o primeiro item do menu (início da área). */
  hrefInicio?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuAberto, setMenuAberto] = useState(false);
  const inicio = hrefInicio ?? itens[0]?.href ?? "/";
  const atual = itens.find((item) => estaAtivo(item, pathname));

  const marca = (
    <NextLink
      href={inicio}
      className="flex items-center gap-2.5 rounded-lg px-2 py-2 min-w-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`${titulo} — início`}
      onClick={() => setMenuAberto(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
      <img src="/logo-icone.svg" alt="" className="size-8 rounded-lg shrink-0" />
      <span className="min-w-0">
        <span className="block font-semibold leading-tight truncate">{titulo}</span>
        {subtitulo && <span className="block text-muted text-xs truncate">{subtitulo}</span>}
      </span>
    </NextLink>
  );

  const navegacao = (
    <nav aria-label="Menu principal" className="flex flex-col gap-0.5">
      {itens.map((item) => {
        const ativo = estaAtivo(item, pathname);
        return (
          <NextLink
            key={item.href}
            href={item.href}
            aria-current={ativo ? "page" : undefined}
            onClick={() => setMenuAberto(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 lg:py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
              ativo
                ? "bg-accent text-accent-foreground shadow-sm"
                : "text-muted hover:bg-surface hover:text-foreground"
            }`}
          >
            <Icon icon={item.icone} className="size-4 shrink-0" aria-hidden />
            {item.rotulo}
            {item.badge ? (
              <span
                className="ml-auto rounded-full bg-warning px-1.5 text-[10px] font-semibold text-warning-foreground"
                aria-label={`${item.badge} pendentes`}
              >
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            ) : null}
          </NextLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-dvh w-full">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-foreground"
      >
        Pular para o conteúdo
      </a>

      {/* Desktop */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col gap-1 border-r border-border p-4 sticky top-0 h-dvh overflow-y-auto">
        <div className="mb-3">{marca}</div>
        <div className="flex-1">{navegacao}</div>
        <Separator className="my-2" />
        {rodape}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/85 backdrop-blur-md px-3 h-14">
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            aria-label="Abrir menu"
            aria-expanded={menuAberto}
            onPress={() => setMenuAberto(true)}
          >
            <Icon icon="lucide:menu" className="size-5" />
          </Button>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{atual?.rotulo ?? titulo}</p>
          </div>
          {destaqueTopo}
        </header>

        <Drawer.Backdrop isOpen={menuAberto} onOpenChange={setMenuAberto}>
          <Drawer.Content placement="left" className="lg:hidden">
            <Drawer.Dialog aria-label="Menu" className="w-[min(20rem,86vw)] h-full flex flex-col">
              <Drawer.Header className="flex items-center justify-between gap-2">
                {marca}
                <Drawer.CloseTrigger aria-label="Fechar menu" />
              </Drawer.Header>
              <Drawer.Body className="flex flex-col gap-1">{navegacao}</Drawer.Body>
              <Drawer.Footer className="flex-col items-stretch">
                <Separator className="mb-2" />
                {rodape}
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>

        <main id="conteudo" className="flex-1 min-w-0">
          <div className="max-w-6xl mx-auto px-4 py-5 sm:px-6 sm:py-8 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
