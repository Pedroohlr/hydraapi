import NextLink from "next/link";
import { Icon } from "@iconify/react";
import { Shell, type ItemNav } from "@/components/shell";
import { RodapeUsuario } from "@/components/rodape-usuario";
import { exigirUsuario } from "@/lib/guarda";
import { lerConfig, CHAVES_CONFIG } from "@/lib/precos";
import { formatarCentavos } from "@/lib/formato";

// Saldo, pedidos e estoque mudam a cada requisição.
export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

const ITENS: ItemNav[] = [
  { href: "/app", rotulo: "Visão geral", icone: "lucide:layout-dashboard", exato: true },
  { href: "/app/comprar", rotulo: "Comprar número", icone: "lucide:store" },
  { href: "/app/pedidos", rotulo: "Meus pedidos", icone: "lucide:inbox" },
  { href: "/app/carteira", rotulo: "Carteira", icone: "lucide:wallet" },
  { href: "/app/api", rotulo: "API", icone: "lucide:key-round" },
  { href: "/app/conta", rotulo: "Minha conta", icone: "lucide:user-round" },
  { href: "/app/suporte", rotulo: "Suporte", icone: "lucide:life-buoy" },
];

export default async function LayoutCliente({ children }: LayoutProps<"/app">) {
  const usuario = await exigirUsuario();
  const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);
  const saldo = formatarCentavos(usuario.saldoCentavos);

  const itens =
    usuario.papel === "ADMIN"
      ? [...ITENS, { href: "/admin", rotulo: "Área administrativa", icone: "lucide:shield" }]
      : ITENS;

  return (
    <Shell
      titulo={nomeLoja}
      subtitulo="Números para SMS"
      itens={itens}
      hrefInicio="/app"
      destaqueTopo={
        <NextLink
          href="/app/carteira"
          className="mono inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold hover:bg-surface-secondary transition-colors"
          aria-label={`Saldo: ${saldo}. Abrir carteira`}
        >
          <Icon icon="lucide:wallet" className="size-4 text-muted" aria-hidden />
          {saldo}
        </NextLink>
      }
      rodape={
        <RodapeUsuario
          nome={usuario.nome}
          email={usuario.email}
          papel={usuario.papel === "ADMIN" ? "Administrador" : "Cliente"}
          saldoFormatado={saldo}
          hrefSaldo="/app/carteira"
        />
      }
    >
      {children}
    </Shell>
  );
}
