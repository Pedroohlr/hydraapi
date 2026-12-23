import "server-only";
import { Prisma, type StatusPedido } from "@prisma/client";
import { prisma } from "./prisma";
import { FUSO } from "./formato";
import { chaveDia, diasAtras, meiaNoiteBrasilia } from "./datas";
import { obterSaldo } from "./meusms";
import { conferirLedgerGlobal, usuariosDivergentes } from "./carteira";
import { CHAVES_CRON } from "./cron";

/**
 * FONTE DE VERDADE DAS MÉTRICAS DO ADMIN.
 *
 * Toda tela do admin que mostra número de negócio lê daqui. Se uma definição
 * mudar, muda aqui e em nenhum outro lugar. Valores sempre em centavos (Int).
 *
 * ─── Definições ────────────────────────────────────────────────────────────
 *
 * VENDA VÁLIDA (GMV)
 *   Pedido com `tipo = NUMERO_VIRTUAL`, `estornadoEm IS NULL` e status NOT IN
 *   (CRIANDO, FALHOU). Ou seja: o cliente pagou, recebeu o número e não teve
 *   o valor devolvido. Pedido ativo (AGUARDANDO/RECEBIDO) entra: o dinheiro
 *   já foi debitado; se ele for estornado depois, sai da conta sozinho.
 *   Data de referência: `Pedido.criadoEm` (momento da compra).
 *
 * MARGEM BRUTA
 *   soma(vendaCentavos) − soma(custoCentavos) das VENDAS VÁLIDAS.
 *   Margem % = margem / venda. Não desconta taxa da Stripe (isso é da recarga).
 *
 * TAXA DE SUCESSO DE SMS
 *   pedidos encerrados com `recebeuSms = true` / pedidos ENCERRADOS.
 *   ENCERRADO = NUMERO_VIRTUAL com status NOT IN (CRIANDO, AGUARDANDO,
 *   RECEBIDO) — exclui o que ainda está em andamento, para a taxa não cair
 *   artificialmente com pedidos que ainda podem receber. FALHOU entra no
 *   denominador (o cliente tentou e não recebeu). Para o fornecedor, a taxa se
 *   decompõe em: sucesso + "SMS não chegou" + "erro na compra" (FALHOU) = 100%.
 *
 * TEMPO ATÉ O SMS
 *   `smsRecebidoEm − criadoEm`, só de pedidos com `smsRecebidoEm` preenchido.
 *   Mostramos média e mediana (p50) — a média sozinha é puxada por outliers.
 *
 * ESTORNO
 *   Pedido NUMERO_VIRTUAL com `estornadoEm IS NOT NULL`, agrupado por
 *   `motivoEstorno`. Taxa de estorno = estornados / pedidos criados no período
 *   (exceto CRIANDO, que ainda não terminou de nascer).
 *
 * RECARGAS
 *   Pagamentos com `pagoEm` no período e status IN (PAGO, REEMBOLSADO) —
 *   o REEMBOLSADO entra para o reembolso ser abatido do mês em que o dinheiro
 *   entrou (senão um reembolso total "sumiria" com a recarga original).
 *     bruto       = soma(centavos)
 *     reembolsado = soma(reembolsadoCentavos)
 *     taxa        = soma(taxaCentavos) (Stripe; 0 quando ainda não informada)
 *     líquido     = bruto − reembolsado − taxa
 *   Ticket médio = bruto / quantidade.
 *
 * PASSIVO
 *   soma(Usuario.saldoCentavos) dos usuários com papel CLIENTE. É dinheiro já
 *   recebido que o cliente pode gastar a qualquer momento.
 *
 * COBERTURA
 *   saldo no fornecedor / passivo. < 100% = se todo mundo comprar agora,
 *   faltaria saldo no fornecedor.
 *
 * LEDGER GLOBAL
 *   soma(Usuario.saldoCentavos de TODOS) − soma(Lancamento.centavos de TODOS).
 *   Tem que ser 0. Qualquer valor diferente é bug no código de carteira.
 *
 * CLIENTES / FUNIL
 *   Só papel CLIENTE. Funil sobre os cadastros do período: cadastro →
 *   e-mail verificado → 1ª recarga (algum pagamento PAGO/REEMBOLSADO) →
 *   1ª compra (alguma VENDA VÁLIDA).
 *
 * Datas de calendário ("hoje", "mês") sempre no fuso de Brasília.
 */

/* --------------------------------------------------------------- filtros */

export const STATUS_ATIVOS: StatusPedido[] = ["AGUARDANDO", "RECEBIDO"];
export const STATUS_NAO_VENDA: StatusPedido[] = ["CRIANDO", "FALHOU"];
export const STATUS_EM_ANDAMENTO: StatusPedido[] = ["CRIANDO", "AGUARDANDO", "RECEBIDO"];

/** Filtro Prisma de VENDA VÁLIDA (ver definição no topo). */
export const FILTRO_VENDA_VALIDA = {
  tipo: "NUMERO_VIRTUAL",
  estornadoEm: null,
  status: { notIn: STATUS_NAO_VENDA },
} satisfies Prisma.PedidoWhereInput;

/** Status de pagamento que contam como dinheiro que entrou. */
export const STATUS_RECARGA = ["PAGO", "REEMBOLSADO"] as const;

// Trechos SQL fixos (sem entrada do usuário) reaproveitados nas queries cruas.
// As colunas DateTime do Prisma são `timestamp` sem fuso, gravadas em UTC:
// é preciso dizer isso ao Postgres antes de converter para Brasília.
const SQL_VALIDA = Prisma.sql`("tipo" = 'NUMERO_VIRTUAL' AND "estornadoEm" IS NULL AND "status" NOT IN ('CRIANDO', 'FALHOU'))`;
const SQL_ENCERRADO = Prisma.sql`("status" NOT IN ('CRIANDO', 'AGUARDANDO', 'RECEBIDO'))`;
const SQL_TEMPO_MS = Prisma.sql`(EXTRACT(EPOCH FROM ("smsRecebidoEm" - "criadoEm")) * 1000)`;
const fusoLocal = (coluna: string) =>
  Prisma.sql`((${Prisma.raw(`"${coluna}"`)} AT TIME ZONE 'UTC') AT TIME ZONE ${FUSO})`;

/** Converte o que vier do driver (bigint, Decimal, string, null) em number. */
function n(valor: unknown): number {
  if (valor === null || valor === undefined) return 0;
  if (typeof valor === "number") return valor;
  if (typeof valor === "bigint") return Number(valor);
  const convertido = Number(String(valor));
  return Number.isFinite(convertido) ? convertido : 0;
}

function nOuNull(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const v = n(valor);
  return Number.isFinite(v) ? v : null;
}

export function pct(parte: number, todo: number): number | null {
  return todo > 0 ? (parte / todo) * 100 : null;
}

/* --------------------------------------------------------------- períodos */

export type Intervalo = { de: Date; ate: Date };

/**
 * Período comparável anterior: mesmo "pedaço" decorrido. Hoje até 14h30 é
 * comparado com ontem até 14h30; o mês até o dia 10 com o mês anterior até o
 * dia 10 (limitado ao fim do mês anterior). Comparar um dia parcial com um
 * dia cheio faria toda manhã parecer uma queda.
 */
export function periodoAnterior(atual: Intervalo, inicioAnterior: Date): Intervalo {
  const decorrido = atual.ate.getTime() - atual.de.getTime();
  const fim = new Date(Math.min(inicioAnterior.getTime() + decorrido, atual.de.getTime()));
  return { de: inicioAnterior, ate: fim };
}

/**
 * Intervalo a partir de datas "AAAA-MM-DD" (inputs de filtro) no fuso de
 * Brasília. `ate` é inclusivo (vai até o fim do dia).
 */
export function intervaloDeFiltro(de?: string, ate?: string): { gte?: Date; lt?: Date } | undefined {
  const parse = (s?: string) => {
    const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
  };
  const a = parse(de);
  const b = parse(ate);
  if (!a && !b) return undefined;
  const r: { gte?: Date; lt?: Date } = {};
  if (a) r.gte = meiaNoiteBrasilia(a.ano, a.mes, a.dia);
  if (b) {
    const prox = new Date(Date.UTC(b.ano, b.mes - 1, b.dia) + 86_400_000);
    r.lt = meiaNoiteBrasilia(prox.getUTCFullYear(), prox.getUTCMonth() + 1, prox.getUTCDate());
  }
  return r;
}

/* ----------------------------------------------------------------- vendas */

export type ResumoVendas = {
  quantidade: number;
  vendaCentavos: number;
  custoCentavos: number;
  margemCentavos: number;
  margemPct: number | null;
  ticketMedioCentavos: number | null;
};

export async function resumoVendas(intervalo: Intervalo): Promise<ResumoVendas> {
  const r = await prisma.pedido.aggregate({
    where: { ...FILTRO_VENDA_VALIDA, criadoEm: { gte: intervalo.de, lt: intervalo.ate } },
    _sum: { vendaCentavos: true, custoCentavos: true },
    _count: { _all: true },
  });
  const venda = r._sum.vendaCentavos ?? 0;
  const custo = r._sum.custoCentavos ?? 0;
  const qtd = r._count._all;
  return {
    quantidade: qtd,
    vendaCentavos: venda,
    custoCentavos: custo,
    margemCentavos: venda - custo,
    margemPct: pct(venda - custo, venda),
    ticketMedioCentavos: qtd > 0 ? Math.round(venda / qtd) : null,
  };
}

export type PontoSerie = {
  dia: string;
  quantidade: number;
  vendaCentavos: number;
  margemCentavos: number;
};

/** Vendas válidas e margem por dia (Brasília), com dias sem venda zerados. */
export async function serieDiaria(dias = 30, agora = new Date()): Promise<PontoSerie[]> {
  const desde = diasAtras(dias - 1, agora);
  const linhas = await prisma.$queryRaw<
    { dia: string; qtd: number; venda: bigint; custo: bigint }[]
  >`
    SELECT to_char(date_trunc('day', ${fusoLocal("criadoEm")}), 'YYYY-MM-DD') AS dia,
           COUNT(*)::int AS qtd,
           COALESCE(SUM("vendaCentavos"), 0)::bigint AS venda,
           COALESCE(SUM("custoCentavos"), 0)::bigint AS custo
      FROM "Pedido"
     WHERE ${SQL_VALIDA} AND "criadoEm" >= ${desde}
     GROUP BY 1
     ORDER BY 1`;

  const porDia = new Map(linhas.map((l) => [l.dia, l]));
  const serie: PontoSerie[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const dia = chaveDia(diasAtras(i, agora));
    const l = porDia.get(dia);
    const venda = n(l?.venda);
    serie.push({
      dia,
      quantidade: n(l?.qtd),
      vendaCentavos: venda,
      margemCentavos: venda - n(l?.custo),
    });
  }
  return serie;
}

/* --------------------------------------------- desempenho por grupo (SMS) */

export type Desempenho = {
  chave: string;
  /** Pedidos NUMERO_VIRTUAL criados no período (qualquer status). */
  total: number;
  encerrados: number;
  sucesso: number;
  /** Compra que falhou no fornecedor (status FALHOU). */
  falhas: number;
  /** Encerrados sem SMS e sem falha de compra. */
  semSms: number;
  estornados: number;
  ativos: number;
  vendas: number;
  vendaCentavos: number;
  custoCentavos: number;
  margemCentavos: number;
  taxaSucesso: number | null;
  taxaFalha: number | null;
  tempoMedioMs: number | null;
  tempoMedianaMs: number | null;
};

/**
 * Desempenho agrupado por servidor ou por serviço (produto), numa única
 * passada pelo índice (produto, servidor, criadoEm).
 */
export async function desempenhoPor(
  grupo: "servidor" | "produto",
  desde: Date,
  opcoes: { limite?: number; ordenarPor?: "venda" | "total" } = {},
): Promise<Desempenho[]> {
  const coluna = Prisma.raw(grupo === "servidor" ? `"servidor"` : `"produto"`);
  const ordem = Prisma.raw(opcoes.ordenarPor === "total" ? "total" : "venda");
  const limite = opcoes.limite ?? 500;

  const linhas = await prisma.$queryRaw<Record<string, unknown>[]>`
    SELECT COALESCE(${coluna}::text, '—') AS chave,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE ${SQL_ENCERRADO})::int AS encerrados,
           COUNT(*) FILTER (WHERE ${SQL_ENCERRADO} AND "recebeuSms")::int AS sucesso,
           COUNT(*) FILTER (WHERE "status" = 'FALHOU')::int AS falhas,
           COUNT(*) FILTER (WHERE "estornadoEm" IS NOT NULL)::int AS estornados,
           COUNT(*) FILTER (WHERE "status" IN ('AGUARDANDO', 'RECEBIDO'))::int AS ativos,
           COUNT(*) FILTER (WHERE ${SQL_VALIDA})::int AS vendas,
           COALESCE(SUM("vendaCentavos") FILTER (WHERE ${SQL_VALIDA}), 0)::bigint AS venda,
           COALESCE(SUM("custoCentavos") FILTER (WHERE ${SQL_VALIDA}), 0)::bigint AS custo,
           AVG(${SQL_TEMPO_MS}) FILTER (WHERE "smsRecebidoEm" IS NOT NULL)::float8 AS tempo_medio,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY ${SQL_TEMPO_MS})
              FILTER (WHERE "smsRecebidoEm" IS NOT NULL))::float8 AS tempo_mediana
      FROM "Pedido"
     WHERE "tipo" = 'NUMERO_VIRTUAL' AND "criadoEm" >= ${desde}
     GROUP BY 1
     ORDER BY ${ordem} DESC, total DESC
     LIMIT ${limite}`;

  return linhas.map((l) => {
    const encerrados = n(l.encerrados);
    const sucesso = n(l.sucesso);
    const falhas = n(l.falhas);
    const venda = n(l.venda);
    return {
      chave: String(l.chave),
      total: n(l.total),
      encerrados,
      sucesso,
      falhas,
      semSms: Math.max(0, encerrados - sucesso - falhas),
      estornados: n(l.estornados),
      ativos: n(l.ativos),
      vendas: n(l.vendas),
      vendaCentavos: venda,
      custoCentavos: n(l.custo),
      margemCentavos: venda - n(l.custo),
      taxaSucesso: pct(sucesso, encerrados),
      taxaFalha: pct(falhas, encerrados),
      tempoMedioMs: nOuNull(l.tempo_medio),
      tempoMedianaMs: nOuNull(l.tempo_mediana),
    };
  });
}

/** Totais de SMS do período (mesmas definições, sem agrupar). */
export async function resumoSms(desde: Date, ate?: Date) {
  const fim = ate ? Prisma.sql`AND "criadoEm" < ${ate}` : Prisma.empty;
  const [l] = await prisma.$queryRaw<Record<string, unknown>[]>`
    SELECT COUNT(*) FILTER (WHERE ${SQL_ENCERRADO})::int AS encerrados,
           COUNT(*) FILTER (WHERE ${SQL_ENCERRADO} AND "recebeuSms")::int AS sucesso,
           COUNT(*) FILTER (WHERE "status" = 'FALHOU')::int AS falhas,
           AVG(${SQL_TEMPO_MS}) FILTER (WHERE "smsRecebidoEm" IS NOT NULL)::float8 AS tempo_medio,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY ${SQL_TEMPO_MS})
              FILTER (WHERE "smsRecebidoEm" IS NOT NULL))::float8 AS tempo_mediana
      FROM "Pedido"
     WHERE "tipo" = 'NUMERO_VIRTUAL' AND "criadoEm" >= ${desde} ${fim}`;
  const encerrados = n(l?.encerrados);
  const sucesso = n(l?.sucesso);
  const falhas = n(l?.falhas);
  return {
    encerrados,
    sucesso,
    falhas,
    taxaSucesso: pct(sucesso, encerrados),
    taxaFalha: pct(falhas, encerrados),
    tempoMedioMs: nOuNull(l?.tempo_medio),
    tempoMedianaMs: nOuNull(l?.tempo_mediana),
  };
}

/** Volume por hora (Brasília) nas últimas `horas` horas. */
export async function volumePorHora(horas = 24, agora = new Date()) {
  const desde = new Date(agora.getTime() - horas * 3_600_000);
  const linhas = await prisma.$queryRaw<Record<string, unknown>[]>`
    SELECT to_char(date_trunc('hour', ${fusoLocal("criadoEm")}), 'YYYY-MM-DD"T"HH24') AS hora,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE "recebeuSms")::int AS sucesso,
           COUNT(*) FILTER (WHERE "status" = 'FALHOU')::int AS falhas
      FROM "Pedido"
     WHERE "tipo" = 'NUMERO_VIRTUAL' AND "criadoEm" >= ${desde}
     GROUP BY 1
     ORDER BY 1`;
  const porHora = new Map(linhas.map((l) => [String(l.hora), l]));

  // Preenche as horas vazias para o gráfico não "pular".
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const chaveHora = (d: Date) => {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}`;
  };
  const serie: { hora: string; total: number; sucesso: number; falhas: number }[] = [];
  for (let i = horas - 1; i >= 0; i--) {
    const chave = chaveHora(new Date(agora.getTime() - i * 3_600_000));
    const l = porHora.get(chave);
    serie.push({ hora: chave, total: n(l?.total), sucesso: n(l?.sucesso), falhas: n(l?.falhas) });
  }
  return serie;
}

/* ----------------------------------------------------------------- estorno */

export const ROTULO_MOTIVO_ESTORNO: Record<string, string> = {
  fornecedor_falhou: "Falha na compra",
  sem_sms: "SMS não chegou",
  cancelado: "Cancelado pelo cliente",
  expirado: "Expirou sem SMS",
  reportado: "Número reportado",
  nao_encontrado: "Pedido não encontrado no fornecedor",
  preso_criando: "Preso na criação",
  manual: "Estorno manual (admin)",
};

export function rotuloMotivoEstorno(motivo: string | null | undefined): string {
  if (!motivo) return "Sem motivo registrado";
  return ROTULO_MOTIVO_ESTORNO[motivo] ?? motivo;
}

export async function estornosPorMotivo(desde: Date) {
  const [grupos, base] = await Promise.all([
    prisma.pedido.groupBy({
      by: ["motivoEstorno"],
      where: { tipo: "NUMERO_VIRTUAL", estornadoEm: { not: null }, criadoEm: { gte: desde } },
      _count: { _all: true },
      _sum: { vendaCentavos: true },
    }),
    prisma.pedido.count({
      where: { tipo: "NUMERO_VIRTUAL", criadoEm: { gte: desde }, status: { not: "CRIANDO" } },
    }),
  ]);
  const itens = grupos
    .map((g) => ({
      motivo: g.motivoEstorno,
      rotulo: rotuloMotivoEstorno(g.motivoEstorno),
      quantidade: g._count._all,
      centavos: g._sum.vendaCentavos ?? 0,
      taxa: pct(g._count._all, base),
    }))
    .sort((a, b) => b.quantidade - a.quantidade);
  const total = itens.reduce((s, i) => s + i.quantidade, 0);
  return {
    base,
    total,
    centavos: itens.reduce((s, i) => s + i.centavos, 0),
    taxa: pct(total, base),
    itens,
  };
}

/* ---------------------------------------------------------------- recargas */

export type ResumoRecargas = {
  quantidade: number;
  brutoCentavos: number;
  reembolsadoCentavos: number;
  taxaCentavos: number;
  liquidoCentavos: number;
  ticketMedioCentavos: number | null;
};

export async function resumoRecargas(intervalo: Intervalo): Promise<ResumoRecargas> {
  const r = await prisma.pagamento.aggregate({
    where: {
      status: { in: [...STATUS_RECARGA] },
      pagoEm: { gte: intervalo.de, lt: intervalo.ate },
    },
    _sum: { centavos: true, reembolsadoCentavos: true, taxaCentavos: true },
    _count: { _all: true },
  });
  const bruto = r._sum.centavos ?? 0;
  const reembolsado = r._sum.reembolsadoCentavos ?? 0;
  const taxa = r._sum.taxaCentavos ?? 0;
  return {
    quantidade: r._count._all,
    brutoCentavos: bruto,
    reembolsadoCentavos: reembolsado,
    taxaCentavos: taxa,
    liquidoCentavos: bruto - reembolsado - taxa,
    ticketMedioCentavos: r._count._all > 0 ? Math.round(bruto / r._count._all) : null,
  };
}

export const ROTULO_METODO: Record<string, string> = {
  card: "Cartão",
  pix: "Pix",
  link: "Link",
  boleto: "Boleto",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
};

export function rotuloMetodo(metodo: string | null | undefined): string {
  if (!metodo) return "Não informado";
  return ROTULO_METODO[metodo] ?? metodo;
}

export async function recargasPorMetodo(intervalo: Intervalo) {
  const grupos = await prisma.pagamento.groupBy({
    by: ["metodo"],
    where: {
      status: { in: [...STATUS_RECARGA] },
      pagoEm: { gte: intervalo.de, lt: intervalo.ate },
    },
    _count: { _all: true },
    _sum: { centavos: true, reembolsadoCentavos: true, taxaCentavos: true },
  });
  return grupos
    .map((g) => {
      const bruto = g._sum.centavos ?? 0;
      return {
        metodo: g.metodo,
        rotulo: rotuloMetodo(g.metodo),
        quantidade: g._count._all,
        brutoCentavos: bruto,
        liquidoCentavos: bruto - (g._sum.reembolsadoCentavos ?? 0) - (g._sum.taxaCentavos ?? 0),
        ticketMedioCentavos: g._count._all > 0 ? Math.round(bruto / g._count._all) : null,
      };
    })
    .sort((a, b) => b.brutoCentavos - a.brutoCentavos);
}

/* ---------------------------------------------------------------- clientes */

export async function novosClientes(intervalo: Intervalo) {
  return prisma.usuario.count({
    where: { papel: "CLIENTE", criadoEm: { gte: intervalo.de, lt: intervalo.ate } },
  });
}

/** Funil dos cadastros feitos desde `desde` (ver definição no topo). */
export async function funil(desde: Date) {
  const base = { papel: "CLIENTE" as const, criadoEm: { gte: desde } };
  const [cadastros, verificados, recarregaram, compraram] = await Promise.all([
    prisma.usuario.count({ where: base }),
    prisma.usuario.count({ where: { ...base, emailVerificadoEm: { not: null } } }),
    prisma.usuario.count({
      where: { ...base, pagamentos: { some: { status: { in: [...STATUS_RECARGA] } } } },
    }),
    prisma.usuario.count({ where: { ...base, pedidos: { some: FILTRO_VENDA_VALIDA } } }),
  ]);
  return [
    { etapa: "Cadastro", quantidade: cadastros, taxa: cadastros > 0 ? 100 : null },
    { etapa: "E-mail verificado", quantidade: verificados, taxa: pct(verificados, cadastros) },
    { etapa: "1ª recarga", quantidade: recarregaram, taxa: pct(recarregaram, cadastros) },
    { etapa: "1ª compra", quantidade: compraram, taxa: pct(compraram, cadastros) },
  ];
}

/** Origem (utm_source) dos cadastros, com quantos viraram pagantes. */
export async function origemCadastros(desde: Date, limite = 10) {
  const linhas = await prisma.$queryRaw<Record<string, unknown>[]>`
    SELECT COALESCE(NULLIF(u."utmSource", ''), '') AS origem,
           COALESCE(NULLIF(u."utmMedium", ''), '') AS meio,
           COUNT(*)::int AS cadastros,
           COUNT(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM "Pagamento" p
              WHERE p."usuarioId" = u."id" AND p."status" IN ('PAGO', 'REEMBOLSADO')
           ))::int AS pagantes
      FROM "Usuario" u
     WHERE u."papel" = 'CLIENTE' AND u."criadoEm" >= ${desde}
     GROUP BY 1, 2
     ORDER BY cadastros DESC
     LIMIT ${limite}`;
  return linhas.map((l) => {
    const cadastros = n(l.cadastros);
    const pagantes = n(l.pagantes);
    return {
      origem: String(l.origem) || "(direto / sem UTM)",
      meio: String(l.meio) || null,
      cadastros,
      pagantes,
      conversao: pct(pagantes, cadastros),
    };
  });
}

/* ------------------------------------------------------------------- saúde */

export async function passivoClientes(): Promise<number> {
  const r = await prisma.usuario.aggregate({
    where: { papel: "CLIENTE" },
    _sum: { saldoCentavos: true },
  });
  return r._sum.saldoCentavos ?? 0;
}

/**
 * Ledger global: tem que dar diferença 0 (ver definição no topo). Usa as
 * funções do núcleo (`lib/carteira`) para haver uma só implementação.
 */
export async function conferirLedger() {
  const [global, divergentes] = await Promise.all([
    conferirLedgerGlobal(),
    usuariosDivergentes(50),
  ]);
  return {
    saldoCentavos: global.saldoTotal,
    ledgerCentavos: global.ledgerTotal,
    diferencaCentavos: global.diferenca,
    divergentes,
    /** Limitado a 50: "50" significa "50 ou mais". */
    contasDivergentes: divergentes.length,
    confere: global.diferenca === 0 && divergentes.length === 0,
  };
}

/** Pedido parado em CRIANDO por mais de `minutos` (o cron deveria resolver). */
export async function pedidosPresos(minutos = 5) {
  return prisma.pedido.count({
    where: { status: "CRIANDO", criadoEm: { lt: new Date(Date.now() - minutos * 60_000) } },
  });
}

export async function pedidosAtivos() {
  return prisma.pedido.count({
    where: { tipo: "NUMERO_VIRTUAL", status: { in: STATUS_ATIVOS } },
  });
}

/** Última execução do cron (Config `cron_ultima_execucao`, ISO). */
export async function statusCron(limiteMs = 5 * 60_000) {
  const registros = await prisma.config.findMany({
    where: { chave: { in: [CHAVES_CRON.ultimaExecucao, CHAVES_CRON.ultimoResultado] } },
  });
  const valor = (c: string) => registros.find((r) => r.chave === c)?.valor;
  const bruto = valor(CHAVES_CRON.ultimaExecucao);
  const data = bruto ? new Date(bruto) : null;
  const valida = data && !Number.isNaN(data.getTime()) ? data : null;
  const idadeMs = valida ? Date.now() - valida.getTime() : null;
  let resultado: Record<string, unknown> | null = null;
  try {
    const r = valor(CHAVES_CRON.ultimoResultado);
    resultado = r ? (JSON.parse(r) as Record<string, unknown>) : null;
  } catch {
    resultado = null;
  }
  return {
    ultimaExecucao: valida,
    idadeMs,
    atrasado: idadeMs === null || idadeMs > limiteMs,
    resultado,
  };
}

export type SaldoFornecedor =
  | { ok: true; centavos: number; congeladoCentavos: number | null; cache: false }
  | { ok: true; centavos: number; congeladoCentavos: null; cache: true; em: Date | null; erro: string }
  | { ok: false; erro: string };

/**
 * Saldo no fornecedor em centavos; nunca lança. Se a consulta ao vivo
 * falhar, usa o valor em cache que o cron grava a cada ~10 min
 * (`fornecedor_saldo_centavos` / `fornecedor_saldo_em`).
 */
export async function saldoFornecedor(): Promise<SaldoFornecedor> {
  let erro: string;
  try {
    const s = await obterSaldo();
    const valor = Number.parseFloat(String(s.balance));
    if (!Number.isNaN(valor)) {
      const congelado = Number.parseFloat(String(s.frozen));
      return {
        ok: true,
        centavos: Math.round(valor * 100),
        congeladoCentavos: Number.isNaN(congelado) ? null : Math.round(congelado * 100),
        cache: false,
      };
    }
    erro = "O fornecedor devolveu um saldo inválido.";
  } catch (e) {
    erro = e instanceof Error ? e.message : "Fornecedor indisponível.";
  }

  try {
    const cache = await prisma.config.findMany({
      where: { chave: { in: [CHAVES_CRON.saldoFornecedor, CHAVES_CRON.saldoFornecedorEm] } },
    });
    const c = cache.find((r) => r.chave === CHAVES_CRON.saldoFornecedor)?.valor;
    const em = cache.find((r) => r.chave === CHAVES_CRON.saldoFornecedorEm)?.valor;
    const centavos = c !== undefined ? Number.parseInt(c, 10) : Number.NaN;
    if (!Number.isNaN(centavos)) {
      const data = em ? new Date(em) : null;
      return {
        ok: true,
        centavos,
        congeladoCentavos: null,
        cache: true,
        em: data && !Number.isNaN(data.getTime()) ? data : null,
        erro,
      };
    }
  } catch {
    // sem cache: cai no erro abaixo
  }
  return { ok: false, erro };
}

/** Cobertura do passivo pelo saldo no fornecedor (%). Null sem passivo. */
export function cobertura(saldoFornecedorCentavos: number, passivoCentavos: number): number | null {
  if (passivoCentavos <= 0) return null;
  return (saldoFornecedorCentavos / passivoCentavos) * 100;
}

/* ------------------------------------------------------------------ outros */

/** Contagem da lista de espera por produto. */
export async function listaDeEspera() {
  const grupos = await prisma.interesseProduto.groupBy({
    by: ["produto"],
    _count: { _all: true },
  });
  return Object.fromEntries(grupos.map((g) => [g.produto, g._count._all])) as Record<string, number>;
}

/**
 * Tickets abertos cuja última mensagem é do cliente — ou seja, esperando o
 * suporte responder.
 */
export async function ticketsAguardandoResposta(): Promise<number> {
  const [r] = await prisma.$queryRaw<{ qtd: number }[]>`
    SELECT COUNT(*)::int AS qtd
      FROM "Ticket" t
     WHERE t."status" = 'ABERTO'
       AND COALESCE((
         SELECT m."deAdmin" FROM "MensagemTicket" m
          WHERE m."ticketId" = t."id"
          ORDER BY m."criadoEm" DESC
          LIMIT 1
       ), false) = false`;
  return n(r?.qtd);
}

/** Ids dos tickets aguardando resposta (para o filtro do suporte). */
export async function idsTicketsAguardando(limite = 2000): Promise<string[]> {
  const linhas = await prisma.$queryRaw<{ id: string }[]>`
    SELECT t."id"
      FROM "Ticket" t
     WHERE t."status" = 'ABERTO'
       AND COALESCE((
         SELECT m."deAdmin" FROM "MensagemTicket" m
          WHERE m."ticketId" = t."id"
          ORDER BY m."criadoEm" DESC
          LIMIT 1
       ), false) = false
     LIMIT ${limite}`;
  return linhas.map((l) => l.id);
}

/** KPIs de um cliente (detalhe do usuário). */
export async function kpisCliente(usuarioId: string) {
  const [recargas, vendas, pedidos, sms] = await Promise.all([
    prisma.pagamento.aggregate({
      where: { usuarioId, status: { in: [...STATUS_RECARGA] } },
      _sum: { centavos: true, reembolsadoCentavos: true },
      _count: { _all: true },
    }),
    prisma.pedido.aggregate({
      where: { usuarioId, ...FILTRO_VENDA_VALIDA },
      _sum: { vendaCentavos: true, custoCentavos: true },
      _count: { _all: true },
    }),
    prisma.pedido.count({ where: { usuarioId, tipo: "NUMERO_VIRTUAL" } }),
    prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT COUNT(*) FILTER (WHERE ${SQL_ENCERRADO})::int AS encerrados,
             COUNT(*) FILTER (WHERE ${SQL_ENCERRADO} AND "recebeuSms")::int AS sucesso
        FROM "Pedido"
       WHERE "usuarioId" = ${usuarioId} AND "tipo" = 'NUMERO_VIRTUAL'`,
  ]);
  const venda = vendas._sum.vendaCentavos ?? 0;
  const custo = vendas._sum.custoCentavos ?? 0;
  const encerrados = n(sms[0]?.encerrados);
  return {
    recarregadoCentavos: (recargas._sum.centavos ?? 0) - (recargas._sum.reembolsadoCentavos ?? 0),
    recargas: recargas._count._all,
    gastoCentavos: venda,
    margemCentavos: venda - custo,
    vendas: vendas._count._all,
    pedidos,
    taxaSucesso: pct(n(sms[0]?.sucesso), encerrados),
  };
}
