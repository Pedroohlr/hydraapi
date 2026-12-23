import { Carregando, EsqueletoCabecalho, EsqueletoLista } from "@/components/ui";

export default function CarregandoSuporte() {
  return (
    <Carregando rotulo="Carregando chamados…">
      <EsqueletoCabecalho />
      <EsqueletoLista linhas={5} />
    </Carregando>
  );
}
