import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { Secao, Tabela, VazioAdmin } from "@/components/admin/ui";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { FormAtualizarIncidente, FormNovoIncidente } from "@/components/admin/form-incidente";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarDataHora } from "@/lib/formato";
import {
  COMPONENTES_STATUS,
  ROTULO_NIVEL,
  ROTULO_STATUS_INCIDENTE,
  nomeComponente,
  resumoStatus,
  type NivelStatus,
} from "@/lib/status";
import { resolverIncidenteAction } from "./actions";

export const metadata = { title: "Status — Admin" };

const COR_NIVEL: Record<NivelStatus, "success" | "warning" | "danger" | "default"> = {
  operacional: "success",
  degradado: "warning",
  indisponivel: "danger",
  sem_dados: "default",
};

const OPCOES_STATUS = (Object.keys(ROTULO_STATUS_INCIDENTE) as (keyof typeof ROTULO_STATUS_INCIDENTE)[]).map(
  (valor) => ({ valor, rotulo: ROTULO_STATUS_INCIDENTE[valor] }),
);

function pct(v: number | null) {
  return v === null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

export default async function AdminStatusPage() {
  await exigirAdmin();

  const [resumo, ultimas, resolvidos] = await Promise.all([
    resumoStatus(),
    // Última amostra de cada componente, com o detalhe interno (só o admin vê).
    // (Uma consulta por componente: `distinct` do Prisma filtra em memória.)
    Promise.all(
      COMPONENTES_STATUS.map((c) =>
        prisma.verificacaoStatus.findFirst({ where: { componente: c.id }, orderBy: { criadoEm: "desc" } }),
      ),
    ).then((l) => l.filter((u) => u !== null)),
    prisma.incidente.findMany({
      where: { status: "RESOLVIDO" },
      orderBy: { resolvidoEm: "desc" },
      take: 20,
    }),
  ]);
  const ultimaDe = new Map(ultimas.map((u) => [u.componente, u]));

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Status"
        descricao="Verificações automáticas a cada 5 minutos e incidentes publicados na página pública."
        acoes={
          <NextLink href="/status" target="_blank" className="button button--secondary button--sm">
            <Icon icon="lucide:external-link" className="size-4" aria-hidden />
            Ver /status
          </NextLink>
        }
      />

      <Secao titulo="Agora" descricao={`Status geral público: ${ROTULO_NIVEL[resumo.statusGeral]}.`}>
        <Card className="p-3 sm:p-4">
          <Tabela rotulo="Status dos componentes">
            <thead>
              <tr>
                <th scope="col">Serviço</th>
                <th scope="col">Status</th>
                <th scope="col">Última verificação</th>
                <th scope="col">Latência</th>
                <th scope="col">Uptime 90 dias</th>
                <th scope="col">Detalhe interno</th>
              </tr>
            </thead>
            <tbody>
              {resumo.componentes.map((c) => {
                const u = ultimaDe.get(c.id);
                return (
                  <tr key={c.id}>
                    <td>
                      {c.nome}
                      <span className="block mono text-muted text-[10px]">{c.id}</span>
                    </td>
                    <td>
                      <Chip size="sm" variant="soft" color={COR_NIVEL[c.status]}>
                        {ROTULO_NIVEL[c.status]}
                      </Chip>
                    </td>
                    <td className="text-xs text-muted whitespace-nowrap">
                      {u ? formatarDataHora(u.criadoEm) : "—"}
                    </td>
                    <td className="mono text-xs whitespace-nowrap">{u?.latenciaMs != null ? `${u.latenciaMs} ms` : "—"}</td>
                    <td className="mono text-xs">{pct(c.uptime90d)}</td>
                    <td className="text-xs text-muted max-w-[260px] break-words">
                      {u && !u.ok ? u.detalhe ?? "falhou" : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        </Card>
      </Secao>

      <Secao titulo="Novo incidente" descricao="Publica na hora em /status e no JSON /api/status.">
        <Card className="p-4 sm:p-5">
          <FormNovoIncidente
            componentes={COMPONENTES_STATUS.map((c) => ({ id: c.id, nome: c.nome }))}
            status={OPCOES_STATUS.filter((o) => o.valor !== "RESOLVIDO")}
          />
        </Card>
      </Secao>

      <Secao titulo="Incidentes abertos" descricao="Atualize o status conforme avança; resolva quando normalizar.">
        {resumo.incidentesAtivos.length === 0 ? (
          <Card className="p-4">
            <VazioAdmin icone="lucide:circle-check-big" texto="Nenhum incidente aberto." />
          </Card>
        ) : (
          <div className="space-y-3">
            {resumo.incidentesAtivos.map((i) => (
              <Card key={i.id} className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-medium break-words">{i.titulo}</h3>
                    <p className="text-xs text-muted">
                      {ROTULO_STATUS_INCIDENTE[i.status]} · aberto em {formatarDataHora(i.criadoEm)} · atualizado em{" "}
                      {formatarDataHora(i.atualizadoEm)}
                    </p>
                    <p className="text-xs text-muted">Afeta: {i.componentes.map(nomeComponente).join(", ") || "—"}</p>
                  </div>
                  <BotaoAcao
                    acao={resolverIncidenteAction.bind(null, i.id)}
                    rotulo="Resolver"
                    icone="lucide:check"
                    titulo="Resolver incidente?"
                    texto="O incidente sai do topo da página de status e vai para o histórico dos últimos 14 dias."
                    confirmar="Resolver"
                    variante="primary"
                  />
                </div>
                <FormAtualizarIncidente
                  id={i.id}
                  statusAtual={i.status}
                  mensagemAtual={i.mensagem}
                  status={OPCOES_STATUS}
                />
              </Card>
            ))}
          </div>
        )}
      </Secao>

      <Secao titulo="Resolvidos recentemente" descricao="Os dos últimos 14 dias aparecem na página pública.">
        {resolvidos.length === 0 ? (
          <Card className="p-4">
            <VazioAdmin icone="lucide:inbox" texto="Nenhum incidente resolvido ainda." />
          </Card>
        ) : (
          <Card className="p-3 sm:p-4">
            <Tabela rotulo="Incidentes resolvidos">
              <thead>
                <tr>
                  <th scope="col">Incidente</th>
                  <th scope="col">Afetou</th>
                  <th scope="col">Início</th>
                  <th scope="col">Resolvido</th>
                </tr>
              </thead>
              <tbody>
                {resolvidos.map((i) => (
                  <tr key={i.id}>
                    <td className="min-w-[200px]">
                      {i.titulo}
                      <span className="block text-muted text-xs line-clamp-2">{i.mensagem}</span>
                    </td>
                    <td className="text-xs text-muted">{i.componentes.map(nomeComponente).join(", ") || "—"}</td>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(i.criadoEm)}</td>
                    <td className="text-xs text-muted whitespace-nowrap">
                      {i.resolvidoEm ? formatarDataHora(i.resolvidoEm) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          </Card>
        )}
      </Secao>
    </div>
  );
}
