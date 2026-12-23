import { Carregando, Esqueleto, EsqueletoCabecalho, EsqueletoLista } from "@/components/ui";

export default function CarregandoPedidos() {
  return (
    <Carregando rotulo="Carregando pedidos…">
      <EsqueletoCabecalho />
      <div className="flex gap-2" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <Esqueleto key={i} className="h-8 w-24 rounded-full" />
        ))}
      </div>
      <EsqueletoLista linhas={8} />
    </Carregando>
  );
}
