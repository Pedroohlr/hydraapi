import NextLink from "next/link";
import { Card } from "@heroui/react";
import { Icon } from "@iconify/react";
import { AvisoContaSuspensa, Cabecalho, CartaoMetrica, ChipPedido, Vazio } from "@/components/ui";
import { CartaoPedidoAtivo } from "@/components/cartao-pedido-ativo";
import { serializarPedido } from "@/components/pedido-cliente";
import { exigirUsuario, contaBloqueada } from "@/lib/guarda";
import { emailConfigurado } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { inicioDoMes } from "@/lib/datas";
import { formatarTelefone, iconeServico, nomeServico } from "@/lib/dominio";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";

export const metadata = { title: "Visão geral" };

function agoraIso() {
  return new Date().toISOString();
}

export default async function VisaoGeralCliente() {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);
  const numero = { usuarioId: usuario.id, tipo: "NUMERO_VIRTUAL" as const };

  const [emCurso, recentes, codigosRecebidos, gastoMes, recargaPaga, jaComprou] = await Promise.all([
    prisma.pedido.findMany({
      where: { ...numero, status: { in: ["CRIANDO", "AGUARDANDO", "RECEBIDO"] }, estornadoEm: null },
      orderBy: { criadoEm: "desc" },
      take: 6,
    }),
    prisma.pedido.findMany({
      where: { ...numero, status: { not: "CRIANDO" } },
      orderBy: { criadoEm: "desc" },
      take: 6,
      select: {
        id: true,
        produto: true,
        telefone: true,
        vendaCentavos: true,
        status: true,
        estornadoEm: true,
        criadoEm: true,
      },
    }),
    prisma.pedido.count({ where: { ...numero, recebeuSms: true } }),
    // Gasto real do mês: pedidos cobrados e não devolvidos.
    prisma.pedido.aggregate({
      where: {
        ...numero,
        criadoEm: { gte: inicioDoMes() },
        estornadoEm: null,
        status: { notIn: ["CRIANDO", "FALHOU"] },
      },
      _sum: { vendaCentavos: true },
    }),
    prisma.pagamento.findFirst({
      where: { usuarioId: usuario.id, status: { in: ["PAGO", "REEMBOLSADO"] } },
      select: { id: true },
    }),
    prisma.pedido.findFirst({
      where: { ...numero, status: { notIn: ["CRIANDO", "FALHOU"] } },
      select: { id: true },
    }),
  ]);

  const agora = agoraIso();
  const ativos = emCurso.filter((p) => p.status !== "CRIANDO").length;

  // Checklist de primeiro uso. O passo do e-mail só existe quando a
  // verificação é exigida (sem SMTP não há como confirmar).
  const passos = [
    ...(emailConfigurado()
      ? [
          {
            feito: usuario.emailVerificadoEm !== null,
            titulo: "Confirme seu e-mail",
            texto: "Necessário antes da primeira recarga.",
            href: "/app/conta",
            acao: "Reenviar link",
          },
        ]
      : []),
    {
      feito: recargaPaga !== null || usuario.saldoCentavos > 0,
      titulo: "Adicione saldo",
      texto: "Pix ou cartão. O crédito cai em segundos.",
      href: "/app/carteira",
      acao: "Recarregar",
    },
    {
      feito: jaComprou !== null,
      titulo: "Compre seu primeiro número",
      texto: "Escolha o serviço e receba o código aqui.",
      href: "/app/comprar/numeros",
      acao: "Ver serviços",
    },
  ];
  const concluidos = passos.filter((p) => p.feito).length;
  const mostrarChecklist = concluidos < passos.length;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Cabecalho
        titulo={`Olá, ${usuario.nome.split(" ")[0]}`}
        descricao="Seu saldo, seus números em andamento e os últimos pedidos."
        acoes={
          <NextLink className="button button--primary button--sm" href="/app/comprar/numeros">
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            Comprar número
          </NextLink>
        }
      />

      {bloqueio && <AvisoContaSuspensa motivo={bloqueio} />}

      {mostrarChecklist && !bloqueio && (
        <Card className="p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Comece por aqui</h2>
              <p className="text-muted text-sm">
                {concluidos} de {passos.length} passos concluídos
              </p>
            </div>
            <div
              className="h-2 w-24 sm:w-40 rounded-full bg-surface-secondary overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={passos.length}
              aria-valuenow={concluidos}
              aria-label="Progresso"
            >
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${(concluidos / passos.length) * 100}%` }}
              />
            </div>
          </div>
          <ol className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {passos.map((passo, i) => {
              const proximo = !passo.feito && passos.slice(0, i).every((p) => p.feito);
              return (
                <li
                  key={passo.titulo}
                  className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                    proximo ? "border-accent/50 bg-accent/5" : "border-border"
                  }`}
                >
                  <span
                    className={`size-6 rounded-full flex items-center justify-center shrink-0 text-xs font-semibold ${
                      passo.feito ? "bg-success text-background" : "bg-surface-secondary text-muted"
                    }`}
                    aria-hidden
                  >
                    {passo.feito ? <Icon icon="lucide:check" className="size-3.5" /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={`text-sm font-medium ${passo.feito ? "text-muted line-through" : ""}`}>
                      {passo.titulo}
                      <span className="sr-only">{passo.feito ? " (concluído)" : ""}</span>
                    </p>
                    {!passo.feito && (
                      <>
                        <p className="text-muted text-xs">{passo.texto}</p>
                        <NextLink
                          href={passo.href}
                          className={`button button--sm mt-1 ${proximo ? "button--primary" : "button--secondary"}`}
                        >
                          {passo.acao}
                        </NextLink>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <CartaoMetrica
          icone="lucide:wallet"
          titulo="Saldo"
          valor={formatarCentavos(usuario.saldoCentavos)}
          detalhe="Adicionar saldo →"
          href="/app/carteira"
        />
        <CartaoMetrica
          icone="lucide:signal"
          titulo="Números ativos"
          valor={ativos}
          detalhe="aguardando SMS ou com código"
          href="/app/pedidos?filtro=ativos"
        />
        <CartaoMetrica
          icone="lucide:mail-check"
          titulo="Códigos recebidos"
          valor={codigosRecebidos.toLocaleString("pt-BR")}
          detalhe="desde o início"
          href="/app/pedidos"
        />
        <CartaoMetrica
          icone="lucide:receipt"
          titulo="Gasto no mês"
          valor={formatarCentavos(gastoMes._sum.vendaCentavos ?? 0)}
          detalhe="já descontadas as devoluções"
          href="/app/carteira"
        />
      </div>

      {emCurso.length > 0 && (
        <section className="space-y-3" aria-labelledby="titulo-andamento">
          <h2 id="titulo-andamento" className="font-semibold">
            Em andamento
          </h2>
          <div className="grid md:grid-cols-2 gap-3 sm:gap-4">
            {emCurso.map((pedido) => (
              <CartaoPedidoAtivo
                key={pedido.id}
                inicial={serializarPedido(pedido)}
                agoraServidor={agora}
              />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="titulo-recentes">
        <div className="flex items-center justify-between">
          <h2 id="titulo-recentes" className="font-semibold">
            Últimos pedidos
          </h2>
          {recentes.length > 0 && (
            <NextLink href="/app/pedidos" className="text-sm text-muted hover:text-foreground">
              Ver todos
            </NextLink>
          )}
        </div>

        {recentes.length === 0 ? (
          <Card className="p-2">
            <Vazio
              icone="lucide:inbox"
              titulo="Nenhum pedido ainda"
              texto="Compre um número, use no aplicativo e o código aparece aqui em segundos."
              acao={
                <NextLink href="/app/comprar/numeros" className="button button--primary button--sm">
                  Ver serviços
                </NextLink>
              }
            />
          </Card>
        ) : (
          <Card className="p-0 overflow-hidden">
            <ul className="divide-y divide-separator">
              {recentes.map((pedido) => (
                <li key={pedido.id}>
                  <NextLink
                    href={`/app/pedidos/${pedido.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-surface-secondary/60 transition-colors"
                  >
                    <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                      <Icon icon={iconeServico(pedido.produto)} className="size-4" aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{nomeServico(pedido.produto)}</p>
                      <p className="text-xs text-muted truncate">
                        <span className="mono">
                          {pedido.telefone ? formatarTelefone(pedido.telefone) : "—"}
                        </span>
                        <span className="hidden sm:inline"> · {formatarDataHora(pedido.criadoEm)}</span>
                      </p>
                    </div>
                    <span className="mono text-sm hidden sm:block">
                      {formatarCentavos(pedido.vendaCentavos)}
                    </span>
                    <ChipPedido status={pedido.status} estornado={pedido.estornadoEm !== null} />
                  </NextLink>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
