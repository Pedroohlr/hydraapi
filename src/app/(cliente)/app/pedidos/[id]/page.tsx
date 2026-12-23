import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@iconify/react";
import { AcompanharPedido } from "@/components/acompanhar-pedido";
import { serializarPedido } from "@/components/pedido-cliente";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { nomeServico, referencia } from "@/lib/dominio";

/** Hora do servidor no momento do render — base do contador de validade. */
function agoraIso() {
  return new Date().toISOString();
}

export async function generateMetadata({ params }: PageProps<"/app/pedidos/[id]">) {
  const { id } = await params;
  return { title: `Pedido ${referencia(id)}` };
}

export default async function PedidoPage({ params }: PageProps<"/app/pedidos/[id]">) {
  const usuario = await exigirUsuario();
  const { id } = await params;

  const pedido = await prisma.pedido.findFirst({
    where: { id, usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" },
  });
  if (!pedido) notFound();

  return (
    <div className="space-y-4 sm:space-y-6">
      <NextLink
        href="/app/pedidos"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground transition-colors"
        aria-label={`Voltar para Meus pedidos (pedido de ${nomeServico(pedido.produto)})`}
      >
        <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
        Meus pedidos
      </NextLink>

      <AcompanharPedido inicial={serializarPedido(pedido)} agoraServidor={agoraIso()} />
    </div>
  );
}
