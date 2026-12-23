import { FUSO } from "./formato";

/**
 * Datas de calendário no fuso de Brasília. O servidor roda em UTC: sem isso,
 * "início do mês" começaria às 21h do último dia, e "hoje" viraria às 21h.
 */

function partesEmBrasilia(d: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    ano: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour),
    minuto: Number(p.minute),
    segundo: Number(p.second),
  };
}

/** Diferença (ms) entre o relógio de Brasília e UTC no instante dado. */
function deslocamento(d: Date): number {
  const p = partesEmBrasilia(d);
  const comoUtc = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return comoUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Instante UTC correspondente a meia-noite de (ano, mês, dia) em Brasília. */
export function meiaNoiteBrasilia(ano: number, mes: number, dia: number): Date {
  const palpite = new Date(Date.UTC(ano, mes - 1, dia));
  return new Date(palpite.getTime() - deslocamento(palpite));
}

export function inicioDoDia(agora = new Date()): Date {
  const p = partesEmBrasilia(agora);
  return meiaNoiteBrasilia(p.ano, p.mes, p.dia);
}

export function inicioDoMes(agora = new Date()): Date {
  const p = partesEmBrasilia(agora);
  return meiaNoiteBrasilia(p.ano, p.mes, 1);
}

export function inicioDoMesAnterior(agora = new Date()): Date {
  const p = partesEmBrasilia(agora);
  const mes = p.mes === 1 ? 12 : p.mes - 1;
  const ano = p.mes === 1 ? p.ano - 1 : p.ano;
  return meiaNoiteBrasilia(ano, mes, 1);
}

/** Meia-noite (Brasília) de n dias atrás. `diasAtras(0)` é o início de hoje. */
export function diasAtras(n: number, agora = new Date()): Date {
  const p = partesEmBrasilia(agora);
  const base = new Date(Date.UTC(p.ano, p.mes - 1, p.dia) - n * 86_400_000);
  return meiaNoiteBrasilia(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate());
}

/** Chave "AAAA-MM-DD" do dia em Brasília, para agrupar séries. */
export function chaveDia(d: Date): string {
  const p = partesEmBrasilia(d);
  return `${p.ano}-${String(p.mes).padStart(2, "0")}-${String(p.dia).padStart(2, "0")}`;
}
