import type { Metadata } from "next";
import NextLink from "next/link";
import { CapturaUtm } from "@/components/marketing/captura-utm";

// Telas de login, cadastro e links de e-mail: nada aqui deve ir para busca.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function LayoutPublico({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 px-4 py-10">
      {/* Quem chega direto em /cadastrar?utm_... também tem a origem registrada. */}
      <CapturaUtm />
      <NextLink href="/" aria-label="Página inicial" className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
        <img src="/logo-icone.svg" alt="" className="size-9 rounded-lg" />
      </NextLink>
      {children}
    </main>
  );
}
