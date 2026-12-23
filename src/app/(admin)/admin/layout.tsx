import { Shell, type ItemNav } from "@/components/shell";
import { RodapeUsuario } from "@/components/rodape-usuario";
import { exigirAdmin } from "@/lib/guarda";
import { ticketsAguardandoResposta } from "@/lib/metricas";

export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const admin = await exigirAdmin();

  // Contador no menu: tickets abertos cuja última mensagem é do cliente.
  // Falha aqui nunca derruba o admin inteiro.
  const aguardando = await ticketsAguardandoResposta().catch(() => 0);

  const itens: ItemNav[] = [
    { href: "/admin", rotulo: "Visão geral", icone: "lucide:layout-dashboard", exato: true },
    { href: "/admin/pedidos", rotulo: "Pedidos", icone: "lucide:inbox" },
    { href: "/admin/pagamentos", rotulo: "Pagamentos", icone: "lucide:credit-card" },
    { href: "/admin/usuarios", rotulo: "Clientes", icone: "lucide:users" },
    { href: "/admin/fornecedor", rotulo: "Fornecedor", icone: "lucide:server" },
    { href: "/admin/precos", rotulo: "Preços", icone: "lucide:tags" },
    {
      href: "/admin/suporte",
      rotulo: aguardando > 0 ? `Suporte (${aguardando > 99 ? "99+" : aguardando})` : "Suporte",
      icone: "lucide:life-buoy",
    },
    { href: "/admin/emails", rotulo: "E-mails", icone: "lucide:mail" },
    { href: "/admin/status", rotulo: "Status", icone: "lucide:activity" },
    { href: "/admin/auditoria", rotulo: "Auditoria", icone: "lucide:scroll-text" },
    { href: "/admin/config", rotulo: "Configurações", icone: "lucide:settings" },
    { href: "/app", rotulo: "Ver como cliente", icone: "lucide:external-link" },
  ];

  return (
    <Shell
      titulo="Administração"
      subtitulo="painel do operador"
      itens={itens}
      rodape={<RodapeUsuario nome={admin.nome} email={admin.email} papel="Administrador" />}
    >
      {children}
    </Shell>
  );
}
