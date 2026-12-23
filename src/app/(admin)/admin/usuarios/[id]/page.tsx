import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, CartaoMetrica, Vazio } from "@/components/ui";
import { ConfirmForm } from "@/components/confirm-form";
import { AjusteSaldo } from "@/components/admin-ajuste-saldo";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { conferirSaldo } from "@/lib/carteira";
import { formatarCentavos } from "@/lib/precos";
import { formatarDataHora, formatarTelefone, infoStatusLocal, nomeServico } from "@/lib/dominio";
import { alternarBloqueio, alternarPapel } from "../../actions";

export default async function UsuarioPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await exigirAdmin();
  const { id } = await params;

  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) notFound();

  const [lancamentos, pedidos, pagamentos, totais, auditoria] = await Promise.all([
    prisma.lancamento.findMany({
      where: { usuarioId: id },
      orderBy: { criadoEm: "desc" },
      take: 30,
    }),
    prisma.pedido.findMany({
      where: { usuarioId: id },
      orderBy: { criadoEm: "desc" },
      take: 15,
    }),
    prisma.pagamento.count({ where: { usuarioId: id, status: "PAGO" } }),
    prisma.pedido.aggregate({
      where: { usuarioId: id, estornadoEm: null },
      _sum: { vendaCentavos: true, custoCentavos: true },
      _count: true,
    }),
    conferirSaldo(id),
  ]);

  const receita = totais._sum.vendaCentavos ?? 0;
  const custo = totais._sum.custoCentavos ?? 0;
  const ehProprioAdmin = usuario.id === admin.id;

  return (
    <div className="space-y-6">
      <NextLink
        href="/admin/usuarios"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
      >
        <Icon icon="lucide:arrow-left" className="size-4" />
        Clientes
      </NextLink>

      <Cabecalho
        titulo={usuario.nome}
        descricao={usuario.email}
        acoes={
          <div className="flex flex-wrap items-center gap-2">
            <AjusteSaldo
              usuarioId={usuario.id}
              nome={usuario.nome}
              saldoCentavos={usuario.saldoCentavos}
            />

            {!ehProprioAdmin && (
              <>
                <ConfirmForm
                  action={alternarBloqueio.bind(null, usuario.id, undefined)}
                  confirmMessage={
                    usuario.bloqueadoEm
                      ? `Reativar a conta de ${usuario.nome}?`
                      : `Suspender ${usuario.nome}? Ele continua vendo o histórico, mas não compra nem recarrega.`
                  }
                >
                  <button
                    type="submit"
                    className={`button button--sm ${
                      usuario.bloqueadoEm ? "button--secondary" : "button--danger"
                    }`}
                  >
                    <Icon
                      icon={usuario.bloqueadoEm ? "lucide:unlock" : "lucide:ban"}
                      className="size-4"
                    />
                    {usuario.bloqueadoEm ? "Reativar conta" : "Suspender"}
                  </button>
                </ConfirmForm>

                <ConfirmForm
                  action={alternarPapel.bind(null, usuario.id)}
                  confirmMessage={
                    usuario.papel === "ADMIN"
                      ? `Tirar o acesso de administrador de ${usuario.nome}?`
                      : `Tornar ${usuario.nome} administrador? Ele poderá mudar preços e saldos.`
                  }
                >
                  <button type="submit" className="button button--ghost button--sm">
                    <Icon icon="lucide:shield" className="size-4" />
                    {usuario.papel === "ADMIN" ? "Remover admin" : "Tornar admin"}
                  </button>
                </ConfirmForm>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {usuario.bloqueadoEm ? (
          <Chip size="sm" color="danger" variant="soft">
            Suspensa em {formatarDataHora(usuario.bloqueadoEm.toISOString())}
          </Chip>
        ) : (
          <Chip size="sm" color="success" variant="soft">
            Conta ativa
          </Chip>
        )}
        {usuario.papel === "ADMIN" && (
          <Chip size="sm" variant="soft">
            Administrador
          </Chip>
        )}
        <Chip size="sm" variant="soft">
          {usuario.emailVerificadoEm ? "E-mail verificado" : "E-mail não verificado"}
        </Chip>
        <Chip size="sm" variant="soft">
          Desde {formatarDataHora(usuario.criadoEm.toISOString())}
        </Chip>
      </div>

      {usuario.bloqueadoEm && usuario.motivoBloqueio && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Motivo da suspensão</Alert.Title>
            <Alert.Description>{usuario.motivoBloqueio}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {!auditoria.confere && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Saldo divergente do extrato</Alert.Title>
            <Alert.Description>
              O saldo registrado é {formatarCentavos(auditoria.saldoCentavos)}, mas a soma dos
              lançamentos dá {formatarCentavos(auditoria.ledgerCentavos)} — diferença de{" "}
              {formatarCentavos(auditoria.diferencaCentavos)}. Isso indica bug, não dado ruim:
              investigue antes de ajustar.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <CartaoMetrica
          icone="lucide:wallet"
          titulo="Saldo"
          valor={formatarCentavos(usuario.saldoCentavos)}
        />
        <CartaoMetrica
          icone="lucide:trending-up"
          titulo="Receita gerada"
          valor={formatarCentavos(receita)}
          detalhe={`${totais._count} números pagos`}
        />
        <CartaoMetrica
          icone="lucide:percent"
          titulo="Margem gerada"
          valor={formatarCentavos(receita - custo)}
        />
        <CartaoMetrica icone="lucide:credit-card" titulo="Recargas pagas" valor={pagamentos} />
      </div>

      <section className="space-y-3">
        <h2 className="font-medium text-sm">Últimos pedidos</h2>
        {pedidos.length === 0 ? (
          <Card className="p-4">
            <Vazio icone="lucide:inbox" texto="Nenhum pedido." />
          </Card>
        ) : (
          <Card className="p-4">
            <Table>
              <Table.ScrollContainer>
                <Table.Content aria-label="Pedidos do cliente">
                  <Table.Header>
                    <Table.Column isRowHeader>Serviço</Table.Column>
                    <Table.Column>Número</Table.Column>
                    <Table.Column>Venda</Table.Column>
                    <Table.Column>Custo</Table.Column>
                    <Table.Column>Margem</Table.Column>
                    <Table.Column>Quando</Table.Column>
                    <Table.Column>Status</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {pedidos.map((pedido) => {
                      const status = infoStatusLocal(pedido.status);
                      const margem = pedido.estornadoEm
                        ? 0
                        : pedido.vendaCentavos - pedido.custoCentavos;
                      return (
                        <Table.Row key={pedido.id}>
                          <Table.Cell className="text-sm">
                            {nomeServico(pedido.produto)}
                            <span className="text-muted text-xs block">
                              {pedido.servidor !== null ? `servidor ${pedido.servidor}` : pedido.tipo}
                            </span>
                          </Table.Cell>
                          <Table.Cell className="mono text-xs">
                            {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                          </Table.Cell>
                          <Table.Cell className="mono text-sm">
                            {formatarCentavos(pedido.vendaCentavos)}
                          </Table.Cell>
                          <Table.Cell className="mono text-xs text-muted">
                            {formatarCentavos(pedido.custoCentavos)}
                          </Table.Cell>
                          <Table.Cell
                            className={`mono text-xs ${margem > 0 ? "text-success" : "text-muted"}`}
                          >
                            {pedido.estornadoEm ? "devolvido" : formatarCentavos(margem)}
                          </Table.Cell>
                          <Table.Cell className="text-xs text-muted">
                            {formatarDataHora(pedido.criadoEm.toISOString())}
                          </Table.Cell>
                          <Table.Cell>
                            <Chip size="sm" color={status.cor} variant="soft">
                              {status.rotulo}
                            </Chip>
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

      <section className="space-y-3">
        <h2 className="font-medium text-sm">Extrato da carteira</h2>
        {lancamentos.length === 0 ? (
          <Card className="p-4">
            <Vazio icone="lucide:scroll-text" texto="Nenhuma movimentação." />
          </Card>
        ) : (
          <Card className="p-4">
            <Table>
              <Table.ScrollContainer>
                <Table.Content aria-label="Extrato do cliente">
                  <Table.Header>
                    <Table.Column isRowHeader>Quando</Table.Column>
                    <Table.Column>Tipo</Table.Column>
                    <Table.Column>Descrição</Table.Column>
                    <Table.Column>Valor</Table.Column>
                    <Table.Column>Saldo depois</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {lancamentos.map((l) => (
                      <Table.Row key={l.id}>
                        <Table.Cell className="text-xs text-muted whitespace-nowrap">
                          {formatarDataHora(l.criadoEm.toISOString())}
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft">
                            {l.tipo}
                          </Chip>
                        </Table.Cell>
                        <Table.Cell className="text-sm">
                          {l.descricao}
                          {l.autorId && (
                            <span className="text-muted text-xs block">feito por admin</span>
                          )}
                        </Table.Cell>
                        <Table.Cell
                          className={`mono text-sm whitespace-nowrap ${
                            l.centavos > 0 ? "text-success" : ""
                          }`}
                        >
                          {l.centavos > 0 ? "+" : "−"}
                          {formatarCentavos(Math.abs(l.centavos))}
                        </Table.Cell>
                        <Table.Cell className="mono text-xs text-muted whitespace-nowrap">
                          {formatarCentavos(l.saldoDepoisCentavos)}
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>
          </Card>
        )}
      </section>
    </div>
  );
}
