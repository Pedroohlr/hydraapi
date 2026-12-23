"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Separator } from "@heroui/react";
import { Icon } from "@iconify/react";

export type ItemNav = {
  href: string;
  rotulo: string;
  icone: string;
  /** Rota raiz da área: casa exato em vez de por prefixo. */
  exato?: boolean;
};

export function Shell({
  titulo,
  subtitulo,
  itens,
  rodape,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  itens: ItemNav[];
  rodape: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen">
      <aside className="w-64 shrink-0 border-r border-border flex flex-col p-4 gap-1">
        <div className="flex items-center gap-2 px-2 py-3 mb-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
          <img src="/logo-icone.svg" alt="" className="size-8 rounded-lg shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold leading-tight truncate">{titulo}</p>
            {subtitulo && <p className="text-muted text-xs truncate">{subtitulo}</p>}
          </div>
        </div>

        <nav className="flex flex-col gap-0.5 flex-1">
          {itens.map((item) => {
            const ativo = item.exato
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <NextLink
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  ativo
                    ? "bg-accent text-accent-foreground shadow-sm"
                    : "text-muted hover:bg-surface hover:text-foreground"
                }`}
              >
                <Icon icon={item.icone} className="size-4 shrink-0" />
                {item.rotulo}
              </NextLink>
            );
          })}
        </nav>

        <Separator className="my-2" />
        {rodape}
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto p-8">{children}</div>
      </main>
    </div>
  );
}
