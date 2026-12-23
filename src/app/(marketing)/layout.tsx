import { Cabecalho } from "@/components/marketing/cabecalho";
import { Rodape } from "@/components/marketing/rodape";
import { CapturaUtm } from "@/components/marketing/captura-utm";

/** Páginas públicas de conteúdo (mesmo header/footer da landing). */
export default function LayoutMarketing({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CapturaUtm />
      <Cabecalho />
      <main className="flex-1">{children}</main>
      <Rodape />
    </>
  );
}
