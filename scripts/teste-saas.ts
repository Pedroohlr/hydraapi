/**
 * Teste do núcleo financeiro. Roda contra o Postgres local (DATABASE_URL) com
 * o fornecedor SIMULADO (fetch falso) e eventos da Stripe montados à mão —
 * não chama nenhum serviço externo e não gasta dinheiro.
 *
 *   npm run test:core
 *
 * Cobre: ledger, concorrência, preço (markup/fixo/piso/país/DDD), compra
 * feliz, recusas sem débito, falha definitiva com estorno, falha ambígua com
 * reconciliação, resposta tardia após estorno, SMS que não regride, estorno
 * único sob concorrência, 404 transitório, fornecedor fora, regras de ação,
 * limites antifraude, conta bloqueada, webhook duplicado e concorrente, Pix
 * assíncrono, reembolso parcial/total, chargeback, estorno manual, limite de
 * taxa e conferência global do ledger.
 */
import "./teste-env";
import { PrismaClient, type Pedido } from "@prisma/client";
import type Stripe from "stripe";
import { creditar, debitar, conferirSaldo, SaldoInsuficiente } from "../src/lib/carteira";
import { calcularPreco, escolherRegra, gravarConfig } from "../src/lib/precos";
import { paraCentavos } from "../src/lib/formato";
import {
  acaoNoPedido,
  cancelarAutomaticos,
  comprarNumero,
  cotarNumero,
  estornar,
  estornarManual,
  reconciliarCriando,
  sincronizar,
} from "../src/lib/pedidos";
import { processarEvento, conferirLimitesRecarga } from "../src/lib/stripe";
import { consumirLimite } from "../src/lib/limite-taxa";
import { inicioDoMes, meiaNoiteBrasilia } from "../src/lib/datas";

const prisma = new PrismaClient();

let passou = 0;
let falhou = 0;
const usuariosDoTeste: string[] = [];

function ok(nome: string, condicao: boolean, detalhe?: unknown) {
  if (condicao) {
    passou++;
    console.log(`  OK    ${nome}`);
  } else {
    falhou++;
    console.log(`  FALHA ${nome}${detalhe !== undefined ? ` — ${JSON.stringify(detalhe)}` : ""}`);
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Fornecedor simulado
// ---------------------------------------------------------------------------
type PedidoFalso = {
  id: number;
  product: string;
  phone: string;
  country: string | null;
  operator: string | null;
  price: string;
  status: string;
  messages: { code: string | null; text: string | null; sender: string | null; received_at: string | null }[];
  server: number;
  created_at: string;
  expires: string | null;
};

const fornecedor = {
  proximoId: 900_000 + Math.floor(Math.random() * 50_000),
  pedidos: new Map<number, PedidoFalso>(),
  /** ok | recusa409 | timeout_criando | timeout_sem_criar | lento | fora */
  modoCompra: "ok" as string,
  atrasoMs: 0,
  /** Força status HTTP em GET /orders/:id (404, 500) */
  statusConsulta: null as number | null,
  cancelados: [] as number[],
  chamadasConsulta: 0,
};

function novoPedidoFalso(product: string, server: number, country: string | null, price: string): PedidoFalso {
  const id = fornecedor.proximoId++;
  const p: PedidoFalso = {
    id,
    product,
    phone: `55119${String(id).padStart(8, "0")}`,
    country,
    operator: null,
    price,
    status: "PENDING",
    messages: [],
    server,
    created_at: new Date().toISOString(),
    expires: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
  };
  fornecedor.pedidos.set(id, p);
  return p;
}

const CATALOGO: Record<string, { price: string; count: number; paises: { country: string; price: string; count: number }[] }> = {
  teste_whatsapp: {
    price: "1.00",
    count: 10,
    paises: [
      { country: "usa", price: "5.00", count: 3 },
      { country: "brazil", price: "1.00", count: 10 },
    ],
  },
  teste_sem_estoque: { price: "0.50", count: 0, paises: [] },
};

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

const fetchOriginal = globalThis.fetch;
globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
  if (url.hostname !== "fornecedor.teste") return fetchOriginal(entrada, init);
  const caminho = url.pathname.replace("/api/v1", "");
  const metodo = init?.method ?? "GET";

  if (caminho === "/balance") return json({ balance: "1000.00", frozen: "0", currency: "BRL" });

  if (caminho === "/services") {
    return json(
      Object.entries(CATALOGO).map(([product, c]) => ({
        product,
        price: c.price,
        count: c.count,
        rate: null,
        countries: c.paises.map((p) => p.country),
      })),
    );
  }

  const paises = caminho.match(/^\/services\/([^/]+)\/countries$/);
  if (paises) {
    const c = CATALOGO[decodeURIComponent(paises[1])];
    if (!c || c.paises.length === 0) return json({ detail: "not found" }, 404);
    return json(c.paises);
  }

  if (caminho === "/orders" && metodo === "POST") {
    const corpo = JSON.parse(String(init?.body ?? "{}"));
    const c = CATALOGO[corpo.product];
    const preco = corpo.country ? c?.paises.find((p) => p.country === corpo.country)?.price ?? c?.price : c?.price;
    const modo = fornecedor.modoCompra;
    if (modo === "recusa409") return json({ detail: "no numbers" }, 409);
    if (modo === "fora") return json({ detail: "bad gateway" }, 502);
    if (modo === "timeout_criando") {
      novoPedidoFalso(corpo.product, corpo.server, corpo.country ?? null, preco ?? "1.00");
      const e = new Error("The operation was aborted due to timeout");
      e.name = "TimeoutError";
      throw e;
    }
    if (modo === "timeout_sem_criar") {
      const e = new Error("The operation was aborted due to timeout");
      e.name = "TimeoutError";
      throw e;
    }
    if (modo === "lento") await espera(fornecedor.atrasoMs);
    return json(novoPedidoFalso(corpo.product, corpo.server, corpo.country ?? null, preco ?? "1.00"), 201);
  }

  if (caminho === "/orders" && metodo === "GET") {
    return json([...fornecedor.pedidos.values()].reverse());
  }

  const consulta = caminho.match(/^\/orders\/(\d+)$/);
  if (consulta) {
    fornecedor.chamadasConsulta++;
    if (fornecedor.statusConsulta) return json({ detail: "erro simulado" }, fornecedor.statusConsulta);
    const p = fornecedor.pedidos.get(Number(consulta[1]));
    return p ? json(p) : json({ detail: "not found" }, 404);
  }

  const acao = caminho.match(/^\/orders\/(\d+)\/(\w+)$/);
  if (acao && metodo === "POST") {
    const p = fornecedor.pedidos.get(Number(acao[1]));
    if (!p) return json({ detail: "not found" }, 404);
    if (acao[2] === "cancel") {
      p.status = "CANCELED";
      fornecedor.cancelados.push(p.id);
    } else if (acao[2] === "finish") p.status = "FINISHED";
    else if (acao[2] === "ban") p.status = "BANNED";
    return json(p);
  }

  return json({ detail: `rota simulada inexistente: ${metodo} ${caminho}` }, 404);
}) as typeof fetch;

// ---------------------------------------------------------------------------

async function novoUsuario(prefixo: string, saldo = 0) {
  const u = await prisma.usuario.create({
    data: {
      email: `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemplo.local`,
      nome: `Teste ${prefixo}`,
      senhaHash: "x",
      papel: "CLIENTE",
    },
  });
  usuariosDoTeste.push(u.id);
  if (saldo > 0) {
    await creditar({ usuarioId: u.id, tipo: "BONUS", centavos: saldo, descricao: "Saldo de teste" });
  }
  return u;
}

async function saldoDe(id: string) {
  return (await prisma.usuario.findUniqueOrThrow({ where: { id } })).saldoCentavos;
}

async function lancamentosDe(pedidoId: string, tipo: "ESTORNO" | "COMPRA") {
  return prisma.lancamento.count({ where: { pedidoId, tipo } });
}

function eventoStripe(id: string, type: string, objeto: unknown): Stripe.Event {
  return { id, type, livemode: false, data: { object: objeto } } as unknown as Stripe.Event;
}

async function main() {
  const regrasCriadas: string[] = [];
  const configsAlteradas: string[] = [];

  try {
    // Regras de preço do catálogo simulado: markup de 100%.
    for (const produto of ["teste_whatsapp", "teste_sem_estoque"]) {
      const r = await prisma.precoServico.upsert({
        where: { tipo_produto_servidor: { tipo: "NUMERO_VIRTUAL", produto, servidor: 1 } },
        create: { tipo: "NUMERO_VIRTUAL", produto, servidor: 1, markupPct: 100, ativo: true },
        update: { markupPct: 100, ativo: true, precoFixoCentavos: null, minimoCentavos: null },
      });
      regrasCriadas.push(r.id);
    }

    console.log("\n== 1. Carteira e ledger ==");
    const u1 = await novoUsuario("ledger");
    await creditar({ usuarioId: u1.id, tipo: "RECARGA", centavos: 5000, descricao: "Recarga" });
    ok("crédito aplicado", (await saldoDe(u1.id)) === 5000);
    await debitar({ usuarioId: u1.id, tipo: "COMPRA", centavos: 1500, descricao: "Compra" });
    ok("débito aplicado", (await saldoDe(u1.id)) === 3500);
    ok("saldo confere com o ledger", (await conferirSaldo(u1.id)).confere);

    let recusou = false;
    try {
      await debitar({ usuarioId: u1.id, tipo: "COMPRA", centavos: 999999, descricao: "x" });
    } catch (e) {
      recusou = e instanceof SaldoInsuficiente;
    }
    ok("débito acima do saldo é recusado", recusou);
    ok("saldo intacto após recusa", (await saldoDe(u1.id)) === 3500);

    console.log("\n== 2. Concorrência: 5 débitos simultâneos com saldo para 3 ==");
    const u2 = await novoUsuario("corrida", 300);
    const r2 = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        debitar({ usuarioId: u2.id, tipo: "COMPRA", centavos: 100, descricao: "corrida" }),
      ),
    );
    ok("3 aprovados", r2.filter((r) => r.status === "fulfilled").length === 3);
    ok("saldo final zero", (await saldoDe(u2.id)) === 0);
    ok("ledger confere", (await conferirSaldo(u2.id)).confere);

    console.log("\n== 3. Preço ==");
    const base = {
      id: "r", tipo: "NUMERO_VIRTUAL", produto: "p", servidor: null, markupPct: null,
      precoFixoCentavos: null, minimoCentavos: null, custoManualCentavos: null, ativo: true,
      criadoEm: new Date(), atualizadoEm: new Date(),
    } as unknown as Parameters<typeof calcularPreco>[1] & object;
    ok("markup padrão arredonda pra cima", calcularPreco("1.01", base, 60)?.vendaCentavos === 162);
    ok("preço fixo", calcularPreco("5", { ...base, precoFixoCentavos: 300 }, 60)?.vendaCentavos === 300);
    ok("piso", calcularPreco("0.10", { ...base, minimoCentavos: 100 }, 60)?.vendaCentavos === 100);
    ok("sem regra não vende", calcularPreco("1", null, 60) === null);
    const regras = [
      { ...base, id: "geral", produto: "x", servidor: null },
      { ...base, id: "s2", produto: "x", servidor: 2 },
    ];
    ok("regra específica ganha", escolherRegra(regras, "x", 2)?.id === "s2");
    ok("regra geral vale pros outros", escolherRegra(regras, "x", 1)?.id === "geral");

    console.log("\n== 4. paraCentavos e datas ==");
    ok('"12,50"', paraCentavos("12,50") === 1250);
    ok('"1.000,00"', paraCentavos("1.000,00") === 100000);
    ok('"R$ 1.234,56"', paraCentavos("R$ 1.234,56") === 123456);
    ok('"10.5"', paraCentavos("10.5") === 1050);
    ok('"1.000"', paraCentavos("1.000") === 100000);
    ok('"-1" recusado', paraCentavos("-1") === null);
    ok('"abc" recusado', paraCentavos("abc") === null);
    ok("meia-noite de Brasília = 03:00Z", meiaNoiteBrasilia(2026, 12, 1).toISOString() === "2026-12-01T03:00:00.000Z");
    const mes = inicioDoMes(new Date("2026-12-01T01:00:00Z")); // 30/11 22h em Brasília
    ok("início do mês respeita o fuso", mes.toISOString() === "2026-11-01T03:00:00.000Z", mes.toISOString());

    console.log("\n== 5. Cotação e compra feliz ==");
    const cot = await cotarNumero("teste_whatsapp", 1);
    ok("cotação Brasil = custo×2", cot?.vendaCentavos === 200, cot);
    const cotUsa = await cotarNumero("teste_whatsapp", 1, "usa");
    ok("cotação por país usa o custo do país", cotUsa?.vendaCentavos === 1000, cotUsa);
    ok("país inexistente → null", (await cotarNumero("teste_whatsapp", 1, "marte")) === null);

    const u3 = await novoUsuario("compra", 5000);
    fornecedor.modoCompra = "ok";
    const c1 = await comprarNumero({ usuarioId: u3.id, produto: "teste_whatsapp", servidor: 1 });
    ok("compra ok", c1.ok, c1);
    const p1 = c1.ok ? c1.pedido : null;
    ok("pedido AGUARDANDO com telefone", p1?.status === "AGUARDANDO" && !!p1?.telefone, p1?.status);
    ok("debitou o preço do Brasil", (await saldoDe(u3.id)) === 4800);

    console.log("\n== 6. Preço por país é cobrado corretamente ==");
    const c2 = await comprarNumero({ usuarioId: u3.id, produto: "teste_whatsapp", servidor: 1, pais: "usa" });
    ok("compra EUA ok", c2.ok, c2);
    ok("debitou o preço dos EUA (R$10)", (await saldoDe(u3.id)) === 3800);
    const c3 = await comprarNumero({
      usuarioId: u3.id, produto: "teste_whatsapp", servidor: 1, pais: "usa", precoEsperadoCentavos: 200,
    });
    ok("preço maior que o visto → preco_alterado", !c3.ok && c3.codigo === "preco_alterado", c3);
    ok("sem débito no preco_alterado", (await saldoDe(u3.id)) === 3800);
    const c4 = await comprarNumero({ usuarioId: u3.id, produto: "teste_whatsapp", servidor: 1, pais: "marte" });
    ok("país inexistente → indisponivel", !c4.ok && c4.codigo === "indisponivel", c4);
    const c5 = await comprarNumero({ usuarioId: u3.id, produto: "teste_sem_estoque", servidor: 1 });
    ok("sem estoque → sem_estoque", !c5.ok && c5.codigo === "sem_estoque", c5);
    const c6 = await comprarNumero({ usuarioId: u3.id, produto: "teste_whatsapp", servidor: 7 });
    ok("servidor inválido → regra", !c6.ok && c6.codigo === "regra", c6);
    ok("nenhuma recusa debitou", (await saldoDe(u3.id)) === 3800);

    console.log("\n== 7. Recusa definitiva do fornecedor estorna na hora ==");
    const u4 = await novoUsuario("recusa", 1000);
    fornecedor.modoCompra = "recusa409";
    const c7 = await comprarNumero({ usuarioId: u4.id, produto: "teste_whatsapp", servidor: 1 });
    ok("recusa → sem_estoque", !c7.ok && c7.codigo === "sem_estoque", c7);
    ok("mensagem não cita o fornecedor", !c7.ok && !/meusms/i.test(c7.erro), c7);
    ok("saldo devolvido", (await saldoDe(u4.id)) === 1000);
    const falho = await prisma.pedido.findFirst({ where: { usuarioId: u4.id } });
    ok("pedido FALHOU com motivo", falho?.status === "FALHOU" && falho?.motivoEstorno === "fornecedor_falhou", falho);

    console.log("\n== 8. Falha ambígua: fornecedor criou mas a resposta se perdeu ==");
    const u5 = await novoUsuario("ambigua", 1000);
    fornecedor.modoCompra = "timeout_criando";
    const c8 = await comprarNumero({ usuarioId: u5.id, produto: "teste_whatsapp", servidor: 1 });
    ok("devolve o pedido em CRIANDO (não estorna às cegas)", c8.ok && c8.pedido.status === "CRIANDO", c8);
    ok("valor continua debitado", (await saldoDe(u5.id)) === 800);
    if (c8.ok) {
      await prisma.pedido.update({ where: { id: c8.pedido.id }, data: { criadoEm: new Date(Date.now() - 60_000) } });
      const rec = await reconciliarCriando(await prisma.pedido.findUniqueOrThrow({ where: { id: c8.pedido.id } }));
      ok("reconciliação vincula o número do fornecedor", rec.status === "AGUARDANDO" && rec.meusmsId !== null, rec);
      ok("sem estorno (cliente recebeu o número)", rec.estornadoEm === null);
    }

    console.log("\n== 9. Falha ambígua sem pedido no fornecedor → estorna após 5 min ==");
    const u6 = await novoUsuario("ambigua2", 1000);
    fornecedor.modoCompra = "timeout_sem_criar";
    const c9 = await comprarNumero({ usuarioId: u6.id, produto: "teste_whatsapp", servidor: 1 });
    ok("CRIANDO", c9.ok && c9.pedido.status === "CRIANDO");
    if (c9.ok) {
      await prisma.pedido.update({ where: { id: c9.pedido.id }, data: { criadoEm: new Date(Date.now() - 2 * 60_000) } });
      let rec = await reconciliarCriando(await prisma.pedido.findUniqueOrThrow({ where: { id: c9.pedido.id } }));
      ok("antes de 5 min não estorna", rec.estornadoEm === null && rec.status === "CRIANDO");
      await prisma.pedido.update({
        where: { id: c9.pedido.id },
        data: { criadoEm: new Date(Date.now() - 6 * 60_000), sincronizadoEm: null },
      });
      rec = await reconciliarCriando(await prisma.pedido.findUniqueOrThrow({ where: { id: c9.pedido.id } }));
      ok("depois de 5 min estorna", rec.estornadoEm !== null && rec.motivoEstorno === "preso_criando", rec);
      ok("saldo devolvido", (await saldoDe(u6.id)) === 1000);
    }

    console.log("\n== 10. Resposta tardia não ressuscita pedido estornado ==");
    const u7 = await novoUsuario("tardia", 1000);
    fornecedor.modoCompra = "lento";
    fornecedor.atrasoMs = 800;
    const promessa = comprarNumero({ usuarioId: u7.id, produto: "teste_whatsapp", servidor: 1 });
    let criando: Pedido | null = null;
    for (let i = 0; i < 40 && !criando; i++) {
      await espera(25);
      criando = await prisma.pedido.findFirst({ where: { usuarioId: u7.id, status: "CRIANDO" } });
    }
    ok("pedido em CRIANDO durante a compra", !!criando);
    if (criando) await estornar(criando.id, "preso_criando", "cron simulado", { status: "FALHOU" });
    const c10 = await promessa;
    const final10 = criando ? await prisma.pedido.findUniqueOrThrow({ where: { id: criando.id } }) : null;
    ok("pedido continua estornado (não virou AGUARDANDO)", final10?.status === "FALHOU" && final10?.meusmsId === null, final10?.status);
    ok("cancelou o número órfão no fornecedor", fornecedor.cancelados.length > 0);
    ok("estorno uma vez só", criando ? (await lancamentosDe(criando.id, "ESTORNO")) === 1 : false);
    ok("saldo devolvido", (await saldoDe(u7.id)) === 1000, { c10 });

    console.log("\n== 11. SMS recebido é permanente ==");
    fornecedor.modoCompra = "ok";
    const u8 = await novoUsuario("sms", 1000);
    const c11 = await comprarNumero({ usuarioId: u8.id, produto: "teste_whatsapp", servidor: 1 });
    if (c11.ok) {
      const falso = fornecedor.pedidos.get(c11.pedido.meusmsId!)!;
      falso.messages = [{ code: "123456", text: "Seu código é 123456", sender: "WA", received_at: new Date().toISOString() }];
      let p = await sincronizar(c11.pedido);
      ok("código chegou: concluído na hora", p.status === "CONCLUIDO" && p.recebeuSms && p.smsRecebidoEm !== null, p.status);
      ok("finish enviado ao fornecedor", falso.status === "FINISHED", falso.status);
      const a11 = await acaoNoPedido(p, "cancel");
      ok("cancelar depois do código é recusado", !a11.ok, a11);
      falso.messages = [];
      falso.status = "CANCELED";
      p = await sincronizar(p);
      ok("fornecedor sumiu com a mensagem: recebeuSms continua true", p.recebeuSms);
      ok("mensagem preservada", Array.isArray(p.mensagens) && (p.mensagens as unknown[]).length === 1);
      ok("NÃO estornou (cliente recebeu o código)", p.estornadoEm === null);
    }

    console.log("\n== 12. Cancelado sem SMS: estorno único sob concorrência ==");
    const u9 = await novoUsuario("estorno", 1000);
    const c12 = await comprarNumero({ usuarioId: u9.id, produto: "teste_whatsapp", servidor: 1 });
    if (c12.ok) {
      fornecedor.pedidos.get(c12.pedido.meusmsId!)!.status = "CANCELED";
      await Promise.all([sincronizar(c12.pedido), sincronizar(c12.pedido), sincronizar(c12.pedido)]);
      const p = await prisma.pedido.findUniqueOrThrow({ where: { id: c12.pedido.id } });
      ok("status real mantido (CANCELADO)", p.status === "CANCELADO", p.status);
      ok("motivo = cancelado", p.motivoEstorno === "cancelado");
      ok("um estorno só", (await lancamentosDe(p.id, "ESTORNO")) === 1);
      ok("saldo devolvido uma vez", (await saldoDe(u9.id)) === 1000);
    }

    console.log("\n== 13. 404 transitório não estorna; fornecedor fora não quebra ==");
    const u10 = await novoUsuario("404", 1000);
    const c13 = await comprarNumero({ usuarioId: u10.id, produto: "teste_whatsapp", servidor: 1 });
    if (c13.ok) {
      fornecedor.statusConsulta = 404;
      let p = await sincronizar(c13.pedido);
      ok("1º 404 não estorna", p.estornadoEm === null && p.falhasNaoEncontrado === 1);
      fornecedor.statusConsulta = 500;
      let lancou = false;
      try {
        p = await sincronizar(p);
      } catch {
        lancou = true;
      }
      ok("fornecedor fora: sincronizar não lança", !lancou);
      fornecedor.statusConsulta = 404;
      await prisma.pedido.update({ where: { id: p.id }, data: { expiraEm: new Date(Date.now() - 1000) } });
      p = await sincronizar(await prisma.pedido.findUniqueOrThrow({ where: { id: p.id } }));
      p = await sincronizar(p);
      p = await sincronizar(p);
      ok("após 3 404 com validade vencida, estorna", p.estornadoEm !== null && p.motivoEstorno === "nao_encontrado", p);
      fornecedor.statusConsulta = null;
    }

    console.log("\n== 14. Cache de sincronização protege o fornecedor ==");
    const u11 = await novoUsuario("cache", 1000);
    const c14 = await comprarNumero({ usuarioId: u11.id, produto: "teste_whatsapp", servidor: 1 });
    if (c14.ok) {
      const antes = fornecedor.chamadasConsulta;
      await sincronizar(c14.pedido, { maxIdadeMs: 60_000 });
      ok("sincronizado há pouco: não chama o fornecedor", fornecedor.chamadasConsulta === antes);

      console.log("\n== 15. Regras de ação ==");
      const a1 = await acaoNoPedido(c14.pedido, "finish");
      ok("concluir sem código é recusado", !a1.ok && a1.codigo === "estado", a1);
      const a2 = await acaoNoPedido(c14.pedido, "resend");
      ok("pedir outro SMS sem o primeiro é recusado", !a2.ok && a2.codigo === "estado", a2);
      const cedo = await acaoNoPedido(c14.pedido, "cancel");
      ok("Rota Global: cancelar antes de 2 min é recusado com o tempo", !cedo.ok && /Faltam \d+ s/.test(cedo.erro), cedo);
      const velho = await prisma.pedido.update({
        where: { id: c14.pedido.id },
        data: { criadoEm: new Date(Date.now() - 3 * 60_000) },
      });
      const a3 = await acaoNoPedido(velho, "cancel");
      ok("cancelar funciona", a3.ok, a3);
      const p = await prisma.pedido.findUniqueOrThrow({ where: { id: c14.pedido.id } });
      ok("cancelar sem SMS estorna", p.estornadoEm !== null && (await saldoDe(u11.id)) === 1000);
      const a4 = await acaoNoPedido(p, "cancel");
      ok("ação em pedido encerrado é recusada", !a4.ok);
    }

    console.log("\n== 15b. Cancelamento automático ==");
    {
      const u15 = await novoUsuario("autocancel", 1000);
      await prisma.usuario.update({ where: { id: u15.id }, data: { cancelarAutoMin: 5 } });
      const c = await comprarNumero({ usuarioId: u15.id, produto: "teste_whatsapp", servidor: 1 });
      ok("compra com preferência ligada", c.ok, c);
      if (c.ok) {
        const agendado = c.pedido.cancelarAutoEm?.getTime() ?? 0;
        ok("agendado para 5 min após a compra", Math.abs(agendado - (c.pedido.criadoEm.getTime() + 5 * 60_000)) < 1000);
        let r = await cancelarAutomaticos();
        let p = await prisma.pedido.findUniqueOrThrow({ where: { id: c.pedido.id } });
        ok("antes do horário: não cancela", p.status === "AGUARDANDO" && p.estornadoEm === null, p.status);
        await prisma.pedido.update({
          where: { id: c.pedido.id },
          data: { criadoEm: new Date(Date.now() - 6 * 60_000), cancelarAutoEm: new Date(Date.now() - 1000) },
        });
        r = await cancelarAutomaticos();
        p = await prisma.pedido.findUniqueOrThrow({ where: { id: c.pedido.id } });
        ok("vencido: cancela e estorna", p.status === "CANCELADO" && p.estornadoEm !== null && r.cancelados >= 1, { status: p.status, r });
        ok("saldo devolvido", (await saldoDe(u15.id)) === 1000);
      }
      // Rota Global: os 2 min de espera mandam mais que a preferência.
      await prisma.usuario.update({ where: { id: u15.id }, data: { cancelarAutoMin: 2 } });
      const c2 = await comprarNumero({ usuarioId: u15.id, produto: "teste_whatsapp", servidor: 1 });
      if (c2.ok) {
        const d = (c2.pedido.cancelarAutoEm?.getTime() ?? 0) - c2.pedido.criadoEm.getTime();
        ok("nunca antes da espera da rota", d >= 2 * 60_000, d);
        // SMS chegou antes do horário: não cancela, conclui.
        fornecedor.pedidos.get(c2.pedido.meusmsId!)!.messages = [
          { code: "999999", text: "código 999999", sender: "WA", received_at: new Date().toISOString() },
        ];
        await prisma.pedido.update({ where: { id: c2.pedido.id }, data: { cancelarAutoEm: new Date(Date.now() - 1000) } });
        await cancelarAutomaticos();
        const p2 = await prisma.pedido.findUniqueOrThrow({ where: { id: c2.pedido.id } });
        ok("SMS chegou antes: conclui, sem estorno", p2.status === "CONCLUIDO" && p2.estornadoEm === null, p2.status);
      }
      await prisma.usuario.update({ where: { id: u15.id }, data: { cancelarAutoMin: null } });
      const c3 = await comprarNumero({ usuarioId: u15.id, produto: "teste_whatsapp", servidor: 1 });
      ok("preferência desligada: nada agendado", c3.ok && c3.pedido.cancelarAutoEm === null);
    }

    console.log("\n== 16. Limites antifraude e conta bloqueada ==");
    await gravarConfig("limite_numeros_ativos", "2");
    configsAlteradas.push("limite_numeros_ativos");
    const u12 = await novoUsuario("limite", 5000);
    await comprarNumero({ usuarioId: u12.id, produto: "teste_whatsapp", servidor: 1 });
    await comprarNumero({ usuarioId: u12.id, produto: "teste_whatsapp", servidor: 1 });
    const c16 = await comprarNumero({ usuarioId: u12.id, produto: "teste_whatsapp", servidor: 1 });
    ok("3º número simultâneo é recusado", !c16.ok && c16.codigo === "limite", c16);
    ok("sem débito no recusado", (await saldoDe(u12.id)) === 4600);
    await prisma.usuario.update({ where: { id: u12.id }, data: { bloqueadoEm: new Date() } });
    const c17 = await comprarNumero({ usuarioId: u12.id, produto: "teste_whatsapp", servidor: 1 });
    ok("conta bloqueada não compra", !c17.ok && c17.codigo === "bloqueado", c17);

    console.log("\n== 17. Webhook Stripe: duplicado e concorrente credita uma vez ==");
    const u13 = await novoUsuario("stripe");
    const sessaoId = `cs_test_${Date.now()}`;
    const intentId = `pi_test_${Date.now()}`;
    await prisma.pagamento.create({
      data: { usuarioId: u13.id, stripeSessionId: sessaoId, centavos: 5000, status: "PENDENTE" },
    });
    const sessaoPaga = {
      id: sessaoId, payment_status: "paid", currency: "brl", amount_total: 5000, payment_intent: intentId,
    };
    await Promise.all([
      processarEvento(eventoStripe(`evt_a_${Date.now()}`, "checkout.session.completed", sessaoPaga)),
      processarEvento(eventoStripe(`evt_b_${Date.now()}`, "checkout.session.completed", sessaoPaga)),
      processarEvento(eventoStripe(`evt_c_${Date.now()}`, "checkout.session.async_payment_succeeded", sessaoPaga)),
    ]);
    const mesmoId = `evt_d_${Date.now()}`;
    await Promise.all([
      processarEvento(eventoStripe(mesmoId, "checkout.session.completed", sessaoPaga)),
      processarEvento(eventoStripe(mesmoId, "checkout.session.completed", sessaoPaga)),
    ]);
    ok("creditado exatamente uma vez", (await saldoDe(u13.id)) === 5000, await saldoDe(u13.id));
    ok("ledger confere", (await conferirSaldo(u13.id)).confere);

    console.log("\n== 18. Pix assíncrono ==");
    const u14 = await novoUsuario("pix");
    const sessaoPix = `cs_pix_${Date.now()}`;
    await prisma.pagamento.create({
      data: { usuarioId: u14.id, stripeSessionId: sessaoPix, centavos: 3000, status: "PENDENTE" },
    });
    await processarEvento(eventoStripe(`evt_pix1_${Date.now()}`, "checkout.session.completed", {
      id: sessaoPix, payment_status: "unpaid", currency: "brl", amount_total: 3000, payment_intent: `pi_pix_${Date.now()}`,
    }));
    ok("sessão completa sem pagamento não credita", (await saldoDe(u14.id)) === 0);
    await processarEvento(eventoStripe(`evt_pix2_${Date.now()}`, "checkout.session.async_payment_succeeded", {
      id: sessaoPix, payment_status: "paid", currency: "brl", amount_total: 3000, payment_intent: `pi_pix_${Date.now()}`,
    }));
    ok("async_payment_succeeded credita", (await saldoDe(u14.id)) === 3000);

    console.log("\n== 19. Reembolso parcial e total ==");
    await processarEvento(eventoStripe(`evt_ref1_${Date.now()}`, "charge.refunded", {
      payment_intent: intentId, amount_refunded: 2000, amount: 5000,
    }));
    let pag = await prisma.pagamento.findUniqueOrThrow({ where: { stripeSessionId: sessaoId } });
    ok("parcial: reembolsado 2000, status PAGO", pag.reembolsadoCentavos === 2000 && pag.status === "PAGO", pag);
    ok("parcial: debitou 2000 da carteira", (await saldoDe(u13.id)) === 3000);
    await processarEvento(eventoStripe(`evt_ref1b_${Date.now()}`, "charge.refunded", {
      payment_intent: intentId, amount_refunded: 2000, amount: 5000,
    }));
    ok("reenvio do mesmo acumulado não debita de novo", (await saldoDe(u13.id)) === 3000);
    await processarEvento(eventoStripe(`evt_ref2_${Date.now()}`, "charge.refunded", {
      payment_intent: intentId, amount_refunded: 5000, amount: 5000,
    }));
    pag = await prisma.pagamento.findUniqueOrThrow({ where: { stripeSessionId: sessaoId } });
    ok("total: REEMBOLSADO", pag.status === "REEMBOLSADO" && pag.reembolsadoCentavos === 5000);
    ok("total: carteira zerada", (await saldoDe(u13.id)) === 0);
    ok("ledger confere após reembolsos", (await conferirSaldo(u13.id)).confere);

    console.log("\n== 20. Chargeback ==");
    const u15 = await novoUsuario("disputa");
    const sessaoD = `cs_disp_${Date.now()}`;
    const intentD = `pi_disp_${Date.now()}`;
    await prisma.pagamento.create({
      data: { usuarioId: u15.id, stripeSessionId: sessaoD, centavos: 4000, status: "PENDENTE" },
    });
    await processarEvento(eventoStripe(`evt_d1_${Date.now()}`, "checkout.session.completed", {
      id: sessaoD, payment_status: "paid", currency: "brl", amount_total: 4000, payment_intent: intentD,
    }));
    const disputa = { id: `dp_${Date.now()}`, payment_intent: intentD, amount: 4000, status: "needs_response", reason: "fraudulent" };
    await Promise.all([
      processarEvento(eventoStripe(`evt_d2_${Date.now()}`, "charge.dispute.created", disputa)),
      processarEvento(eventoStripe(`evt_d3_${Date.now()}`, "charge.dispute.created", disputa)),
    ]);
    const u15d = await prisma.usuario.findUniqueOrThrow({ where: { id: u15.id } });
    ok("conta suspensa", u15d.bloqueadoEm !== null);
    ok("sessões invalidadas (sessaoVersao subiu)", u15d.sessaoVersao === 1, u15d.sessaoVersao);
    ok("saldo retido uma vez", u15d.saldoCentavos === 0);
    ok("ledger confere", (await conferirSaldo(u15.id)).confere);

    console.log("\n== 21. Estorno manual ==");
    const u16 = await novoUsuario("manual", 1000);
    const admin = await novoUsuario("admin");
    const c21 = await comprarNumero({ usuarioId: u16.id, produto: "teste_whatsapp", servidor: 1 });
    if (c21.ok) {
      const m1 = await estornarManual(c21.pedido.id, admin.id, "Cliente reclamou com print");
      const m2 = await estornarManual(c21.pedido.id, admin.id, "de novo");
      ok("primeiro estorno manual ok", m1.ok);
      ok("segundo é recusado", !m2.ok);
      ok("saldo devolvido", (await saldoDe(u16.id)) === 1000);
      ok(
        "auditoria registrada",
        (await prisma.auditoriaAdmin.count({ where: { alvoId: c21.pedido.id, acao: "pedido.estorno_manual" } })) === 1,
      );
    }

    console.log("\n== 22. Limites de recarga ==");
    const u17 = await novoUsuario("recarga");
    ok("abaixo do mínimo recusa", (await conferirLimitesRecarga(u17.id, 100)) !== null);
    ok("valor normal passa", (await conferirLimitesRecarga(u17.id, 5000)) === null);
    ok("conta nova acima do teto diário recusa", (await conferirLimitesRecarga(u17.id, 40000)) !== null);

    console.log("\n== 23. Limite de taxa (Postgres) ==");
    const chave = `teste:${Date.now()}`;
    const l1 = await consumirLimite(chave, 2, 60_000);
    const l2 = await consumirLimite(chave, 2, 60_000);
    const l3 = await consumirLimite(chave, 2, 60_000);
    ok("dentro do limite", !l1.excedeu && !l2.excedeu && l2.restante === 0);
    ok("acima do limite", l3.excedeu && l3.retryAfter > 0);
    const paralelo = await Promise.all(Array.from({ length: 10 }, () => consumirLimite(`${chave}:p`, 5, 60_000)));
    ok("concorrente: exatamente 5 passam", paralelo.filter((r) => !r.excedeu).length === 5);

    console.log("\n== 24. Ledger de todos os usuários do teste ==");
    const divergentes: string[] = [];
    for (const id of usuariosDoTeste) {
      if (!(await conferirSaldo(id)).confere) divergentes.push(id);
    }
    ok("nenhuma divergência", divergentes.length === 0, divergentes);
  } finally {
    for (const chave of configsAlteradas) await prisma.config.deleteMany({ where: { chave } });
    // Desativa (não apaga) as regras de teste: pedidos de teste as referenciam por produto.
    await prisma.precoServico.updateMany({ where: { id: { in: regrasCriadas } }, data: { ativo: false } });
  }

  console.log(`\n${passou} ok, ${falhou} falha(s)\n`);
  await prisma.$disconnect();
  process.exit(falhou > 0 ? 1 : 0);
}

main().catch(async (erro) => {
  console.error(erro);
  await prisma.$disconnect();
  process.exit(1);
});
