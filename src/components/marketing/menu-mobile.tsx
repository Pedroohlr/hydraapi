"use client";

import { useRef } from "react";

/**
 * <details> que fecha sozinho ao tocar num link (inclusive âncoras da mesma
 * página, que não trocam de rota). Sem JS ainda abre/fecha normalmente.
 */
export function MenuMobile({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className={className}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false;
      }}
    >
      {children}
    </details>
  );
}
