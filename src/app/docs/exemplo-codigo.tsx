"use client";

import { createContext, useContext, useState } from "react";
import { Tabs } from "@heroui/react";
import { BotaoCopiar } from "@/components/copiar";

export type Linguagem = "curl" | "node" | "python";

const ROTULOS: Record<Linguagem, string> = { curl: "cURL", node: "Node.js", python: "Python" };

const ContextoLinguagem = createContext<{
  linguagem: Linguagem;
  setLinguagem: (l: Linguagem) => void;
} | null>(null);

/** Trocar a linguagem num exemplo troca em todos da página. */
export function ProvedorLinguagem({ children }: { children: React.ReactNode }) {
  const [linguagem, setLinguagem] = useState<Linguagem>("curl");
  return <ContextoLinguagem.Provider value={{ linguagem, setLinguagem }}>{children}</ContextoLinguagem.Provider>;
}

export function BlocoCodigo({ codigo, rotulo }: { codigo: string; rotulo?: string }) {
  return (
    <div className="relative rounded-xl border border-border bg-surface-secondary">
      {rotulo && (
        <div className="px-3 pt-2 text-[11px] uppercase tracking-wide text-muted font-medium">{rotulo}</div>
      )}
      <div className="absolute right-1.5 top-1.5">
        <BotaoCopiar texto={codigo} rotulo="Copiar código" />
      </div>
      <pre className="mono text-xs leading-relaxed p-3 pr-12 overflow-x-auto">
        <code>{codigo}</code>
      </pre>
    </div>
  );
}

export function ExemploCodigo({ exemplos }: { exemplos: Record<Linguagem, string> }) {
  const ctx = useContext(ContextoLinguagem);
  const [local, setLocal] = useState<Linguagem>("curl");
  const linguagem = ctx?.linguagem ?? local;
  const setLinguagem = ctx?.setLinguagem ?? setLocal;

  return (
    <Tabs
      selectedKey={linguagem}
      onSelectionChange={(k) => setLinguagem(String(k) as Linguagem)}
      className="w-full"
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label="Linguagem do exemplo">
          {(Object.keys(ROTULOS) as Linguagem[]).map((l) => (
            <Tabs.Tab key={l} id={l}>
              {ROTULOS[l]}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
      {(Object.keys(ROTULOS) as Linguagem[]).map((l) => (
        <Tabs.Panel key={l} id={l} className="pt-2">
          <BlocoCodigo codigo={exemplos[l]} />
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}
