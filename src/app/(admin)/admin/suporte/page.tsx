import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import type { Prisma } from "@prisma/client";
import { Cabecalho } from "@/components/ui";
import {
  AbasFiltro,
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
import { idsTicketsAguardando } from "@/lib/metricas";

export const metadata = { title: "Suporte — Admin" };

const POR_PAGINA = 30;

const FILTROS = [
  { chave: "aguardando", rotulo: "Aguardando resposta" },
  { chave: "abertos", rotulo: "Abertos" },
  { chave: "fechados", rotulo: "Fechados" },
  { chave: "todos", rotulo: "Todos" },
] as const;

export default async function SuporteAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const filtro = FILTROS.find((f) => f.chave === p.filtro)?.chave ?? "aguardando";
  const pagina = paginaDe(p.pagina);

  const aguardando = await idsTicketsAguardando();
  const conjuntoAguardando = new Set(aguardando);

  const e: Prisma.TicketWhereInput[] = [];
  if (filtro === "aguardando") e.push({ id: { in: aguardando } });
  if (filtro === "abertos") e.push({ status: "ABERTO" });
  if (filtro === "fechados") e.push({ status: "FECHADO" });
  const q = p.q?.trim();
  if (q) {
    e.push({
      OR: [
        { assunto: { contains: q, mode: "insensitive" } },
        { id: { startsWith: q.replace(/^#/, "") } },
        { usuario: { email: { contains: q, mode: "insensitive" } } },
        { usuario: { nome: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  const where: Prisma.TicketWhereInput = e.length ? { AND: e } : {};

  const [total, tickets, abertos] = await Promise.all([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      orderBy: [{ atualizadoEm: filtro === "aguardando" ? "asc" : "desc" }, { id: "desc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      include: {
        usuario: { select: { id: true, nome: true, email: true } },
        _count: { select: { mensagens: true } },
      },
    }),
    prisma.ticket.count({ where: { status: "ABERTO" } }),
  ]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const hrefFiltro = (chave: string) => montarHref("/admin/suporte", { q: p.q }, { filtro: chave === "aguardando" ? null : chave });

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Suporte"
        descricao={
          filtro === "aguardando"
            ? "Chamados cuja última mensagem é do cliente — os mais antigos primeiro."
            : "Chamados dos clientes."
        }
      />

      <AbasFiltro
        ativo={filtro}
        itens={FILTROS.map((f) => ({
          chave: f.chave,
          rotulo: f.rotulo,
          href: hrefFiltro(f.chave),
          contagem: f.chave === "aguardando" ? aguardando.length : f.chave === "abertos" ? abertos : undefined,
        }))}
      />

      <form method="get" action="/admin/suporte" className="flex gap-2 max-w-lg">
        {filtro !== "aguardando" && <input type="hidden" name="filtro" value={filtro} />}
        <label className="flex-1 min-w-0">
          <span className="sr-only">Buscar chamados</span>
          <input
            type="search"
            name="q"
            defaultValue={p.q ?? ""}
            placeholder="Assunto, e-mail, nome ou #id"
            className="input w-full"
          />
        </label>
        <button type="submit" className="button button--secondary">
          Buscar
        </button>
      </form>

      {tickets.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin
            icone="lucide:life-buoy"
            texto={filtro === "aguardando" && !q ? "Nenhum chamado esperando resposta." : "Nenhum chamado com esse filtro."}
          />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          <ul className="md:hidden divide-y divide-separator">
            {tickets.map((t) => (
              <li key={t.id}>
                <NextLink href={`/admin/suporte/${t.id}`} className="block py-3 space-y-1">
                  <p className="text-sm font-medium truncate">{t.assunto}</p>
                  <p className="text-muted text-xs truncate">{t.usuario.email}</p>
                  <div className="flex flex-wrap gap-2 items-center text-xs text-muted">
                    <StatusTicket status={t.status} aguardando={conjuntoAguardando.has(t.id)} />
                    <span>{formatarDataHora(t.atualizadoEm)}</span>
                  </div>
                </NextLink>
              </li>
            ))}
          </ul>

          <Tabela rotulo="Chamados de suporte" className="hidden md:block">
            <thead>
              <tr>
                <th scope="col">Assunto</th>
                <th scope="col">Cliente</th>
                <th scope="col">Mensagens</th>
                <th scope="col">Atualizado</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="max-w-[320px]">
                    <NextLink href={`/admin/suporte/${t.id}`} className="block truncate hover:underline">
                      {t.assunto}
                    </NextLink>
                    <span className="mono text-muted text-[10px]">#{t.id.slice(-8)}</span>
                  </td>
                  <td className="max-w-[220px]">
                    <NextLink href={`/admin/usuarios/${t.usuario.id}`} className="block truncate hover:underline">
                      {t.usuario.nome}
                    </NextLink>
                    <span className="block text-muted text-xs truncate">{t.usuario.email}</span>
                  </td>
                  <td className="mono">{t._count.mensagens}</td>
                  <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(t.atualizadoEm)}</td>
                  <td>
                    <StatusTicket status={t.status} aguardando={conjuntoAguardando.has(t.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>

          <Paginacao
            pagina={pagina}
            totalPaginas={totalPaginas}
            total={total}
            rotuloItens="chamados"
            href={(pg) => montarHref("/admin/suporte", p, { pagina: pg === 1 ? null : pg })}
          />
        </Card>
      )}
    </div>
  );
}

function StatusTicket({ status, aguardando }: { status: string; aguardando: boolean }) {
  if (status === "FECHADO") return <Chip size="sm" variant="soft">fechado</Chip>;
  return aguardando ? (
    <Chip size="sm" variant="soft" color="warning">aguardando você</Chip>
  ) : (
    <Chip size="sm" variant="soft" color="accent">respondido</Chip>
  );
}
