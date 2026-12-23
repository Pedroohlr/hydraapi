import NextLink from "next/link";
import type { Prisma, TipoLancamento } from "@prisma/client";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { AbasFiltro, AvisoContaSuspensa, Cabecalho, Paginacao, Vazio } from "@/components/ui";
import { FormRecarga } from "@/components/form-recarga";
import { AvisoRecarga } from "@/components/aviso-recarga";
import { exigirUsuario, pendenciaParaRecarga, contaBloqueada } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, lerConfigNumero } from "@/lib/precos";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { referencia } from "@/lib/dominio";
import {
  FILTROS_EXTRATO as FILTROS,
  ROTULO_LANCAMENTO,
  STATUS_PAGAMENTO,
  filtroExtrato,
  rotuloMetodo,
  type FiltroExtrato as Filtro,
} from "@/components/carteira-rotulos";


export const metadata = { title: "Carteira" };

const POR_PAGINA = 25;

export default async function CarteiraPage({ searchParams }: PageProps<"/app/carteira">) {
  const usuario = await exigirUsuario();
  const sp = await searchParams;
  const recarga = typeof sp.recarga === "string" ? sp.recarga : null;
  const sessao = typeof sp.sessao === "string" ? sp.sessao : undefined;
  const filtro = filtroExtrato(sp.tipo);
  const paginaPedida = Math.max(1, Math.floor(Number(sp.pagina)) || 1);

  const tipos = FILTROS[filtro].tipos;
  const where: Prisma.LancamentoWhereInput = {
    usuarioId: usuario.id,
    ...(tipos ? { tipo: { in: tipos } } : {}),
  };

  const [total, minimoCentavos, maximoCentavos, somas, pagamentos] = await Promise.all([
    prisma.lancamento.count({ where }),
    lerConfigNumero(CHAVES_CONFIG.recargaMinimaCentavos),
    lerConfigNumero(CHAVES_CONFIG.recargaMaximaCentavos),
    prisma.lancamento.groupBy({
      by: ["tipo"],
      where: { usuarioId: usuario.id },
      _sum: { centavos: true },
    }),
    prisma.pagamento.findMany({
      where: { usuarioId: usuario.id, status: { not: "EXPIRADO" } },
      orderBy: { criadoEm: "desc" },
      take: 5,
      select: { id: true, centavos: true, status: true, metodo: true, criadoEm: true, pagoEm: true },
    }),
  ]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(paginaPedida, totalPaginas);
  const lancamentos = await prisma.lancamento.findMany({
    where,
    orderBy: { criadoEm: "desc" },
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
  });

  const soma = (t: TipoLancamento) => somas.find((s) => s.tipo === t)?._sum.centavos ?? 0;
  const totalRecarregado = soma("RECARGA");
  // COMPRA é negativo no ledger e ESTORNO positivo: gasto líquido = compras − devoluções.
  const gastoLiquido = Math.max(0, -soma("COMPRA") - soma("ESTORNO"));
  const totalDevolvido = soma("ESTORNO");

  const pendencia = pendenciaParaRecarga(usuario);
  const bloqueio = contaBloqueada(usuario);

  const href = (f: Filtro, p = 1) => {
    const q = new URLSearchParams();
    if (f !== "todos") q.set("tipo", f);
    if (p > 1) q.set("pagina", String(p));
    const s = q.toString();
    return s ? `/app/carteira?${s}#extrato` : "/app/carteira#extrato";
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <Cabecalho
        titulo="Carteira"
        descricao="Seu saldo, as recargas e tudo que foi gasto ou devolvido."
      />

      {recarga === "ok" && (
        <AvisoRecarga sessao={sessao} saldoInicialCentavos={usuario.saldoCentavos} />
      )}
      {recarga === "cancelada" && (
        <Alert status="default">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Pagamento não concluído</Alert.Title>
            <Alert.Description>Nada foi cobrado. Você pode tentar de novo quando quiser.</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {bloqueio && <AvisoContaSuspensa motivo={bloqueio} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-4 sm:gap-6 items-start">
        {/* Saldo */}
        <Card className="p-5 sm:p-6 space-y-5 relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-accent/10 blur-3xl"
          />
          <div className="relative">
            <p className="text-muted text-sm flex items-center gap-1.5">
              <Icon icon="lucide:wallet" className="size-4" aria-hidden />
              Saldo disponível
            </p>
            <p className="mono text-4xl sm:text-5xl font-semibold tracking-tight mt-1">
              {formatarCentavos(usuario.saldoCentavos)}
            </p>
          </div>
          <dl className="relative grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-muted text-xs">Recarregado</dt>
              <dd className="mono">{formatarCentavos(totalRecarregado)}</dd>
            </div>
            <div>
              <dt className="text-muted text-xs">Gasto</dt>
              <dd className="mono">{formatarCentavos(gastoLiquido)}</dd>
            </div>
            <div>
              <dt className="text-muted text-xs">Devolvido</dt>
              <dd className="mono text-success">{formatarCentavos(totalDevolvido)}</dd>
            </div>
          </dl>
          <p className="relative text-muted text-xs flex items-start gap-2">
            <Icon icon="lucide:shield-check" className="size-4 shrink-0" aria-hidden />
            Você só paga pelos números que recebem SMS. Se o código não chegar, o valor volta
            sozinho e aparece aqui como devolução.
          </p>
        </Card>

        {/* Recarga */}
        <Card className="p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-semibold">Adicionar saldo</h2>
            <p className="text-muted text-sm">
              Pix ou cartão · de {formatarCentavos(minimoCentavos)}
              {maximoCentavos > 0 ? ` até ${formatarCentavos(maximoCentavos)}` : ""} por recarga
            </p>
          </div>
          <FormRecarga
            minimoCentavos={minimoCentavos}
            maximoCentavos={maximoCentavos}
            disponivel={stripeConfigurada()}
            pendencia={pendencia}
          />
        </Card>
      </div>

      {pagamentos.length > 0 && (
        <section className="space-y-3" aria-labelledby="titulo-recargas">
          <h2 id="titulo-recargas" className="font-semibold">
            Últimas recargas
          </h2>
          <Card className="p-0 overflow-hidden">
            <ul className="divide-y divide-separator">
              {pagamentos.map((p) => {
                const st = STATUS_PAGAMENTO[p.status] ?? { texto: p.status, cor: "default" as const };
                const metodo = rotuloMetodo(p.metodo);
                return (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                      <Icon icon="lucide:credit-card" className="size-4" aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="mono text-sm font-medium">{formatarCentavos(p.centavos)}</p>
                      <p className="text-muted text-xs truncate">
                        {formatarDataHora(p.pagoEm ?? p.criadoEm)}
                        {metodo ? ` · ${metodo}` : ""}
                      </p>
                    </div>
                    <Chip size="sm" variant="soft" color={st.cor}>
                      {st.texto}
                    </Chip>
                    {p.status === "PAGO" || p.status === "REEMBOLSADO" ? (
                      <NextLink
                        href={`/app/carteira/recibo/${p.id}`}
                        className="button button--ghost button--sm"
                        aria-label={`Recibo da recarga de ${formatarCentavos(p.centavos)}`}
                      >
                        <Icon icon="lucide:receipt" className="size-4" aria-hidden />
                        <span className="hidden sm:inline">Recibo</span>
                      </NextLink>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      )}

      <section id="extrato" className="space-y-3 scroll-mt-20" aria-labelledby="titulo-extrato">
        <div className="flex items-center justify-between gap-3">
          <h2 id="titulo-extrato" className="font-semibold">
            Extrato
          </h2>
          {total > 0 && (
            <a
              href={`/app/carteira/extrato.csv${filtro !== "todos" ? `?tipo=${filtro}` : ""}`}
              className="button button--secondary button--sm"
              download
            >
              <Icon icon="lucide:download" className="size-4" aria-hidden />
              Exportar CSV
            </a>
          )}
        </div>

        <AbasFiltro
          rotulo="Filtrar extrato"
          ativo={filtro}
          itens={(Object.keys(FILTROS) as Filtro[]).map((f) => ({
            id: f,
            rotulo: FILTROS[f].rotulo,
            href: href(f),
          }))}
        />

        {lancamentos.length === 0 ? (
          <Card className="p-2">
            <Vazio
              icone="lucide:scroll-text"
              texto={
                filtro === "todos"
                  ? "Nenhuma movimentação ainda. Sua primeira recarga aparece aqui."
                  : "Nenhuma movimentação deste tipo."
              }
            />
          </Card>
        ) : (
          <Card className="p-0 overflow-hidden">
            <ul className="divide-y divide-separator">
              {lancamentos.map((l) => {
                const tipo = ROTULO_LANCAMENTO[l.tipo];
                const credito = l.centavos > 0;
                const destino = l.pedidoId
                  ? `/app/pedidos/${l.pedidoId}`
                  : l.pagamentoId && l.tipo === "RECARGA"
                    ? `/app/carteira/recibo/${l.pagamentoId}`
                    : null;
                const conteudo = (
                  <>
                    <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                      <Icon icon={tipo.icone} className={`size-4 ${credito ? "text-success" : ""}`} aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{l.descricao}</p>
                      <p className="text-muted text-xs">
                        {tipo.texto} · {formatarDataHora(l.criadoEm)}
                        {l.pedidoId ? ` · pedido ${referencia(l.pedidoId)}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`mono text-sm font-medium ${credito ? "text-success" : ""}`}>
                        {credito ? "+" : "−"}
                        {formatarCentavos(Math.abs(l.centavos))}
                      </p>
                      <p className="mono text-xs text-muted">saldo {formatarCentavos(l.saldoDepoisCentavos)}</p>
                    </div>
                  </>
                );
                return (
                  <li key={l.id}>
                    {destino ? (
                      <NextLink
                        href={destino}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-surface-secondary/60 transition-colors"
                      >
                        {conteudo}
                      </NextLink>
                    ) : (
                      <div className="flex items-center gap-3 px-4 py-3">{conteudo}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <Paginacao
          pagina={pagina}
          totalPaginas={totalPaginas}
          total={total}
          rotuloItens={total === 1 ? "movimentação" : "movimentações"}
          hrefPagina={(p) => href(filtro, p)}
        />
      </section>
    </div>
  );
}
