import { Card } from "@heroui/react";
import { Carregando, Esqueleto, EsqueletoCabecalho, EsqueletoCartoes, EsqueletoLista } from "@/components/ui";

export default function CarregandoVisaoGeral() {
  return (
    <Carregando>
      <EsqueletoCabecalho />
      <EsqueletoCartoes />
      <div className="grid md:grid-cols-2 gap-4" aria-hidden>
        {[0, 1].map((i) => (
          <Card key={i} className="p-4 space-y-3">
            <Esqueleto className="h-5 w-32" />
            <Esqueleto className="h-6 w-48" />
            <Esqueleto className="h-12 w-full" />
          </Card>
        ))}
      </div>
      <EsqueletoLista linhas={4} />
    </Carregando>
  );
}
