import type { Metadata } from "next";
import NextLink from "next/link";
import { connection } from "next/server";
import type { Incidente } from "@prisma/client";
import { Icone, type NomeIcone } from "@/components/marketing/icone";
import { formatarDataHora } from "@/lib/formato";
import { log } from "@/lib/log";
import {
  DIAS_UPTIME,
  ROTULO_NIVEL,
  ROTULO_STATUS_INCIDENTE,
  ehComponente,
  nomeComponente,
  resumoStatus,
  type DiaUptime,
  type NivelStatus,
  type ResumoStatus,
} from "@/lib/status";

export const metadata: Metadata = {
  title: "Status dos serviços",
  description:
    "Disponibilidade em tempo real da Hydra: site e API, recebimento de SMS, pagamentos e processamento de pedidos, com histórico de 90 dias e incidentes.",
  alternates: { canonical: "/status" },
  openGraph: { url: "/status" },
};

/** Dias visíveis no celular (o resto aparece a partir de `sm`). */
const DIAS_CELULAR = 30;

const VISUAL_NIVEL: Record<NivelStatus, { icone: NomeIcone; texto: string }> = {
  operacional: { icone: "circle-check", texto: "text-success" },
  degradado: { icone: "triangle-alert", texto: "text-warning" },
  indisponivel: { icone: "circle-x", texto: "text-danger" },
  sem_dados: { icone: "circle-minus", texto: "text-muted" },
};

const BANNER: Record<ResumoStatus["statusGeral"], { titulo: string; texto: string; classe: string; icone: NomeIcone }> = {
  operacional: {
    titulo: "Todos os sistemas operacionais",
    texto: "Tudo funcionando normalmente.",
    classe: "border-success/40 bg-success/10 text-success",
    icone: "circle-check",
  },
  degradado: {
    titulo: "Instabilidade em parte dos serviços",
    texto: "Alguns recursos podem estar lentos ou falhando de vez em quando. Já estamos acompanhando.",
    classe: "border-warning/40 bg-warning/10 text-warning",
    icone: "triangle-alert",
  },
  indisponivel: {
    titulo: "Interrupção em andamento",
    texto: "Parte dos serviços está fora do ar. Estamos trabalhando para normalizar o quanto antes.",
    classe: "border-danger/40 bg-danger/10 text-danger",
    icone: "circle-x",
  },
};

function formatarPctUptime(v: number | null): string {
  if (v === null) return "—";
  const casas = v >= 99.99 || v === 0 ? 0 : 2;
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}

/** "2026-12-23" → "23/12/2026" (sem passar por Date: a chave já é do dia de Brasília). */
function formatarDia(chave: string): string {
  const [a, m, d] = chave.split("-");
  return `${d}/${m}/${a}`;
}

function corDoDia(pct: number | null): string {
  if (pct === null) return "bg-surface-tertiary";
  if (pct >= 99.5) return "bg-success";
  if (pct >= 95) return "bg-warning";
  return "bg-danger";
}

function BarrasUptime({ nome, dias, uptime }: { nome: string; dias: DiaUptime[]; uptime: number | null }) {
  const inicioCelular = Math.max(0, dias.length - DIAS_CELULAR);
  return (
    <div className="space-y-1.5">
      <ol
        className="flex items-stretch gap-[2px] h-8"
        aria-label={`Disponibilidade diária de ${nome} nos últimos ${DIAS_UPTIME} dias: ${formatarPctUptime(uptime)}`}
      >
        {dias.map((d, i) => {
          const rotulo =
            d.pct === null
              ? `${formatarDia(d.dia)}: sem dados`
              : `${formatarDia(d.dia)}: ${formatarPctUptime(d.pct)} disponível`;
          return (
            <li
              key={d.dia}
              title={rotulo}
              className={`flex-1 min-w-0 rounded-[2px] ${corDoDia(d.pct)} ${i < inicioCelular ? "hidden sm:block" : ""} hover:opacity-70 transition-opacity`}
            >
              <span className="sr-only">{rotulo}</span>
            </li>
          );
        })}
      </ol>
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          <span className="sm:hidden">{DIAS_CELULAR} dias atrás</span>
          <span className="hidden sm:inline">{DIAS_UPTIME} dias atrás</span>
        </span>
        <span className="mono">{formatarPctUptime(uptime)} de disponibilidade</span>
        <span>Hoje</span>
      </div>
    </div>
  );
}

function CartaoIncidente({ incidente }: { incidente: Incidente }) {
  const resolvido = incidente.status === "RESOLVIDO";
  const componentes = incidente.componentes.filter(ehComponente).map(nomeComponente);
  return (
    <article
      className={`rounded-2xl border p-5 space-y-3 ${resolvido ? "border-border bg-surface" : "border-warning/40 bg-warning/5"}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold break-words min-w-0">{incidente.titulo}</h3>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            resolvido ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
          }`}
        >
          {ROTULO_STATUS_INCIDENTE[incidente.status]}
        </span>
      </header>
      <p className="text-sm text-muted whitespace-pre-line break-words">{incidente.mensagem}</p>
      <p className="text-xs text-muted flex flex-wrap gap-x-3 gap-y-1">
        <span>Início: {formatarDataHora(incidente.criadoEm)}</span>
        {resolvido && incidente.resolvidoEm ? (
          <span>Resolvido: {formatarDataHora(incidente.resolvidoEm)}</span>
        ) : (
          <span>Atualizado: {formatarDataHora(incidente.atualizadoEm)}</span>
        )}
        {componentes.length > 0 && <span>Afeta: {componentes.join(", ")}</span>}
      </p>
    </article>
  );
}

export default async function StatusPage() {
  await connection();

  let resumo: ResumoStatus | null = null;
  try {
    resumo = await resumoStatus();
  } catch (erro) {
    log.error("status.pagina", { erro });
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
      <nav aria-label="Trilha" className="text-sm text-muted">
        <ol className="flex items-center gap-1.5">
          <li><NextLink href="/" className="hover:text-foreground">Início</NextLink></li>
          <li aria-hidden><Icone nome="chevron-right" className="size-3.5" /></li>
          <li aria-current="page" className="text-foreground">Status</li>
        </ol>
      </nav>

      <header className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight flex items-center gap-3">
          <Icone nome="activity" className="size-8 text-accent shrink-0" />
          Status dos serviços
        </h1>
        <p className="text-muted text-lg">
          Disponibilidade da Hydra em tempo real, verificada automaticamente a cada 5 minutos.
        </p>
      </header>

      {!resumo ? (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-5 flex items-start gap-3 text-warning">
          <Icone nome="triangle-alert" className="size-6 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Não foi possível carregar o status agora</p>
            <p className="text-sm text-muted">Tente de novo em alguns instantes.</p>
          </div>
        </div>
      ) : (
        <>
          <div
            role="status"
            className={`rounded-2xl border p-5 sm:p-6 flex items-start gap-3 ${BANNER[resumo.statusGeral].classe}`}
          >
            <Icone nome={BANNER[resumo.statusGeral].icone} className="size-7 shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="text-lg sm:text-xl font-semibold">{BANNER[resumo.statusGeral].titulo}</p>
              <p className="text-sm text-muted">
                {BANNER[resumo.statusGeral].texto} Atualizado em {formatarDataHora(resumo.atualizadoEm)}.
              </p>
            </div>
          </div>

          {resumo.incidentesAtivos.length > 0 && (
            <section className="space-y-3" aria-labelledby="incidentes-ativos">
              <h2 id="incidentes-ativos" className="text-xl font-semibold">Incidentes em andamento</h2>
              <div className="space-y-3">
                {resumo.incidentesAtivos.map((i) => (
                  <CartaoIncidente key={i.id} incidente={i} />
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3" aria-labelledby="componentes">
            <h2 id="componentes" className="text-xl font-semibold">Serviços</h2>
            <ul className="rounded-2xl border border-border bg-surface divide-y divide-border">
              {resumo.componentes.map((c) => {
                const v = VISUAL_NIVEL[c.status];
                return (
                  <li key={c.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-medium">{c.nome}</h3>
                        <p className="text-xs text-muted">{c.descricao}</p>
                      </div>
                      <span className={`shrink-0 inline-flex items-center gap-1.5 text-sm font-medium ${v.texto}`}>
                        <Icone nome={v.icone} className="size-4" />
                        {ROTULO_NIVEL[c.status]}
                      </span>
                    </div>
                    <BarrasUptime nome={c.nome} dias={c.dias} uptime={c.uptime90d} />
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-success" aria-hidden /> 99,5% ou mais</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warning" aria-hidden /> 95% a 99,5%</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-danger" aria-hidden /> abaixo de 95%</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-surface-tertiary" aria-hidden /> sem dados</span>
            </p>
          </section>

          <section className="space-y-3" aria-labelledby="incidentes-recentes">
            <h2 id="incidentes-recentes" className="text-xl font-semibold">Incidentes dos últimos 14 dias</h2>
            {resumo.incidentesRecentes.length === 0 ? (
              <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
                Nenhum incidente resolvido nos últimos 14 dias.
              </p>
            ) : (
              <div className="space-y-3">
                {resumo.incidentesRecentes.map((i) => (
                  <CartaoIncidente key={i.id} incidente={i} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <p className="text-sm text-muted">
        Integra com monitoramento? O mesmo status está em JSON em{" "}
        <a href="/api/status" className="mono text-accent underline underline-offset-4 break-all">/api/status</a>.
        Problema com um pedido específico? Fale com o{" "}
        <NextLink href="/app/suporte" className="text-accent underline underline-offset-4">suporte</NextLink>.
      </p>
    </div>
  );
}
