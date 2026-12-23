import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Card, Chip, Separator } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { STATUS_PAGAMENTO, rotuloMetodo } from "@/components/carteira-rotulos";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { CHAVES_CONFIG, lerConfig } from "@/lib/precos";
import { referencia } from "@/lib/dominio";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";

export const metadata = { title: "Recibo de recarga" };

export default async function ReciboPage({ params }: PageProps<"/app/carteira/recibo/[id]">) {
  const usuario = await exigirUsuario();
  const { id } = await params;

  const [pagamento, nomeLoja] = await Promise.all([
    prisma.pagamento.findFirst({
      where: { id, usuarioId: usuario.id, status: { in: ["PAGO", "REEMBOLSADO"] } },
    }),
    lerConfig(CHAVES_CONFIG.nomeLoja),
  ]);
  if (!pagamento) notFound();

  const status = STATUS_PAGAMENTO[pagamento.status] ?? { texto: pagamento.status, cor: "default" as const };
  const metodo = rotuloMetodo(pagamento.metodo);

  return (
    <div className="space-y-4 sm:space-y-6 max-w-xl">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <NextLink
          href="/app/carteira"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
        >
          <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
          Carteira
        </NextLink>
        <BotaoImprimir />
      </div>

      <Card className="p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- svg estático */}
            <img src="/logo-icone.svg" alt="" className="size-10 rounded-lg" />
            <div>
              <p className="font-semibold">{nomeLoja}</p>
              <p className="text-muted text-xs">Recibo de recarga</p>
            </div>
          </div>
          <Chip size="sm" variant="soft" color={status.cor}>
            {status.texto}
          </Chip>
        </div>

        <div>
          <p className="text-muted text-sm">Valor creditado</p>
          <p className="mono text-4xl font-semibold tracking-tight">
            {formatarCentavos(pagamento.centavos)}
          </p>
          {pagamento.reembolsadoCentavos > 0 && (
            <p className="text-muted text-sm">
              Reembolsado: <span className="mono">{formatarCentavos(pagamento.reembolsadoCentavos)}</span>
            </p>
          )}
        </div>

        <Separator />

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
          <dt className="text-muted">Recibo</dt>
          <dd className="mono text-right">{referencia(pagamento.id)}</dd>
          <dt className="text-muted">Data do pagamento</dt>
          <dd className="text-right">{formatarDataHora(pagamento.pagoEm ?? pagamento.criadoEm)}</dd>
          {metodo && (
            <>
              <dt className="text-muted">Forma de pagamento</dt>
              <dd className="text-right">{metodo}</dd>
            </>
          )}
          <dt className="text-muted">Cliente</dt>
          <dd className="text-right break-all">
            {usuario.nome}
            <br />
            <span className="text-muted">{usuario.email}</span>
          </dd>
          <dt className="text-muted">Descrição</dt>
          <dd className="text-right">Créditos {nomeLoja} (saldo pré-pago)</dd>
        </dl>

        <p className="text-muted text-xs">
          Horários no fuso de Brasília. Guarde este recibo para seu controle.
        </p>
      </Card>
    </div>
  );
}
