import { Shell, type ItemNav } from "@/components/shell";
import { RodapeUsuario } from "@/components/rodape-usuario";
import { exigirAdmin } from "@/lib/guarda";

export const dynamic = "force-dynamic";

const ITENS: ItemNav[] = [
  { href: "/admin", rotulo: "Visão geral", icone: "lucide:layout-dashboard", exato: true },
  { href: "/admin/precos", rotulo: "Preços", icone: "lucide:tags" },
  { href: "/admin/pedidos", rotulo: "Pedidos", icone: "lucide:inbox" },
  { href: "/admin/usuarios", rotulo: "Clientes", icone: "lucide:users" },
  { href: "/admin/suporte", rotulo: "Suporte", icone: "lucide:life-buoy" },
  { href: "/admin/config", rotulo: "Configurações", icone: "lucide:settings" },
  { href: "/app", rotulo: "Ver como cliente", icone: "lucide:external-link" },
];

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const admin = await exigirAdmin();

  return (
    <Shell
      titulo="Administração"
      subtitulo="painel do operador"
      itens={ITENS}
      rodape={
        <RodapeUsuario
          nome={admin.nome}
          email={admin.email}
          papel="Administrador"
        />
      }
    >
      {children}
    </Shell>
  );
}
