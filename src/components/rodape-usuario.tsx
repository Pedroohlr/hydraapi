"use client";

import NextLink from "next/link";
import { Avatar, Button } from "@heroui/react";
import { Icon } from "@iconify/react";
import { sair } from "@/app/(publico)/actions";

const LINKS_LEGAIS = [
  { href: "/termos", rotulo: "Termos" },
  { href: "/privacidade", rotulo: "Privacidade" },
  { href: "/reembolso", rotulo: "Reembolso" },
] as const;

/** Bloco de identidade + saldo no pé da sidebar. */
export function RodapeUsuario({
  nome,
  email,
  papel,
  saldoFormatado,
  hrefSaldo,
}: {
  nome: string;
  email: string;
  papel: string;
  saldoFormatado?: string;
  hrefSaldo?: string;
}) {
  return (
    <div className="space-y-2">
      {saldoFormatado && hrefSaldo && (
        <NextLink
          href={hrefSaldo}
          className="block rounded-lg bg-surface px-3 py-2.5 hover:bg-surface-hover transition-colors"
        >
          <span className="text-muted text-xs flex items-center gap-1.5">
            <Icon icon="lucide:wallet" className="size-3.5" />
            Seu saldo
          </span>
          <span className="mono text-lg font-semibold">{saldoFormatado}</span>
        </NextLink>
      )}

      <div className="flex items-center gap-2 px-2 py-1">
        <Avatar className="size-8">
          <Avatar.Fallback>{nome.slice(0, 2).toUpperCase()}</Avatar.Fallback>
        </Avatar>
        <div className="flex flex-col leading-tight overflow-hidden">
          <span className="text-sm font-medium truncate" title={email}>
            {nome}
          </span>
          <span className="text-muted text-xs">{papel}</span>
        </div>
      </div>

      <form action={sair}>
        <Button type="submit" variant="ghost" fullWidth className="justify-start gap-2.5 text-muted">
          <Icon icon="lucide:log-out" className="size-4" />
          Sair
        </Button>
      </form>

      <nav aria-label="Documentos legais" className="px-2 pt-1 text-[11px] text-muted">
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {LINKS_LEGAIS.map((l) => (
            <li key={l.href}>
              <NextLink href={l.href} target="_blank" rel="noopener" className="hover:text-foreground">
                {l.rotulo}
              </NextLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
