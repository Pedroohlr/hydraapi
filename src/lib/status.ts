import "server-only";
import type { Incidente, StatusIncidente } from "@prisma/client";
import { prisma } from "./prisma";
import { FUSO } from "./formato";
import { chaveDia, diasAtras } from "./datas";
import { gravarConfig, lerConfig } from "./precos";
import { obterSaldo } from "./meusms";
import { stripe, stripeConfigurada } from "./stripe";
import { pedidosPresos } from "./metricas";
import { log } from "./log";

/**
 * Página de status (/status, /api/status e /admin/status).
 *
 * O cron chama `registrarVerificacoesStatus` a cada minuto; ela mesma se
 * limita a uma amostra por componente a cada 5 minutos (VerificacaoStatus).
 * O uptime diário sai dessas amostras; incidentes são escritos pelo admin.
 *
 * Os ids dos componentes são internos — o público só vê `nome`/`descricao`
 * (nunca o nome do fornecedor nem detalhes de erro).
 */

/* ------------------------------------------------------------ componentes */

export const COMPONENTES_STATUS = [
  { id: "api", nome: "Site e API", descricao: "Painel, site e API pública." },
  { id: "banco", nome: "Contas e saldo", descricao: "Login, carteira e histórico." },
  { id: "fornecedor", nome: "Recebimento de SMS", descricao: "Números virtuais e entrega dos códigos." },
  { id: "pagamentos", nome: "Pagamentos (Pix e cartão)", descricao: "Recargas da carteira." },
  { id: "sms", nome: "Processamento de pedidos", descricao: "Compra, acompanhamento e reembolso automático." },
] as const;

export type IdComponente = (typeof COMPONENTES_STATUS)[number]["id"];
export const IDS_COMPONENTES: readonly IdComponente[] = COMPONENTES_STATUS.map((c) => c.id);

export function nomeComponente(id: string): string {
  return COMPONENTES_STATUS.find((c) => c.id === id)?.nome ?? id;
}

export function ehComponente(id: string): id is IdComponente {
  return (IDS_COMPONENTES as readonly string[]).includes(id);
}

/* ------------------------------------------------------------- amostragem */

const CHAVE_ULTIMA = "status_ultima_verificacao";
/** Uma amostra a cada 5 min; folga de 30 s porque o cron não é pontual. */
const INTERVALO_MS = 5 * 60_000 - 30_000;
const RETENCAO_DIAS = 90;
const TIMEOUT_MS = 8_000;

/** Latência acima disso conta como "lento" (degradado), não como fora. */
const LIMITE_LENTO_MS: Record<IdComponente, number> = {
  api: 2_000,
  banco: 1_000,
  fornecedor: 6_000,
  pagamentos: 6_000,
  sms: 5_000,
};

type Amostra = { ok: boolean; latenciaMs: number | null; detalhe: string | null };

function comTimeout<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, rejeitar) => {
      timer = setTimeout(() => rejeitar(new Error(`timeout ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function medir(fn: () => Promise<string | null | void>): Promise<Amostra> {
  const inicio = Date.now();
  try {
    const detalhe = await comTimeout(fn());
    return { ok: true, latenciaMs: Date.now() - inicio, detalhe: detalhe ?? null };
  } catch (erro) {
    const msg = erro instanceof Error ? erro.message : String(erro);
    return { ok: false, latenciaMs: Date.now() - inicio, detalhe: msg.slice(0, 300) };
  }
}

const VERIFICACOES: Record<IdComponente, () => Promise<Amostra>> = {
  // Se o cron roda, a aplicação está de pé; mede uma consulta trivial pelo ORM.
  api: () =>
    medir(async () => {
      await prisma.config.findFirst({ select: { chave: true } });
    }),
  banco: () =>
    medir(async () => {
      await prisma.$queryRaw`SELECT 1`;
    }),
  // Responder já basta: saldo baixo é alerta interno, não indisponibilidade.
  fornecedor: () =>
    medir(async () => {
      await obterSaldo();
    }),
  pagamentos: async () => {
    if (!stripeConfigurada()) return { ok: false, latenciaMs: null, detalhe: "não configurado" };
    return medir(async () => {
      await stripe().balance.retrieve();
    });
  },
  // Pedidos presos em CRIANDO (falha ambígua não reconciliada) = processamento travado.
  sms: async () => {
    const r = await medir(async () => {
      const presos = await pedidosPresos(10);
      if (presos > 0) throw new Error(`${presos} pedido(s) preso(s) em CRIANDO`);
    });
    return r;
  },
};

/**
 * Grava uma amostra por componente se a última rodada tiver mais de ~5 min.
 * Devolve o resumo da rodada, ou null quando pulou. Nunca lança.
 */
export async function registrarVerificacoesStatus(): Promise<Record<string, unknown> | null> {
  try {
    const agora = Date.now();
    const ultima = new Date(await lerConfig(CHAVE_ULTIMA)).getTime();
    if (Number.isFinite(ultima) && agora - ultima < INTERVALO_MS && ultima <= agora) return null;
    // Marca antes de medir: duas execuções sobrepostas não gravam amostra dupla.
    await gravarConfig(CHAVE_ULTIMA, new Date(agora).toISOString());

    const resultados = await Promise.all(
      IDS_COMPONENTES.map(async (id) => {
        let amostra: Amostra;
        try {
          amostra = await VERIFICACOES[id]();
        } catch (erro) {
          amostra = { ok: false, latenciaMs: null, detalhe: erro instanceof Error ? erro.message : "erro" };
        }
        return { componente: id, ...amostra };
      }),
    );

    await prisma.verificacaoStatus.createMany({ data: resultados });
    const removidas = await prisma.verificacaoStatus.deleteMany({
      where: { criadoEm: { lt: diasAtras(RETENCAO_DIAS + 1) } },
    });

    const falhas = resultados.filter((r) => !r.ok);
    if (falhas.length) {
      log.warn("status.falha", {
        componentes: falhas.map((f) => ({ id: f.componente, detalhe: f.detalhe })),
      });
    }

    return {
      componentes: Object.fromEntries(
        resultados.map((r) => [r.componente, { ok: r.ok, latenciaMs: r.latenciaMs }]),
      ),
      removidas: removidas.count,
    };
  } catch (erro) {
    log.error("status.verificacao", { erro });
    return { erro: erro instanceof Error ? erro.message : "erro" };
  }
}

/* --------------------------------------------------------------- leitura */

export type NivelStatus = "operacional" | "degradado" | "indisponivel" | "sem_dados";

export const ROTULO_NIVEL: Record<NivelStatus, string> = {
  operacional: "Operacional",
  degradado: "Instável",
  indisponivel: "Fora do ar",
  sem_dados: "Sem dados recentes",
};

export const ROTULO_STATUS_INCIDENTE: Record<StatusIncidente, string> = {
  INVESTIGANDO: "Investigando",
  IDENTIFICADO: "Causa identificada",
  MONITORANDO: "Monitorando",
  RESOLVIDO: "Resolvido",
};

/** Amostra mais velha que isso não descreve o "agora" (cron parado?). */
const AMOSTRA_VALIDA_MS = 20 * 60_000;
export const DIAS_UPTIME = 90;

export type DiaUptime = {
  /** "AAAA-MM-DD" (Brasília). */
  dia: string;
  /** 0–100, ou null quando não há amostra no dia. */
  pct: number | null;
  total: number;
};

export type EstadoComponente = {
  id: IdComponente;
  nome: string;
  descricao: string;
  status: NivelStatus;
  /** Uptime no período (0–100) ou null sem amostras. */
  uptime90d: number | null;
  dias: DiaUptime[];
  ultimaVerificacao: Date | null;
};

export type ResumoStatus = {
  statusGeral: Exclude<NivelStatus, "sem_dados">;
  componentes: EstadoComponente[];
  incidentesAtivos: Incidente[];
  incidentesRecentes: Incidente[];
  atualizadoEm: Date;
};

function nivelDasAmostras(
  id: IdComponente,
  amostras: { ok: boolean; latenciaMs: number | null; criadoEm: Date }[],
  agora: number,
): NivelStatus {
  const [ultima, penultima] = amostras;
  if (!ultima || agora - ultima.criadoEm.getTime() > AMOSTRA_VALIDA_MS) return "sem_dados";
  if (!ultima.ok) {
    // Uma falha isolada é instabilidade; duas seguidas, fora do ar.
    return penultima && !penultima.ok ? "indisponivel" : "degradado";
  }
  if (ultima.latenciaMs !== null && ultima.latenciaMs > LIMITE_LENTO_MS[id]) return "degradado";
  return "operacional";
}

const PESO: Record<NivelStatus, number> = { sem_dados: 0, operacional: 1, degradado: 2, indisponivel: 3 };

/** Uptime diário por componente nos últimos `dias` dias de Brasília. */
async function uptimeDiario(dias: number, agora: Date) {
  const desde = diasAtras(dias - 1, agora);
  const linhas = await prisma.$queryRaw<{ componente: string; dia: string; total: number; oks: number }[]>`
    SELECT "componente",
           to_char((("criadoEm" AT TIME ZONE 'UTC') AT TIME ZONE ${FUSO}), 'YYYY-MM-DD') AS dia,
           COUNT(*)::int AS total,
           (COUNT(*) FILTER (WHERE "ok"))::int AS oks
      FROM "VerificacaoStatus"
     WHERE "criadoEm" >= ${desde}
     GROUP BY 1, 2`;
  const mapa = new Map<string, { total: number; oks: number }>();
  for (const l of linhas) mapa.set(`${l.componente}|${l.dia}`, { total: Number(l.total), oks: Number(l.oks) });

  const chaves: string[] = [];
  for (let i = dias - 1; i >= 0; i--) chaves.push(chaveDia(diasAtras(i, agora)));

  return (id: IdComponente) => {
    let total = 0;
    let oks = 0;
    const serie: DiaUptime[] = chaves.map((dia) => {
      const v = mapa.get(`${id}|${dia}`);
      if (!v || v.total === 0) return { dia, pct: null, total: 0 };
      total += v.total;
      oks += v.oks;
      return { dia, pct: (v.oks / v.total) * 100, total: v.total };
    });
    return { serie, uptime: total > 0 ? (oks / total) * 100 : null };
  };
}

/**
 * Tudo que a página pública e o JSON precisam: status atual por componente
 * (última amostra + incidentes ativos), uptime diário de 90 dias e status geral.
 */
export async function resumoStatus(agora = new Date()): Promise<ResumoStatus> {
  const t = agora.getTime();
  const [uptimeDe, ultimas, incidentesAtivos, incidentesRecentes] = await Promise.all([
    uptimeDiario(DIAS_UPTIME, agora),
    Promise.all(
      IDS_COMPONENTES.map((id) =>
        prisma.verificacaoStatus.findMany({
          where: { componente: id },
          orderBy: { criadoEm: "desc" },
          take: 2,
          select: { ok: true, latenciaMs: true, criadoEm: true },
        }),
      ),
    ),
    prisma.incidente.findMany({
      where: { status: { not: "RESOLVIDO" } },
      orderBy: { criadoEm: "desc" },
      take: 20,
    }),
    prisma.incidente.findMany({
      where: { status: "RESOLVIDO", resolvidoEm: { gte: new Date(t - 14 * 86_400_000) } },
      orderBy: { resolvidoEm: "desc" },
      take: 30,
    }),
  ]);

  const componentes: EstadoComponente[] = COMPONENTES_STATUS.map((c, i) => {
    let status = nivelDasAmostras(c.id, ultimas[i]!, t);
    // Incidente aberto que cita o componente: no mínimo "instável".
    if (incidentesAtivos.some((inc) => inc.componentes.includes(c.id)) && PESO[status] < PESO.degradado) {
      status = "degradado";
    }
    const { serie, uptime } = uptimeDe(c.id);
    return {
      id: c.id,
      nome: c.nome,
      descricao: c.descricao,
      status,
      uptime90d: uptime,
      dias: serie,
      ultimaVerificacao: ultimas[i]![0]?.criadoEm ?? null,
    };
  });

  return {
    statusGeral: statusGeral(componentes.map((c) => c.status), incidentesAtivos.length > 0),
    componentes,
    incidentesAtivos,
    incidentesRecentes,
    atualizadoEm: agora,
  };
}

/** Pior status entre os componentes; "sem dados" não derruba o geral. */
export function statusGeral(niveis: NivelStatus[], haIncidente = false): ResumoStatus["statusGeral"] {
  if (niveis.includes("indisponivel")) return "indisponivel";
  if (niveis.includes("degradado") || haIncidente) return "degradado";
  return "operacional";
}

/** Formato público (JSON de /api/status). */
export function serializarStatus(r: ResumoStatus) {
  return {
    status_geral: r.statusGeral,
    componentes: r.componentes.map((c) => ({
      id: c.id,
      nome: c.nome,
      status: c.status,
      uptime_90d: c.uptime90d === null ? null : Math.round(c.uptime90d * 1000) / 1000,
    })),
    incidentes_ativos: r.incidentesAtivos.map((i) => ({
      id: i.id,
      titulo: i.titulo,
      mensagem: i.mensagem,
      status: i.status.toLowerCase(),
      componentes: i.componentes.filter(ehComponente),
      criado_em: i.criadoEm.toISOString(),
      atualizado_em: i.atualizadoEm.toISOString(),
    })),
    atualizado_em: r.atualizadoEm.toISOString(),
  };
}
