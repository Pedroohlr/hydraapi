import { Card } from "@heroui/react";
import { Carregando, Esqueleto } from "@/components/ui";

export default function CarregandoPedido() {
  return (
    <Carregando rotulo="Carregando pedido…">
      <Esqueleto className="h-4 w-28" />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start" aria-hidden>
        <Card className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Esqueleto className="size-11 rounded-xl" />
            <div className="space-y-2">
              <Esqueleto className="h-5 w-32" />
              <Esqueleto className="h-3 w-44" />
            </div>
          </div>
          <Esqueleto className="h-8 w-64" />
          <Esqueleto className="h-24 w-full rounded-2xl" />
          <div className="flex gap-2">
            <Esqueleto className="h-10 w-32" />
            <Esqueleto className="h-10 w-44" />
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-4 space-y-2">
            <Esqueleto className="h-3 w-24" />
            <Esqueleto className="h-8 w-24" />
          </Card>
          <Card className="p-4 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <Esqueleto key={i} className="h-4 w-full" />
            ))}
          </Card>
        </div>
      </div>
    </Carregando>
  );
}
