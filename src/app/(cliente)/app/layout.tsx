import { Shell, type ItemNav } from "@/components/shell";
import { RodapeUsuario } from "@/components/rodape-usuario";
import { exigirUsuario } from "@/lib/guarda";
import { formatarCentavos, lerConfig, CHAVES_CONFIG } from "@/lib/precos";

// Saldo, pedidos e estoque mudam a cada requisição.
export const dynamic = "force-dynamic";

const ITENS: ItemNav[] = [
  { href: "/app", rotulo: "Visão geral", icone: "lucide:layout-dashboard", exato: true },
  { href: "/app/comprar", rotulo: "Loja", icone: "lucide:store" },
  { href: "/app/pedidos", rotulo: "Meus pedidos", icone: "lucide:inbox" },
  { href: "/app/carteira", rotulo: "Carteira", icone: "lucide:wallet" },
  { href: "/app/api", rotulo: "Minha API", icone: "lucide:key-round" },
  { href: "/app/suporte", rotulo: "Suporte", icone: "lucide:life-buoy" },
];

export default async function LayoutCliente({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);

  const itens =
    usuario.papel === "ADMIN"
      ? [...ITENS, { href: "/admin", rotulo: "Área administrativa", icone: "lucide:shield" }]
      : ITENS;

  return (
    <Shell
      titulo={nomeLoja}
      subtitulo="números & API"
      itens={itens}
      rodape={
        <RodapeUsuario
          nome={usuario.nome}
          email={usuario.email}
          papel={usuario.papel === "ADMIN" ? "Administrador" : "Cliente"}
          saldoFormatado={formatarCentavos(usuario.saldoCentavos)}
          hrefSaldo="/app/carteira"
        />
      }
    >
      {children}
    </Shell>
  );
}
