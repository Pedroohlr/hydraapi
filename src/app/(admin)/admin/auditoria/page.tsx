import NextLink from "next/link";
import { Card } from "@heroui/react";
import type { Prisma } from "@prisma/client";
import { Cabecalho } from "@/components/ui";
import {
  CampoSelect,
  CampoTexto,
  FormFiltros,
  Paginacao,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarDataHora } from "@/lib/formato";
import { intervaloDeFiltro } from "@/lib/metricas";

export const metadata = { title: "Auditoria — Admin" };

const POR_PAGINA = 40;

const ROTULO_ACAO: Record<string, string> = {
  "saldo.creditar": "Crédito manual",
  "saldo.debitar": "Débito manual",
  "usuario.bloquear": "Suspensão de conta",
  "usuario.desbloquear": "Reativação de conta",
  "usuario.promover": "Promoção a admin",
  "usuario.rebaixar": "Remoção de admin",
  "pedido.estorno_manual": "Estorno manual",
  "preco.criar": "Preço criado",
  "preco.editar": "Preço editado",
  "preco.ativar": "Preço ativado",
  "preco.desativar": "Preço desativado",
  "preco.apagar": "Preço apagado",
  "preco.ativar_catalogo": "Catálogo ativado",
  "proxy.custo": "Custo do proxy",
  "config.alterar": "Configuração alterada",
  "produto.status": "Status de produto",
  "ticket.responder": "Resposta a ticket",
  "ticket.fechar": "Ticket fechado",
  "ticket.reabrir": "Ticket reaberto",
  "incidente.criar": "Incidente publicado",
  "incidente.atualizar": "Incidente atualizado",
  "incidente.resolver": "Incidente resolvido",
};

function hrefAlvo(tipo: string, id: string | null): string | null {
  if (!id) return null;
  if (tipo === "usuario") return `/admin/usuarios/${id}`;
  if (tipo === "pedido") return `/admin/pedidos/${id}`;
  if (tipo === "ticket") return `/admin/suporte/${id}`;
  if (tipo === "incidente") return "/admin/status";
  return null;
}

export default async function AuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const pagina = paginaDe(p.pagina);

  const e: Prisma.AuditoriaAdminWhereInput[] = [];
  if (p.autor) e.push({ autorId: p.autor });
  if (p.acao) e.push({ acao: p.acao });
  if (p.tipo) e.push({ alvoTipo: p.tipo });
  if (p.alvo) e.push({ alvoId: p.alvo.replace(/^#/, "") });
  const periodo = intervaloDeFiltro(p.de, p.ate);
  if (periodo) e.push({ criadoEm: periodo });
  const where: Prisma.AuditoriaAdminWhereInput = e.length ? { AND: e } : {};

  const [total, registros, acoes, tipos, admins] = await Promise.all([
    prisma.auditoriaAdmin.count({ where }),
    prisma.auditoriaAdmin.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    prisma.auditoriaAdmin.groupBy({ by: ["acao"], _count: { _all: true }, orderBy: { acao: "asc" }, take: 100 }),
    prisma.auditoriaAdmin.groupBy({ by: ["alvoTipo"], orderBy: { alvoTipo: "asc" }, take: 50 }),
    prisma.usuario.findMany({ where: { papel: "ADMIN" }, select: { id: true, nome: true, email: true }, take: 100 }),
  ]);

  // Autores que já não são admin também precisam de nome.
  const faltando = [...new Set(registros.map((r) => r.autorId))].filter((id) => !admins.some((a) => a.id === id));
  const outros = faltando.length
    ? await prisma.usuario.findMany({ where: { id: { in: faltando } }, select: { id: true, nome: true, email: true } })
    : [];
  const pessoas = new Map([...admins, ...outros].map((a) => [a.id, a]));

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Auditoria" descricao="Toda ação administrativa fica registrada aqui. Nada é editado nem apagado." />

      <FormFiltros acao="/admin/auditoria" limparHref="/admin/auditoria">
        <CampoSelect
          nome="autor"
          rotulo="Autor"
          valor={p.autor}
          opcoes={[{ valor: "", rotulo: "Todos" }, ...admins.map((a) => ({ valor: a.id, rotulo: a.nome }))]}
        />
        <CampoSelect
          nome="acao"
          rotulo="Ação"
          valor={p.acao}
          opcoes={[
            { valor: "", rotulo: "Todas" },
            ...acoes.map((a) => ({ valor: a.acao, rotulo: `${ROTULO_ACAO[a.acao] ?? a.acao} (${a._count._all})` })),
          ]}
        />
        <CampoSelect
          nome="tipo"
          rotulo="Tipo de alvo"
          valor={p.tipo}
          opcoes={[{ valor: "", rotulo: "Todos" }, ...tipos.map((t) => ({ valor: t.alvoTipo, rotulo: t.alvoTipo }))]}
        />
        <CampoTexto nome="alvo" rotulo="Id do alvo" valor={p.alvo} placeholder="id do usuário, pedido…" />
        <CampoTexto nome="de" rotulo="De" valor={p.de} tipo="date" />
        <CampoTexto nome="ate" rotulo="Até" valor={p.ate} tipo="date" />
      </FormFiltros>

      {registros.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin icone="lucide:scroll-text" texto="Nenhum registro com esse filtro." />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          <Tabela rotulo="Registros de auditoria">
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Autor</th>
                <th scope="col">Ação</th>
                <th scope="col">Alvo</th>
                <th scope="col">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {registros.map((r) => {
                const autor = pessoas.get(r.autorId);
                const link = hrefAlvo(r.alvoTipo, r.alvoId);
                const detalhes = JSON.stringify(r.detalhes, null, 2);
                return (
                  <tr key={r.id}>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(r.criadoEm)}</td>
                    <td className="max-w-[180px]">
                      <span className="block truncate">{autor?.nome ?? "—"}</span>
                      <span className="block text-muted text-xs truncate">{autor?.email ?? r.autorId}</span>
                    </td>
                    <td>
                      {ROTULO_ACAO[r.acao] ?? r.acao}
                      <span className="block mono text-muted text-[10px]">{r.acao}</span>
                    </td>
                    <td className="text-xs whitespace-nowrap">
                      <span className="text-muted">{r.alvoTipo}</span>
                      {r.alvoId &&
                        (link ? (
                          <NextLink href={link} className="block mono hover:underline">
                            #{r.alvoId.slice(-8)}
                          </NextLink>
                        ) : (
                          <span className="block mono">{r.alvoId.slice(0, 24)}</span>
                        ))}
                    </td>
                    <td className="min-w-[200px]">
                      {detalhes === "{}" ? (
                        <span className="text-muted text-xs">—</span>
                      ) : (
                        <details>
                          <summary className="cursor-pointer text-xs text-muted hover:text-foreground">ver</summary>
                          <pre className="mono text-[11px] whitespace-pre-wrap break-all max-w-md mt-1">{detalhes}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
          <Paginacao
            pagina={pagina}
            totalPaginas={totalPaginas}
            total={total}
            rotuloItens="registros"
            href={(pg) => montarHref("/admin/auditoria", p, { pagina: pg === 1 ? null : pg })}
          />
        </Card>
      )}
    </div>
  );
}
