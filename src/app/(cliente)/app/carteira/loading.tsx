import { Card } from "@heroui/react";
import { Carregando, Esqueleto, EsqueletoCabecalho, EsqueletoLista } from "@/components/ui";

export default function CarregandoCarteira() {
  return (
    <Carregando rotulo="Carregando carteira…">
      <EsqueletoCabecalho />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-6" aria-hidden>
        <Card className="p-6 space-y-4">
          <Esqueleto className="h-4 w-28" />
          <Esqueleto className="h-12 w-48" />
          <Esqueleto className="h-10 w-full" />
        </Card>
        <Card className="p-6 space-y-4">
          <Esqueleto className="h-5 w-36" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Esqueleto key={i} className="h-8" />
            ))}
          </div>
          <Esqueleto className="h-10 w-full" />
          <Esqueleto className="h-10 w-full" />
        </Card>
      </div>
      <EsqueletoLista linhas={6} />
    </Carregando>
  );
}
