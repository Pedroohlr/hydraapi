"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { PRODUTOS_LOJA } from "@/lib/dominio";

export function AbasLoja() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
      {PRODUTOS_LOJA.map((produto) => {
        const ativo = pathname === produto.href || pathname.startsWith(`${produto.href}/`);
        return (
          <NextLink
            key={produto.id}
            href={produto.href}
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              ativo
                ? "bg-accent text-accent-foreground"
                : "text-muted hover:bg-surface hover:text-foreground"
            }`}
          >
            <Icon icon={produto.icone} className="size-4 shrink-0" />
            {produto.rotulo}
            {!produto.disponivel && (
              <Chip size="sm" variant="soft" className="ml-0.5">
                Em breve
              </Chip>
            )}
          </NextLink>
        );
      })}
    </div>
  );
}
