import { Alert, Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, CartaoMetrica, Vazio } from "@/components/ui";
import { FormRecarga } from "@/components/form-recarga";
import { exigirUsuario } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, formatarCentavos, lerConfigNumero } from "@/lib/precos";
import { formatarDataHora } from "@/lib/dominio";

const ROTULO_TIPO: Record<string, { texto: string; cor: "success" | "danger" | "default" }> = {
  RECARGA: { texto: "Recarga", cor: "success" },
  COMPRA: { texto: "Compra", cor: "danger" },
  ESTORNO: { texto: "Devolução", cor: "success" },
  AJUSTE: { texto: "Ajuste", cor: "default" },
  BONUS: { texto: "Bônus", cor: "success" },
};

export default async function CarteiraPage({
  searchParams,
}: {
  searchParams: Promise<{ recarga?: string }>;
}) {
  const usuario = await exigirUsuario();
  const { recarga } = await searchParams;

  const [lancamentos, minimoCentavos, totalRecargas, totalGasto] = await Promise.all([
    prisma.lancamento.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { criadoEm: "desc" },
      take: 50,
    }),
    lerConfigNumero(CHAVES_CONFIG.recargaMinimaCentavos),
    prisma.lancamento.aggregate({
      where: { usuarioId: usuario.id, tipo: { in: ["RECARGA", "BONUS"] } },
      _sum: { centavos: true },
    }),
    prisma.lancamento.aggregate({
      where: { usuarioId: usuario.id, tipo: "COMPRA" },
      _sum: { centavos: true },
    }),
  ]);

  // COMPRA é negativo no ledger; o estorno já entra como crédito à parte.
  const gasto = Math.abs(totalGasto._sum.centavos ?? 0);

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Carteira"
        descricao="Seu saldo, as recargas e tudo que foi gasto ou devolvido."
      />

      {recarga === "ok" && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Pagamento recebido</Alert.Title>
            <Alert.Description>
              O crédito aparece em segundos, assim que a Stripe confirma. Se o saldo abaixo ainda
              não mudou, recarregue a página.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {recarga === "cancelada" && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>
              Pagamento cancelado — nada foi cobrado.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <CartaoMetrica
          icone="lucide:wallet"
          titulo="Saldo disponível"
          valor={formatarCentavos(usuario.saldoCentavos)}
        />
        <CartaoMetrica
          icone="lucide:arrow-down-to-line"
          titulo="Total recarregado"
          valor={formatarCentavos(totalRecargas._sum.centavos ?? 0)}
        />
        <CartaoMetrica
          icone="lucide:receipt"
          titulo="Total gasto"
          valor={formatarCentavos(gasto)}
          detalhe="Já descontadas as devoluções"
        />
      </div>

      <Card className="p-6 space-y-4">
        <div>
          <p className="font-medium text-sm">Adicionar saldo</p>
          <p className="text-muted text-sm">
            Mínimo de {formatarCentavos(minimoCentavos)} por recarga.
          </p>
        </div>
        <FormRecarga minimoCentavos={minimoCentavos} disponivel={stripeConfigurada()} />
      </Card>

      <section className="space-y-3">
        <h2 className="font-medium text-sm">Extrato</h2>
        {lancamentos.length === 0 ? (
          <Card className="p-4">
            <Vazio icone="lucide:scroll-text" texto="Nenhuma movimentação ainda." />
          </Card>
        ) : (
          <Card className="p-4">
            <Table>
              <Table.ScrollContainer>
                <Table.Content aria-label="Extrato da carteira">
                  <Table.Header>
                    <Table.Column isRowHeader>Quando</Table.Column>
                    <Table.Column>Tipo</Table.Column>
                    <Table.Column>Descrição</Table.Column>
                    <Table.Column>Valor</Table.Column>
                    <Table.Column>Saldo depois</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {lancamentos.map((l) => {
                      const tipo = ROTULO_TIPO[l.tipo] ?? { texto: l.tipo, cor: "default" as const };
                      const credito = l.centavos > 0;
                      return (
                        <Table.Row key={l.id}>
                          <Table.Cell className="text-xs text-muted whitespace-nowrap">
                            {formatarDataHora(l.criadoEm.toISOString())}
                          </Table.Cell>
                          <Table.Cell>
                            <Chip size="sm" color={tipo.cor} variant="soft">
                              {tipo.texto}
                            </Chip>
                          </Table.Cell>
                          <Table.Cell className="text-sm">{l.descricao}</Table.Cell>
                          <Table.Cell
                            className={`mono text-sm whitespace-nowrap ${
                              credito ? "text-success" : ""
                            }`}
                          >
                            {credito ? "+" : "−"}
                            {formatarCentavos(Math.abs(l.centavos))}
                          </Table.Cell>
                          <Table.Cell className="mono text-xs text-muted whitespace-nowrap">
                            {formatarCentavos(l.saldoDepoisCentavos)}
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>
          </Card>
        )}
      </section>

      <Card className="p-4 flex items-start gap-3">
        <Icon icon="lucide:shield-check" className="size-5 text-muted shrink-0 mt-0.5" />
        <p className="text-muted text-sm">
          Você só paga pelos números que recebem SMS. Quando o código não chega — por expiração,
          cancelamento ou número bloqueado — o valor volta sozinho para o seu saldo e aparece aqui
          como devolução.
        </p>
      </Card>
    </div>
  );
}
