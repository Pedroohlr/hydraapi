import "server-only";
import { prisma } from "../prisma";
import { log } from "../log";
import { FUSO, formatarCentavos, formatarData, formatarPct } from "../formato";
import { chaveDia, diasAtras } from "../datas";
import { gravarConfig, lerConfig } from "../precos";
import {
  novosClientes,
  passivoClientes,
  resumoRecargas,
  resumoSms,
  resumoVendas,
  ticketsAguardandoResposta,
} from "../metricas";
import { emailConfigurado, enviarLembreteVerificacao, enviarReativacao, enviarResumoDiarioAdmin } from "./index";

/**
 * E-mails agendados, chamados pelo cron a cada ~10 minutos. Cada rotina é
 * limitada por execução e marca o usuário ANTES de enviar — duas execuções
 * sobrepostas nunca mandam o mesmo e-mail duas vezes.
 */

const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;
const CHAVE_RESUMO = "email_resumo_diario_dia";

function horaEmBrasilia(d = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(d));
}

/** 24–72 h após o cadastro, sem confirmação: um único lembrete. */
async function lembretesVerificacao(): Promise<number> {
  const agora = Date.now();
  const candidatos = await prisma.usuario.findMany({
    where: {
      emailVerificadoEm: null,
      lembreteVerificacaoEm: null,
      bloqueadoEm: null,
      criadoEm: { lt: new Date(agora - DIA_MS), gt: new Date(agora - 3 * DIA_MS) },
    },
    select: { id: true, email: true, nome: true },
    take: 50,
  });
  let enviados = 0;
  for (const u of candidatos) {
    const { count } = await prisma.usuario.updateMany({
      where: { id: u.id, lembreteVerificacaoEm: null },
      data: { lembreteVerificacaoEm: new Date() },
    });
    if (count !== 1) continue;
    if (await enviarLembreteVerificacao(u)) enviados++;
  }
  return enviados;
}

/**
 * Marketing: saldo parado. Opt-in, saldo ≥ R$ 1, 30 dias sem comprar nem
 * entrar, e no máximo um a cada 30 dias.
 */
async function reativacoes(): Promise<number> {
  const limite = new Date(Date.now() - 30 * DIA_MS);
  const candidatos = await prisma.usuario.findMany({
    where: {
      emailMarketing: true,
      bloqueadoEm: null,
      saldoCentavos: { gte: 100 },
      criadoEm: { lt: limite },
      OR: [{ ultimoLoginEm: null }, { ultimoLoginEm: { lt: limite } }],
      AND: [
        { OR: [{ reativacaoEm: null }, { reativacaoEm: { lt: limite } }] },
        { pedidos: { none: { criadoEm: { gte: limite } } } },
      ],
    },
    select: { id: true, email: true, nome: true, saldoCentavos: true },
    take: 50,
  });
  let enviados = 0;
  for (const u of candidatos) {
    const { count } = await prisma.usuario.updateMany({
      where: { id: u.id, OR: [{ reativacaoEm: null }, { reativacaoEm: { lt: limite } }] },
      data: { reativacaoEm: new Date() },
    });
    if (count !== 1) continue;
    if (await enviarReativacao(u)) enviados++;
  }
  return enviados;
}

/** Números do dia anterior para a equipe, a partir das 8h de Brasília. */
async function resumoDiario(): Promise<boolean> {
  if (!process.env.EMAIL_ALERTAS && !process.env.EMAIL_SUPORTE_ADMIN) return false;
  if (horaEmBrasilia() < 8) return false;
  const hoje = chaveDia(new Date());
  if ((await lerConfig(CHAVE_RESUMO)) === hoje) return false;
  await gravarConfig(CHAVE_RESUMO, hoje);

  const intervalo = { de: diasAtras(1), ate: diasAtras(0) };
  const [vendas, recargas, novos, sms, passivo, tickets, estornos, saldoForn] = await Promise.all([
    resumoVendas(intervalo),
    resumoRecargas(intervalo),
    novosClientes(intervalo),
    resumoSms(intervalo.de, intervalo.ate),
    passivoClientes(),
    ticketsAguardandoResposta(),
    prisma.pedido.count({ where: { estornadoEm: { gte: intervalo.de, lt: intervalo.ate } } }),
    lerConfig("fornecedor_saldo_centavos"),
  ]);
  const saldoFornecedor = Number(saldoForn);

  const linhas: [string, string][] = [
    ["Vendas", `${vendas.quantidade} · ${formatarCentavos(vendas.vendaCentavos)}`],
    ["Margem", `${formatarCentavos(vendas.margemCentavos)}${vendas.margemPct !== null ? ` (${formatarPct(vendas.margemPct, 0)})` : ""}`],
    ["Recargas", `${recargas.quantidade} · ${formatarCentavos(recargas.brutoCentavos)}`],
    ["Recargas líquidas (− taxas e reembolsos)", formatarCentavos(recargas.liquidoCentavos)],
    ["Novos clientes", String(novos)],
    ["Estornos", String(estornos)],
    ["Taxa de SMS recebido", sms.taxaSucesso !== null ? formatarPct(sms.taxaSucesso, 0) : "—"],
    ["Saldo no fornecedor", Number.isFinite(saldoFornecedor) && saldoForn !== "" ? formatarCentavos(saldoFornecedor) : "—"],
    ["Saldo dos clientes (passivo)", formatarCentavos(passivo)],
  ];
  const destaques: string[] = [];
  if (tickets > 0) destaques.push(`${tickets} chamado${tickets > 1 ? "s" : ""} aguardando resposta`);
  if (Number.isFinite(saldoFornecedor) && saldoForn !== "" && saldoFornecedor < passivo) {
    destaques.push("O saldo no fornecedor está menor que o saldo dos clientes.");
  }

  return enviarResumoDiarioAdmin({ dia: formatarData(intervalo.de), linhas, destaques });
}

export async function executarRotinasEmail(): Promise<Record<string, unknown>> {
  if (!emailConfigurado()) return { pulado: "sem_provedor" };
  const r: Record<string, unknown> = {};
  for (const [nome, fn] of [
    ["lembretes", lembretesVerificacao],
    ["reativacoes", reativacoes],
    ["resumo", resumoDiario],
  ] as const) {
    try {
      r[nome] = await fn();
    } catch (erro) {
      r[nome] = "erro";
      log.error("email.rotina_falhou", { rotina: nome, erro });
    }
  }
  return r;
}
