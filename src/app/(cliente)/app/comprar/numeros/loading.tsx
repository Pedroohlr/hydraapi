import { Card } from "@heroui/react";
import { Carregando, Esqueleto, EsqueletoCabecalho } from "@/components/ui";

export default function CarregandoLoja() {
  return (
    <Carregando rotulo="Carregando serviços…">
      <EsqueletoCabecalho />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" aria-hidden>
        {[0, 1, 2].map((i) => (
          <Esqueleto key={i} className="h-16 rounded-xl" />
        ))}
      </div>
      <Esqueleto className="h-10 w-full sm:max-w-sm" />
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4" aria-hidden>
        {Array.from({ length: 9 }, (_, i) => (
          <Card key={i} className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <Esqueleto className="size-10 rounded-xl" />
              <div className="space-y-2 flex-1">
                <Esqueleto className="h-4 w-28" />
                <Esqueleto className="h-3 w-20" />
              </div>
            </div>
            <div className="flex items-end justify-between">
              <Esqueleto className="h-7 w-20" />
              <Esqueleto className="h-8 w-28" />
            </div>
          </Card>
        ))}
      </div>
    </Carregando>
  );
}
