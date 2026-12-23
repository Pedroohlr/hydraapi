import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@iconify/react";
import { AcompanharPedido, type PedidoCliente } from "@/components/acompanhar-pedido";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import type { Mensagem } from "@/lib/meusms";

export default async function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirUsuario();
  const { id } = await params;

  const pedido = await prisma.pedido.findFirst({
    // Esta tela só sabe acompanhar número — pedido de outro tipo cai em 404
    // até ganhar a própria tela (ver PRODUTOS_LOJA).
    where: { id, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
  });
  if (!pedido) notFound();

  const inicial: PedidoCliente = {
    id: pedido.id,
    produto: pedido.produto,
    servidor: pedido.servidor!,
    pais: pedido.pais,
    operadora: pedido.operadora,
    telefone: pedido.telefone,
    vendaCentavos: pedido.vendaCentavos,
    status: pedido.status,
    mensagens: pedido.mensagens as unknown as Mensagem[],
    recebeuSms: pedido.recebeuSms,
    estornado: pedido.estornadoEm !== null,
    expiraEm: pedido.expiraEm?.toISOString() ?? null,
    criadoEm: pedido.criadoEm.toISOString(),
  };

  return (
    <div className="space-y-6">
      <NextLink
        href="/app/pedidos"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" />
        Meus pedidos
      </NextLink>

      <AcompanharPedido inicial={inicial} />
    </div>
  );
}
