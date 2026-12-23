import NextLink from "next/link";
import { Card } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { FormNovoTicket, type PedidoParaTicket } from "@/components/form-novo-ticket";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { nomeServico, pedidoEmCurso } from "@/lib/dominio";

export const metadata = { title: "Novo chamado" };

const CAMPOS = {
  id: true,
  produto: true,
  telefone: true,
  vendaCentavos: true,
  criadoEm: true,
  status: true,
  estornadoEm: true,
  motivoEstorno: true,
  recebeuSms: true,
} as const;

export default async function NovoTicketPage({ searchParams }: PageProps<"/app/suporte/novo">) {
  const usuario = await exigirUsuario();
  const sp = await searchParams;
  const pedidoInicial = typeof sp.pedido === "string" ? sp.pedido.slice(0, 40) : undefined;
  const categoriaInicial =
    typeof sp.categoria === "string" ? sp.categoria : pedidoInicial ? "sms" : undefined;

  const pedidos = await prisma.pedido.findMany({
    where: { usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL", status: { not: "CRIANDO" } },
    orderBy: { criadoEm: "desc" },
    take: 15,
    select: CAMPOS,
  });

  // Pedido vindo por link e mais antigo que os últimos: entra também.
  if (pedidoInicial && !pedidos.some((p) => p.id === pedidoInicial)) {
    const extra = await prisma.pedido.findFirst({
      where: { id: pedidoInicial, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
      select: CAMPOS,
    });
    if (extra) pedidos.unshift(extra);
  }

  const opcoes: PedidoParaTicket[] = pedidos.map((p) => ({
    id: p.id,
    servico: nomeServico(p.produto),
    telefone: p.telefone,
    vendaCentavos: p.vendaCentavos,
    criadoEm: p.criadoEm.toISOString(),
    emCurso: pedidoEmCurso(p.status),
    estornadoEm: p.estornadoEm?.toISOString() ?? null,
    motivoEstorno: p.motivoEstorno,
    recebeuSms: p.recebeuSms,
  }));

  return (
    <div className="space-y-5 sm:space-y-6 max-w-2xl">
      <NextLink
        href="/app/suporte"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
        Suporte
      </NextLink>
      <Cabecalho
        titulo="Novo chamado"
        descricao="Conte o que está acontecendo. Quanto mais detalhe, mais rápido resolvemos."
      />
      <Card className="p-4 sm:p-6">
        <FormNovoTicket
          pedidos={opcoes}
          pedidoInicial={pedidoInicial}
          categoriaInicial={categoriaInicial}
        />
      </Card>
    </div>
  );
}
