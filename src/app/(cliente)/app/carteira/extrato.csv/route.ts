import { usuarioAtual } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { consumirLimite } from "@/lib/limite-taxa";
import { FILTROS_EXTRATO, ROTULO_LANCAMENTO, filtroExtrato } from "@/components/carteira-rotulos";
import { formatarDataHora } from "@/lib/formato";

const MAX_LINHAS = 20_000;

/** Campo CSV seguro: aspas escapadas e sem injeção de fórmula em planilha. */
function campo(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return `"${seguro.replace(/"/g, '""')}"`;
}

/** Centavos → "12,50" (vírgula decimal, como o Excel em pt-BR espera). */
function reais(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** Extrato da carteira em CSV (separador ";" para abrir direto no Excel brasileiro). */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Sessão expirada.", { status: 401 });

  const limite = await consumirLimite(`extrato-csv:${usuario.id}`, 10, 60_000);
  if (limite.excedeu) {
    return new Response("Muitas exportações seguidas. Tente em instantes.", {
      status: 429,
      headers: { "Retry-After": String(limite.retryAfter) },
    });
  }

  const filtro = filtroExtrato(new URL(req.url).searchParams.get("tipo"));
  const tipos = FILTROS_EXTRATO[filtro].tipos;

  const lancamentos = await prisma.lancamento.findMany({
    where: { usuarioId: usuario.id, ...(tipos ? { tipo: { in: tipos } } : {}) },
    orderBy: { criadoEm: "desc" },
    take: MAX_LINHAS,
    select: {
      id: true,
      criadoEm: true,
      tipo: true,
      descricao: true,
      centavos: true,
      saldoDepoisCentavos: true,
      pedidoId: true,
    },
  });

  const linhas = [
    ["Data (Brasília)", "Tipo", "Descrição", "Valor (R$)", "Saldo depois (R$)", "Pedido", "ID"]
      .map(campo)
      .join(";"),
    ...lancamentos.map((l) =>
      [
        formatarDataHora(l.criadoEm),
        ROTULO_LANCAMENTO[l.tipo].texto,
        l.descricao,
        reais(l.centavos),
        reais(l.saldoDepoisCentavos),
        l.pedidoId ?? "",
        l.id,
      ]
        .map(campo)
        .join(";"),
    ),
  ];

  const hoje = new Date().toISOString().slice(0, 10);
  // BOM para o Excel reconhecer UTF-8 (acentos).
  return new Response(`﻿${linhas.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="extrato-${hoje}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
