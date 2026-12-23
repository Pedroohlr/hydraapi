import NextLink from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, Chip } from "@heroui/react";
import { Cabecalho } from "@/components/ui";
import {
  ChipStatusPagamento,
  ChipStatusPedido,
  Kpi,
  LinkVoltar,
  Paginacao,
  Pct,
  Secao,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { AjusteSaldo } from "@/components/admin-ajuste-saldo";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { ModalMotivo } from "@/components/admin/modal-motivo";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { conferirSaldo } from "@/lib/carteira";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { formatarTelefone, nomeServico } from "@/lib/dominio";
import { kpisCliente, rotuloMetodo } from "@/lib/metricas";
import { alternarPapel, bloquearUsuario, desbloquearUsuario } from "../../actions";

export const metadata = { title: "Cliente — Admin" };

const POR_PAGINA = 15;

export default async function UsuarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await exigirAdmin();
  const { id } = await params;
  const sp = lerParams(await searchParams);
  const paginaPedidos = paginaDe(sp.pp);
  const paginaExtrato = paginaDe(sp.pe);

  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) notFound();

  const [kpis, ledger, totalPedidos, pedidos, totalLanc, lancamentos, pagamentos, auditoria, tickets] = await Promise.all([
    kpisCliente(id),
    conferirSaldo(id),
    prisma.pedido.count({ where: { usuarioId: id } }),
    prisma.pedido.findMany({
      where: { usuarioId: id },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      skip: (paginaPedidos - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    prisma.lancamento.count({ where: { usuarioId: id } }),
    prisma.lancamento.findMany({
      where: { usuarioId: id },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      skip: (paginaExtrato - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    prisma.pagamento.findMany({ where: { usuarioId: id }, orderBy: { criadoEm: "desc" }, take: 10 }),
    prisma.auditoriaAdmin.findMany({
      where: { alvoTipo: "usuario", alvoId: id },
      orderBy: { criadoEm: "desc" },
      take: 10,
    }),
    prisma.ticket.findMany({
      where: { usuarioId: id },
      orderBy: { atualizadoEm: "desc" },
      take: 5,
      select: { id: true, assunto: true, status: true, atualizadoEm: true },
    }),
  ]);

  const autores = auditoria.length
    ? await prisma.usuario.findMany({
        where: { id: { in: [...new Set(auditoria.map((a) => a.autorId))] } },
        select: { id: true, nome: true },
      })
    : [];
  const nomeAutor = new Map(autores.map((a) => [a.id, a.nome]));

  const ehProprio = usuario.id === admin.id;
  const protegido = ehProprio || usuario.dono;
  const hrefPag = (chave: "pp" | "pe") => (pg: number) =>
    montarHref(`/admin/usuarios/${id}`, sp, { [chave]: pg === 1 ? null : pg });

  return (
    <div className="space-y-6">
      <LinkVoltar href="/admin/usuarios" rotulo="Clientes" />

      <Cabecalho
        titulo={usuario.nome}
        descricao={usuario.email}
        acoes={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AjusteSaldo usuarioId={usuario.id} nome={usuario.nome} saldoCentavos={usuario.saldoCentavos} />
            {!protegido &&
              (usuario.bloqueadoEm ? (
                <BotaoAcao
                  acao={desbloquearUsuario.bind(null, usuario.id)}
                  rotulo="Reativar conta"
                  icone="lucide:unlock"
                  titulo={`Reativar a conta de ${usuario.nome}?`}
                  texto="A conta volta a comprar e recarregar. As sessões atuais são encerradas."
                  confirmar="Reativar"
                />
              ) : (
                <ModalMotivo
                  acao={bloquearUsuario}
                  camposOcultos={{ usuarioId: usuario.id }}
                  rotuloBotao="Suspender"
                  iconeBotao="lucide:ban"
                  titulo={`Suspender ${usuario.nome}`}
                  descricao="A conta continua entrando e vendo o histórico, mas não compra nem recarrega. Todas as sessões são encerradas."
                  rotuloMotivo="Motivo da suspensão"
                  ajudaMotivo="O cliente vê este motivo no painel e no e-mail de aviso."
                  placeholder="Ex.: suspeita de fraude no pagamento; aguardando documentos."
                  confirmar="Suspender conta"
                />
              ))}
            {!protegido && (
              <BotaoAcao
                acao={alternarPapel.bind(null, usuario.id)}
                rotulo={usuario.papel === "ADMIN" ? "Remover admin" : "Tornar admin"}
                icone="lucide:shield"
                titulo={usuario.papel === "ADMIN" ? "Remover acesso de administrador?" : "Tornar administrador?"}
                texto={
                  usuario.papel === "ADMIN"
                    ? `${usuario.nome} perde o acesso ao admin na hora.`
                    : `${usuario.nome} poderá mudar preços, saldos e bloquear contas. Fica registrado na auditoria.`
                }
                confirmar={usuario.papel === "ADMIN" ? "Remover" : "Tornar admin"}
                perigoso={usuario.papel !== "ADMIN"}
                variante="ghost"
              />
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {usuario.bloqueadoEm ? (
          <Chip size="sm" color="danger" variant="soft">
            Suspensa em {formatarDataHora(usuario.bloqueadoEm)}
          </Chip>
        ) : (
          <Chip size="sm" color="success" variant="soft">Conta ativa</Chip>
        )}
        {usuario.papel === "ADMIN" && <Chip size="sm" variant="soft">Administrador</Chip>}
        {usuario.dono && <Chip size="sm" variant="soft" color="accent">Dono da instalação</Chip>}
        <Chip size="sm" variant="soft" color={usuario.emailVerificadoEm ? "default" : "warning"}>
          {usuario.emailVerificadoEm ? "E-mail verificado" : "E-mail não verificado"}
        </Chip>
        <Chip size="sm" variant="soft">Desde {formatarDataHora(usuario.criadoEm)}</Chip>
        {protegido && (
          <Chip size="sm" variant="soft">
            {ehProprio ? "Sua conta: bloqueio e papel indisponíveis" : "Conta do dono: bloqueio e papel indisponíveis"}
          </Chip>
        )}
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

      {!ledger.confere && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Saldo divergente do extrato</Alert.Title>
            <Alert.Description>
              O saldo registrado é {formatarCentavos(ledger.saldoCentavos)}, mas a soma dos lançamentos dá{" "}
              {formatarCentavos(ledger.ledgerCentavos)} — diferença de {formatarCentavos(ledger.diferencaCentavos)}.
              Isso indica bug, não dado ruim: investigue antes de ajustar.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi
          icone="lucide:wallet"
          titulo="Saldo"
          valor={formatarCentavos(usuario.saldoCentavos)}
          detalhe={ledger.confere ? "confere com o extrato" : "diverge do extrato"}
          tom={ledger.confere ? undefined : "perigo"}
        />
        <Kpi
          icone="lucide:arrow-down-to-line"
          titulo="Total recarregado"
          valor={formatarCentavos(kpis.recarregadoCentavos)}
          detalhe={`${kpis.recargas} recargas (líquido de reembolsos)`}
        />
        <Kpi
          icone="lucide:shopping-cart"
          titulo="Total gasto"
          valor={formatarCentavos(kpis.gastoCentavos)}
          detalhe={`${kpis.vendas} compras válidas de ${kpis.pedidos} pedidos · margem ${formatarCentavos(kpis.margemCentavos)}`}
        />
        <Kpi
          icone="lucide:mail-check"
          titulo="Sucesso de SMS"
          valor={<Pct valor={kpis.taxaSucesso} />}
          detalhe="SMS recebido / pedidos encerrados"
        />
      </div>

      <Card className="p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        <Info rotulo="Último acesso" valor={usuario.ultimoLoginEm ? formatarDataHora(usuario.ultimoLoginEm) : "—"} />
        <Info rotulo="IP do último acesso" valor={usuario.ultimoIp ?? "—"} />
        <Info rotulo="IP do cadastro" valor={usuario.ipCadastro ?? "—"} />
        <Info
          rotulo="Origem"
          valor={
            [usuario.utmSource, usuario.utmMedium, usuario.utmCampaign].filter(Boolean).join(" / ") ||
            (usuario.referrer ? `ref: ${usuario.referrer}` : "direto")
          }
        />
      </Card>

      <Secao titulo={`Pedidos (${totalPedidos})`}>
        <Card className="p-4 space-y-3">
          {pedidos.length === 0 ? (
            <VazioAdmin texto="Nenhum pedido." />
          ) : (
            <Tabela rotulo="Pedidos do cliente">
              <thead>
                <tr>
                  <th scope="col">Pedido</th>
                  <th scope="col">Serviço</th>
                  <th scope="col">Número</th>
                  <th scope="col">Venda</th>
                  <th scope="col">Quando</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {pedidos.map((pedido) => (
                  <tr key={pedido.id}>
                    <td>
                      <NextLink href={`/admin/pedidos/${pedido.id}`} className="mono text-xs hover:underline">
                        #{pedido.id.slice(-8)}
                      </NextLink>
                    </td>
                    <td>
                      {nomeServico(pedido.produto)}
                      <span className="block text-muted text-xs">
                        {pedido.servidor !== null ? `Servidor ${pedido.servidor}` : pedido.tipo}
                        {pedido.origem === "api" ? " · API" : ""}
                      </span>
                    </td>
                    <td className="mono text-xs whitespace-nowrap">{pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}</td>
                    <td className="mono whitespace-nowrap">{formatarCentavos(pedido.vendaCentavos)}</td>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(pedido.criadoEm)}</td>
                    <td>
                      <ChipStatusPedido status={pedido.status} estornado={Boolean(pedido.estornadoEm)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
          <Paginacao
            pagina={paginaPedidos}
            totalPaginas={Math.ceil(totalPedidos / POR_PAGINA)}
            href={hrefPag("pp")}
          />
        </Card>
      </Secao>

      <Secao titulo={`Extrato da carteira (${totalLanc} lançamentos)`}>
        <Card className="p-4 space-y-3">
          {lancamentos.length === 0 ? (
            <VazioAdmin icone="lucide:scroll-text" texto="Nenhuma movimentação." />
          ) : (
            <Tabela rotulo="Extrato do cliente">
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Descrição</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Saldo depois</th>
                </tr>
              </thead>
              <tbody>
                {lancamentos.map((l) => (
                  <tr key={l.id}>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(l.criadoEm)}</td>
                    <td>
                      <Chip size="sm" variant="soft">{l.tipo}</Chip>
                    </td>
                    <td>
                      {l.descricao}
                      {l.pedidoId && (
                        <NextLink href={`/admin/pedidos/${l.pedidoId}`} className="block text-muted text-xs hover:underline">
                          pedido #{l.pedidoId.slice(-8)}
                        </NextLink>
                      )}
                      {l.autorId && <span className="block text-muted text-xs">feito por admin</span>}
                    </td>
                    <td className={`mono whitespace-nowrap ${l.centavos > 0 ? "text-success" : ""}`}>
                      {l.centavos > 0 ? "+" : "−"}
                      {formatarCentavos(Math.abs(l.centavos))}
                    </td>
                    <td className="mono text-xs text-muted whitespace-nowrap">{formatarCentavos(l.saldoDepoisCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
          <Paginacao pagina={paginaExtrato} totalPaginas={Math.ceil(totalLanc / POR_PAGINA)} href={hrefPag("pe")} />
        </Card>
      </Secao>

      <div className="grid lg:grid-cols-2 gap-6">
        <Secao
          titulo="Pagamentos recentes"
          acao={
            <NextLink href={`/admin/pagamentos?q=${encodeURIComponent(usuario.email)}`} className="text-sm text-muted hover:text-foreground">
              Ver todos
            </NextLink>
          }
        >
          <Card className="p-4">
            {pagamentos.length === 0 ? (
              <VazioAdmin icone="lucide:credit-card" texto="Nenhum pagamento." />
            ) : (
              <ul className="divide-y divide-separator">
                {pagamentos.map((pg) => (
                  <li key={pg.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="mono">{formatarCentavos(pg.centavos)}</p>
                      <p className="text-muted text-xs">
                        {rotuloMetodo(pg.metodo)} · {formatarDataHora(pg.criadoEm)}
                        {pg.reembolsadoCentavos > 0 && ` · reemb. ${formatarCentavos(pg.reembolsadoCentavos)}`}
                      </p>
                    </div>
                    <span className="inline-flex gap-1">
                      <ChipStatusPagamento status={pg.status} />
                      {pg.disputaEm && <Chip size="sm" color="danger" variant="soft">disputa</Chip>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Secao>

        <Secao titulo="Auditoria desta conta">
          <Card className="p-4 space-y-3">
            {auditoria.length === 0 ? (
              <VazioAdmin icone="lucide:shield" texto="Nenhuma ação administrativa." />
            ) : (
              <ul className="divide-y divide-separator">
                {auditoria.map((a) => (
                  <li key={a.id} className="py-2 text-sm">
                    <p>
                      <span className="mono text-xs">{a.acao}</span>{" "}
                      <span className="text-muted">por {nomeAutor.get(a.autorId) ?? a.autorId}</span>
                    </p>
                    <p className="text-muted text-xs">{formatarDataHora(a.criadoEm)}</p>
                  </li>
                ))}
              </ul>
            )}
            <NextLink href={`/admin/auditoria?alvo=${usuario.id}`} className="text-sm text-muted hover:text-foreground">
              Ver auditoria completa
            </NextLink>
          </Card>

          {tickets.length > 0 && (
            <Card className="p-4">
              <p className="text-sm font-medium mb-2">Chamados de suporte</p>
              <ul className="space-y-1">
                {tickets.map((t) => (
                  <li key={t.id} className="text-sm flex justify-between gap-2">
                    <NextLink href={`/admin/suporte/${t.id}`} className="truncate hover:underline">
                      {t.assunto}
                    </NextLink>
                    <span className="text-muted text-xs shrink-0">{t.status === "ABERTO" ? "aberto" : "fechado"}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Secao>
      </div>
    </div>
  );
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <p className="text-muted text-xs">{rotulo}</p>
      <p className="mono text-sm break-all">{valor}</p>
    </div>
  );
}
