import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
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
import { formatarCentavos, formatarData, formatarDataHora } from "@/lib/formato";
import { intervaloDeFiltro } from "@/lib/metricas";

export const metadata = { title: "Clientes — Admin" };

const POR_PAGINA = 30;

const ORDENS: Record<string, { rotulo: string; orderBy: Prisma.UsuarioOrderByWithRelationInput[] }> = {
  recentes: { rotulo: "Cadastro mais recente", orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
  saldo: { rotulo: "Maior saldo", orderBy: [{ saldoCentavos: "desc" }, { id: "desc" }] },
  login: { rotulo: "Último acesso", orderBy: [{ ultimoLoginEm: { sort: "desc", nulls: "last" } }, { id: "desc" }] },
  antigos: { rotulo: "Cadastro mais antigo", orderBy: [{ criadoEm: "asc" }, { id: "asc" }] },
};

function montarWhere(p: Record<string, string | undefined>): Prisma.UsuarioWhereInput {
  const e: Prisma.UsuarioWhereInput[] = [];
  if (p.papel === "CLIENTE" || p.papel === "ADMIN") e.push({ papel: p.papel });
  if (p.bloqueado === "sim") e.push({ bloqueadoEm: { not: null } });
  if (p.bloqueado === "nao") e.push({ bloqueadoEm: null });
  if (p.saldo === "sim") e.push({ saldoCentavos: { gt: 0 } });
  if (p.saldo === "nao") e.push({ saldoCentavos: 0 });
  if (p.verificado === "sim") e.push({ emailVerificadoEm: { not: null } });
  if (p.verificado === "nao") e.push({ emailVerificadoEm: null });
  if (p.origem) e.push({ utmSource: p.origem === "(direto)" ? null : p.origem });
  const periodo = intervaloDeFiltro(p.de, p.ate);
  if (periodo) e.push({ criadoEm: periodo });
  const q = p.q?.trim();
  if (q) {
    e.push({
      OR: [
        { email: { contains: q, mode: "insensitive" } },
        { nome: { contains: q, mode: "insensitive" } },
        { id: { startsWith: q.replace(/^#/, "") } },
      ],
    });
  }
  return e.length ? { AND: e } : {};
}

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirAdmin();
  const p = lerParams(await searchParams);
  const pagina = paginaDe(p.pagina);
  const ordem = ORDENS[p.ordem ?? ""] ?? ORDENS.recentes!;
  const where = montarWhere(p);

  const [total, usuarios, somaSaldo] = await Promise.all([
    prisma.usuario.count({ where }),
    prisma.usuario.findMany({
      where,
      orderBy: ordem.orderBy,
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      select: {
        id: true,
        nome: true,
        email: true,
        papel: true,
        dono: true,
        saldoCentavos: true,
        bloqueadoEm: true,
        emailVerificadoEm: true,
        criadoEm: true,
        ultimoLoginEm: true,
        utmSource: true,
        _count: { select: { pedidos: true } },
      },
    }),
    prisma.usuario.aggregate({ where, _sum: { saldoCentavos: true } }),
  ]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Clientes"
        descricao={`${total.toLocaleString("pt-BR")} contas no filtro · ${formatarCentavos(somaSaldo._sum.saldoCentavos ?? 0)} em saldo`}
      />

      <FormFiltros acao="/admin/usuarios" limparHref="/admin/usuarios">
        <CampoTexto nome="q" rotulo="Buscar" valor={p.q} placeholder="nome, e-mail ou id" tipo="search" largo />
        <CampoSelect
          nome="papel"
          rotulo="Papel"
          valor={p.papel}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            { valor: "CLIENTE", rotulo: "Clientes" },
            { valor: "ADMIN", rotulo: "Administradores" },
          ]}
        />
        <CampoSelect
          nome="bloqueado"
          rotulo="Situação"
          valor={p.bloqueado}
          opcoes={[
            { valor: "", rotulo: "Todas" },
            { valor: "nao", rotulo: "Ativas" },
            { valor: "sim", rotulo: "Suspensas" },
          ]}
        />
        <CampoSelect
          nome="saldo"
          rotulo="Saldo"
          valor={p.saldo}
          opcoes={[
            { valor: "", rotulo: "Qualquer" },
            { valor: "sim", rotulo: "Com saldo" },
            { valor: "nao", rotulo: "Saldo zero" },
          ]}
        />
        <CampoSelect
          nome="verificado"
          rotulo="E-mail"
          valor={p.verificado}
          opcoes={[
            { valor: "", rotulo: "Todos" },
            { valor: "sim", rotulo: "Verificado" },
            { valor: "nao", rotulo: "Não verificado" },
          ]}
        />
        <CampoTexto nome="origem" rotulo="Origem (utm_source)" valor={p.origem} placeholder="google, (direto)…" />
        <CampoTexto nome="de" rotulo="Cadastro de" valor={p.de} tipo="date" />
        <CampoTexto nome="ate" rotulo="Até" valor={p.ate} tipo="date" />
        <CampoSelect
          nome="ordem"
          rotulo="Ordenar por"
          valor={p.ordem}
          opcoes={Object.entries(ORDENS).map(([valor, o]) => ({ valor: valor === "recentes" ? "" : valor, rotulo: o.rotulo }))}
        />
      </FormFiltros>

      {usuarios.length === 0 ? (
        <Card className="p-4">
          <VazioAdmin icone="lucide:users" texto="Nenhuma conta com esse filtro." />
        </Card>
      ) : (
        <Card className="p-3 sm:p-4 space-y-3">
          <ul className="md:hidden divide-y divide-separator">
            {usuarios.map((u) => (
              <li key={u.id}>
                <NextLink href={`/admin/usuarios/${u.id}`} className="block py-3 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-sm font-medium truncate">{u.nome}</span>
                    <span className="mono text-sm shrink-0">{formatarCentavos(u.saldoCentavos)}</span>
                  </div>
                  <p className="text-muted text-xs truncate">{u.email}</p>
                  <Situacao u={u} />
                </NextLink>
              </li>
            ))}
          </ul>

          <Tabela rotulo="Clientes" className="hidden md:block">
            <thead>
              <tr>
                <th scope="col">Conta</th>
                <th scope="col">Saldo</th>
                <th scope="col">Pedidos</th>
                <th scope="col">Cadastro</th>
                <th scope="col">Último acesso</th>
                <th scope="col">Origem</th>
                <th scope="col">Situação</th>
              </tr>
            </thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id}>
                  <td className="max-w-[260px]">
                    <NextLink href={`/admin/usuarios/${u.id}`} className="block truncate hover:underline">
                      {u.nome}
                    </NextLink>
                    <span className="block text-muted text-xs truncate">{u.email}</span>
                  </td>
                  <td className="mono whitespace-nowrap">{formatarCentavos(u.saldoCentavos)}</td>
                  <td className="mono">{u._count.pedidos}</td>
                  <td className="text-xs text-muted whitespace-nowrap">{formatarData(u.criadoEm)}</td>
                  <td className="text-xs text-muted whitespace-nowrap">
                    {u.ultimoLoginEm ? formatarDataHora(u.ultimoLoginEm) : "—"}
                  </td>
                  <td className="text-xs">{u.utmSource ?? <span className="text-muted">direto</span>}</td>
                  <td>
                    <Situacao u={u} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>

          <Paginacao
            pagina={pagina}
            totalPaginas={totalPaginas}
            total={total}
            rotuloItens="contas"
            href={(pg) => montarHref("/admin/usuarios", p, { pagina: pg === 1 ? null : pg })}
          />
        </Card>
      )}
    </div>
  );
}

function Situacao({
  u,
}: {
  u: { bloqueadoEm: Date | null; papel: string; dono: boolean; emailVerificadoEm: Date | null };
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {u.bloqueadoEm ? (
        <Chip size="sm" color="danger" variant="soft">suspensa</Chip>
      ) : (
        <Chip size="sm" color="success" variant="soft">ativa</Chip>
      )}
      {u.papel === "ADMIN" && <Chip size="sm" variant="soft">{u.dono ? "dono" : "admin"}</Chip>}
      {!u.emailVerificadoEm && <Chip size="sm" variant="soft" color="warning">e-mail pendente</Chip>}
    </span>
  );
}
