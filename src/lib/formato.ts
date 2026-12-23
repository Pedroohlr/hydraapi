/**
 * Formatação pura, segura para componentes client (não importa Prisma nem
 * nada de servidor). Todas as datas são mostradas no fuso de Brasília,
 * independente do fuso do servidor ou do navegador — assim o HTML do
 * servidor e o do cliente batem (sem hydration mismatch) e o horário é o
 * mesmo que o cliente vê no extrato e no suporte.
 */

export const FUSO = "America/Sao_Paulo";

export function formatarCentavos(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Centavos a partir de um texto digitado ("12,50", "12.50", "R$ 1.000,00"). */
export function paraCentavos(texto: string): number | null {
  const bruto = texto.trim().replace(/[^\d,.-]/g, "");
  if (!bruto || bruto.includes("-")) return null;

  let normalizado: string;
  if (bruto.includes(",")) {
    // Formato brasileiro: ponto é milhar, vírgula é decimal.
    normalizado = bruto.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(bruto)) {
    // "1.000" ou "1.000.000": ponto como milhar.
    normalizado = bruto.replace(/\./g, "");
  } else {
    normalizado = bruto;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalizado)) return null;
  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) return null;
  return Math.round(numero * 100);
}

function data(valor: string | number | Date): Date | null {
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatarDataHora(valor: string | number | Date): string {
  const d = data(valor);
  if (!d) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: FUSO });
}

export function formatarData(valor: string | number | Date): string {
  const d = data(valor);
  if (!d) return "—";
  return d.toLocaleDateString("pt-BR", { dateStyle: "short", timeZone: FUSO });
}

export function formatarHora(valor: string | number | Date): string {
  const d = data(valor);
  if (!d) return "—";
  return d.toLocaleTimeString("pt-BR", { timeStyle: "short", timeZone: FUSO });
}

export function formatarPct(valor: number, casas = 1): string {
  if (!Number.isFinite(valor)) return "—";
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 })}%`;
}

/** Duração curta: "45s", "2min 10s", "1h 05min". */
export function formatarDuracao(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min}min ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(min / 60);
  return `${h}h ${String(min % 60).padStart(2, "0")}min`;
}
