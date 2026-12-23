"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@iconify/react";
import type { ProdutoComStatus } from "@/lib/produtos";

/**
 * Abas da loja com o status real de cada produto (vindo de `produtosDaLoja()`
 * no servidor). Produto "em breve" leva à página de lista de espera, nunca a
 * um fluxo de compra.
 */
export function AbasLoja({ produtos }: { produtos: ProdutoComStatus[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Produtos" className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto border-b border-border">
      <ul className="flex items-center gap-1 min-w-max pb-3">
        {produtos.map((produto) => {
          const ativo = pathname === produto.href || pathname.startsWith(`${produto.href}/`);
          const emBreve = produto.status !== "ativo";
          return (
            <li key={produto.id}>
              <NextLink
                href={produto.href}
                aria-current={ativo ? "page" : undefined}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  ativo
                    ? "bg-accent text-accent-foreground"
                    : emBreve
                      ? "text-muted/80 hover:bg-surface hover:text-muted"
                      : "text-muted hover:bg-surface hover:text-foreground"
                }`}
              >
                <Icon
                  icon={emBreve ? "lucide:lock" : produto.icone}
                  className="size-4 shrink-0"
                  aria-hidden
                />
                {produto.rotulo}
                {emBreve && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      ativo ? "bg-accent-foreground/15" : "bg-surface-secondary text-muted"
                    }`}
                  >
                    Em breve
                  </span>
                )}
              </NextLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
