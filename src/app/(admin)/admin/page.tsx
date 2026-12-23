import NextLink from "next/link";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, CartaoMetrica, Vazio } from "@/components/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarCentavos } from "@/lib/precos";
import { obterSaldo } from "@/lib/meusms";
import { stripeConfigurada } from "@/lib/stripe";
import { formatarDataHora, infoStatusLocal, nomeServico } from "@/lib/dominio";

export default async function VisaoGeralAdmin() {
  await exigirAdmin();

  const inicioDoMes = new Date();
  inicioDoMes.setDate(1);
  inicioDoMes.setHours(0, 0, 0, 0);

  const [
    clientes,
    clientesNovos,
    saldoDevido,
    recargasMes,
    vendasMes,
    estornosMes,
    ativos,
    recentes,
    regrasAtivas,
  ] = await Promise.all([
    prisma.usuario.count({ where: { papel: "CLIENTE" } }),
    prisma.usuario.count({ where: { criadoEm: { gte: inicioDoMes } } }),
    // Soma dos saldos é passivo: dinheiro recebido que ainda não virou venda.
    prisma.usuario.aggregate({ _sum: { saldoCentavos: true } }),
    prisma.lancamento.aggregate({
      where: { tipo: "RECARGA", criadoEm: { gte: inicioDoMes } },
      _sum: { centavos: true },
    }),
    prisma.pedido.aggregate({
      where: { criadoEm: { gte: inicioDoMes }, estornadoEm: null },
      _sum: { vendaCentavos: true, custoCentavos: true },
      _count: true,
    }),
    prisma.lancamento.aggregate({
      where: { tipo: "ESTORNO", criadoEm: { gte: inicioDoMes } },
      _sum: { centavos: true },
    }),
    prisma.pedido.count({ where: { status: { in: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] } } }),
    prisma.pedido.findMany({
      orderBy: { criadoEm: "desc" },
      take: 10,
      include: { usuario: { select: { nome: true, email: true } } },
    }),
    prisma.precoServico.count({ where: { ativo: true } }),
  ]);

  const vendaMes = vendasMes._sum.vendaCentavos ?? 0;
  const custoMes = vendasMes._sum.custoCentavos ?? 0;
  const margemMes = vendaMes - custoMes;
  const margemPct = vendaMes > 0 ? Math.round((margemMes / vendaMes) * 100) : null;

  // Saldo real no fornecedor: se ele acabar, nenhuma compra passa.
  let saldoFornecedor: string | null = null;
  let erroFornecedor: string | null = null;
  try {
    const saldo = await obterSaldo();
    saldoFornecedor = saldo.balance;
  } catch (e) {
    erroFornecedor = e instanceof Error ? e.message : "indisponível";
  }

  const saldoFornecedorCentavos =
    saldoFornecedor !== null ? Math.round(Number(saldoFornecedor) * 100) : null;
  const passivo = saldoDevido._sum.saldoCentavos ?? 0;

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Visão geral"
        descricao="Receita, margem e o que precisa da sua atenção."
      />

      {!stripeConfigurada() && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Stripe não configurada</Alert.Title>
            <Alert.Description>
              Sem STRIPE_SECRET_KEY no ambiente, nenhum cliente consegue recarregar. Veja o passo
              a passo em Configurações.
            </Alert.Description>
          </Alert.Content>
          <NextLink href="/admin/config" className="button button--primary button--sm">
            Configurar
          </NextLink>
        </Alert>
      )}

      {regrasAtivas === 0 && (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Nenhum serviço à venda</Alert.Title>
            <Alert.Description>
              O catálogo do cliente está vazio até você definir o preço de pelo menos um serviço.
            </Alert.Description>
          </Alert.Content>
          <NextLink href="/admin/precos" className="button button--primary button--sm">
            Definir preços
          </NextLink>
        </Alert>
      )}

      {saldoFornecedorCentavos !== null && saldoFornecedorCentavos < passivo && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Saldo no fornecedor abaixo do que você deve aos clientes</Alert.Title>
            <Alert.Description>
              Seus clientes têm {formatarCentavos(passivo)} em crédito, e há apenas{" "}
              {formatarCentavos(saldoFornecedorCentavos)} na sua conta do meusms. Recarregue lá
              para não travar as compras.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <CartaoMetrica
          icone="lucide:trending-up"
          titulo="Vendas no mês"
          valor={formatarCentavos(vendaMes)}
          detalhe={`${vendasMes._count} números`}
        />
        <CartaoMetrica
          icone="lucide:percent"
          titulo="Margem no mês"
          valor={formatarCentavos(margemMes)}
          detalhe={margemPct === null ? "sem vendas" : `${margemPct}% sobre a venda`}
        />
        <CartaoMetrica
          icone="lucide:arrow-down-to-line"
          titulo="Recargas no mês"
          valor={formatarCentavos(recargasMes._sum.centavos ?? 0)}
          detalhe="Entrada de caixa"
        />
        <CartaoMetrica
          icone="lucide:users"
          titulo="Clientes"
          valor={clientes}
          detalhe={`${clientesNovos} novos neste mês`}
        />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <p className="text-muted text-sm flex items-center justify-between">
            Crédito em poder dos clientes
            <Icon icon="lucide:piggy-bank" className="size-4" />
          </p>
          <p className="mono text-2xl font-semibold">{formatarCentavos(passivo)}</p>
          <p className="text-muted text-xs">
            Dinheiro já recebido que ainda não virou venda. É passivo: eles podem gastar a
            qualquer momento.
          </p>
        </Card>

        <Card className="p-4 space-y-2">
          <p className="text-muted text-sm flex items-center justify-between">
            Saldo no fornecedor
            <Icon icon="lucide:server" className="size-4" />
          </p>
          <p className="mono text-2xl font-semibold">
            {saldoFornecedorCentavos !== null
              ? formatarCentavos(saldoFornecedorCentavos)
              : "indisponível"}
          </p>
          <p className="text-muted text-xs">
            {erroFornecedor
              ? erroFornecedor
              : "Sua conta no meusms. Precisa cobrir o crédito dos clientes."}
          </p>
        </Card>

        <Card className="p-4 space-y-2">
          <p className="text-muted text-sm flex items-center justify-between">
            Devolvido no mês
            <Icon icon="lucide:undo-2" className="size-4" />
          </p>
          <p className="mono text-2xl font-semibold">
            {formatarCentavos(estornosMes._sum.centavos ?? 0)}
          </p>
          <p className="text-muted text-xs">
            Números que não receberam SMS. O fornecedor devolve o custo correspondente.
          </p>
        </Card>
      </div>

      {ativos > 0 && (
        <Card className="p-4 flex items-center gap-3">
          <Icon icon="lucide:signal" className="size-5 text-accent shrink-0" />
          <p className="text-sm">
            <strong>{ativos}</strong> {ativos === 1 ? "número ativo" : "números ativos"} agora,
            aguardando SMS.
          </p>
        </Card>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-sm">Últimos pedidos</h2>
          <NextLink href="/admin/pedidos" className="text-sm text-muted hover:text-foreground">
            Ver todos
          </NextLink>
        </div>

        {recentes.length === 0 ? (
          <Card className="p-4">
            <Vazio icone="lucide:inbox" texto="Nenhum pedido ainda." />
          </Card>
        ) : (
          <Card className="divide-y divide-separator p-0 overflow-hidden">
            {recentes.map((pedido) => {
              const status = infoStatusLocal(pedido.status);
              const margem = pedido.estornadoEm
                ? 0
                : pedido.vendaCentavos - pedido.custoCentavos;
              return (
                <div key={pedido.id} className="flex items-center gap-4 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {nomeServico(pedido.produto)}
                      <span className="text-muted font-normal"> · {pedido.usuario.nome}</span>
                    </p>
                    <p className="text-muted text-xs truncate">{pedido.usuario.email}</p>
                  </div>
                  <span className="text-xs text-muted hidden md:block">
                    {formatarDataHora(pedido.criadoEm.toISOString())}
                  </span>
                  <span className="mono text-sm">{formatarCentavos(pedido.vendaCentavos)}</span>
                  <span
                    className={`mono text-xs hidden sm:block ${
                      margem > 0 ? "text-success" : "text-muted"
                    }`}
                    title="Margem"
                  >
                    {pedido.estornadoEm ? "devolvido" : `+${formatarCentavos(margem)}`}
                  </span>
                  <Chip size="sm" color={status.cor} variant="soft">
                    {status.rotulo}
                  </Chip>
                </div>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
}
