process.env.MEUSMS_API_KEY ||= "chave-falsa-de-teste";
process.env.MEUSMS_API_BASE = "https://fornecedor.teste/api/v1";
delete process.env.ALERTA_WEBHOOK_URL;
delete process.env.ALERTA_TELEGRAM_BOT_TOKEN;

type PF = {
  id: number; product: string; phone: string; country: string | null; operator: string | null;
  price: string; status: string; messages: unknown[]; server: number; created_at: string; expires: string | null;
};
const pedidosF = new Map<number, PF>();
let prox = 800_000 + Math.floor(Math.random() * 50_000);
const CAT: Record<string, { price: string; count: number; paises: { country: string; price: string; count: number }[] }> = {
  teste_whatsapp: {
    price: "1.00",
    count: 10,
    paises: [
      { country: "usa", price: "5.00", count: 3 },
      { country: "brazil", price: "1.00", count: 10 },
    ],
  },
};
const j = (c: unknown, s = 200) =>
  new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
const fo = globalThis.fetch;
globalThis.fetch = (async (e: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof e === "string" ? e : e instanceof URL ? e.href : e.url);
  if (url.hostname !== "fornecedor.teste") return fo(e, init);
  const c = url.pathname.replace("/api/v1", "");
  const m = init?.method ?? "GET";
  if (c === "/services")
    return j(Object.entries(CAT).map(([product, x]) => ({ product, price: x.price, count: x.count, rate: null, countries: x.paises.map((p) => p.country) })));
  const pa = c.match(/^\/services\/([^/]+)\/countries$/);
  if (pa) return j(CAT[pa[1]]?.paises ?? []);
  if (c === "/orders" && m === "POST") {
    const b = JSON.parse(String(init?.body));
    const id = prox++;
    const p: PF = {
      id, product: b.product, phone: `55119${id}`, country: b.country ?? null, operator: null, price: "1.00",
      status: "PENDING", messages: [], server: b.server, created_at: new Date().toISOString(),
      expires: new Date(Date.now() + 1200000).toISOString(),
    };
    pedidosF.set(id, p);
    return j(p, 201);
  }
  const q = c.match(/^\/orders\/(\d+)$/);
  if (q) {
    const p = pedidosF.get(+q[1]);
    return p ? j(p) : j({ detail: "nf" }, 404);
  }
  const a = c.match(/^\/orders\/(\d+)\/(\w+)$/);
  if (a) {
    const p = pedidosF.get(+a[1])!;
    p.status = a[2] === "cancel" ? "CANCELED" : a[2] === "finish" ? "FINISHED" : a[2] === "ban" ? "BANNED" : p.status;
    return j(p);
  }
  return j({ detail: "?" }, 404);
}) as typeof fetch;

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
let ok = 0;
let falha = 0;
function t(nome: string, cond: unknown, det?: unknown) {
  if (cond) {
    ok++;
    console.log("  OK   ", nome);
  } else {
    falha++;
    console.log("  FALHA", nome, det !== undefined ? JSON.stringify(det).slice(0, 700) : "");
  }
}

async function main() {
  const { criarChaveApiLimitada, MAX_CHAVES_ATIVAS } = await import("@/lib/chave-api");
  const { creditar } = await import("@/lib/carteira");
  const saldoR = await import("@/app/api/v1/saldo/route");
  const catR = await import("@/app/api/v1/catalogo/route");
  const numR = await import("@/app/api/v1/numeros/route");
  const idR = await import("@/app/api/v1/numeros/[id]/route");
  const acR = await import("@/app/api/v1/numeros/[id]/acoes/route");
  const extR = await import("@/app/api/v1/extrato/route");
  const oaR = await import("@/app/api/v1/openapi.json/route");
  const caR = await import("@/app/api/v1/[...rota]/route");

  const usuarios: string[] = [];
  const regra = await prisma.precoServico.upsert({
    where: { tipo_produto_servidor: { tipo: "NUMERO_VIRTUAL", produto: "teste_whatsapp", servidor: 1 } },
    create: { tipo: "NUMERO_VIRTUAL", produto: "teste_whatsapp", servidor: 1, markupPct: 100, ativo: true },
    update: { markupPct: 100, ativo: true, precoFixoCentavos: null, minimoCentavos: null },
  });
  const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  try {
    const novo = async (saldo: number) => {
      const u = await prisma.usuario.create({
        data: { email: `api-${Date.now()}-${Math.random().toString(36).slice(2)}@ex.local`, nome: "T", senhaHash: "x" },
      });
      usuarios.push(u.id);
      if (saldo) await creditar({ usuarioId: u.id, tipo: "BONUS", centavos: saldo, descricao: "teste" });
      const k = await criarChaveApiLimitada(u.id, "t");
      if (!k.ok) throw new Error(k.erro);
      return { u, chave: k.chave };
    };
    const A = await novo(1000);
    const B = await novo(100);
    const req = (chave: string | null, metodo: string, caminho: string, corpo?: unknown, h: Record<string, string> = {}) =>
      new Request(`http://local/api/v1${caminho}`, {
        method: metodo,
        headers: {
          ...(chave ? { "X-Api-Key": chave } : {}),
          "x-forwarded-for": ip,
          ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
          ...h,
        },
        body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo),
      });
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rd = async (r: Response): Promise<{ s: number; h: Headers; b: any }> => ({ s: r.status, h: r.headers, b: await r.json() });

    let r = await rd(await saldoR.GET(req(null, "GET", "/saldo")));
    t("sem chave -> 401 envelope", r.s === 401 && r.b.erro.codigo === "nao_autenticado" && r.b.erro.request_id === r.h.get("x-request-id"), r);
    r = await rd(await saldoR.GET(req("hyd_live_xxxxx", "GET", "/saldo")));
    t("chave invalida -> 401", r.s === 401, r);
    r = await rd(await saldoR.GET(req(A.chave, "GET", "/saldo")));
    t("saldo 200", r.s === 200 && r.b.data.saldo_centavos === 1000 && r.b.data.moeda === "BRL" && r.h.get("x-ratelimit-limit") === "120", r);
    r = await rd(await saldoR.GET(new Request("http://local/api/v1/saldo", { headers: { Authorization: `Bearer ${A.chave}`, "x-forwarded-for": ip } })));
    t("Bearer aceito", r.s === 200, r);

    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo")));
    const item = r.b.data?.itens?.find((i: { produto: string }) => i.produto === "teste_whatsapp");
    t("catalogo lista com preco", r.s === 200 && item?.preco_centavos === 200 && item.moeda === "BRL" && r.b.data.servidor_nome, r);
    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo?servidor=9")));
    t("catalogo servidor invalido -> 422 campo", r.s === 422 && r.b.erro.campo === "servidor", r);
    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo?pais=usa")));
    t("pais sem produto -> 422 produto", r.s === 422 && r.b.erro.campo === "produto", r);
    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo?pais=usa&produto=teste_whatsapp")));
    t("cotacao usa = 1000", r.s === 200 && r.b.data.itens[0]?.preco_centavos === 1000, r);
    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo?pais=marte&produto=teste_whatsapp")));
    t("pais invalido -> 422", r.s === 422 && r.b.erro.campo === "pais", r);
    r = await rd(await catR.GET(req(A.chave, "GET", "/catalogo?foo=1")));
    t("param desconhecido -> 422", r.s === 422 && r.b.erro.campo === "foo", r);

    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", "{oops")));
    t("JSON malformado -> 400", r.s === 400 && r.b.erro.codigo === "corpo_invalido", r);
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", { produto: "teste_whatsapp", servidor: "abc" })));
    t("servidor invalido -> 422", r.s === 422 && r.b.erro.campo === "servidor", r);
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1, servidro: 1 })));
    t("campo desconhecido -> 422", r.s === 422 && r.b.erro.campo === "servidro", r);
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 }, { "Idempotency-Key": "tem espaco" })));
    t("idempotency invalida -> 400", r.s === 400 && r.b.erro.codigo === "chave_idempotencia_invalida", r);
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1, preco_maximo_centavos: 100 }, { "Idempotency-Key": "k-preco" })));
    t("preco acima do maximo -> 409 preco_alterado", r.s === 409 && r.b.erro.codigo === "preco_alterado", r);
    t("chave liberada apos 409", (await prisma.idempotenciaApi.count({ where: { usuarioId: A.u.id, chave: "k-preco" } })) === 0);

    const corpo = { produto: "teste_whatsapp", servidor: 1, preco_maximo_centavos: 500 };
    const [c1, c2] = await Promise.all([
      numR.POST(req(A.chave, "POST", "/numeros", corpo, { "Idempotency-Key": "k-1" })).then(rd),
      numR.POST(req(A.chave, "POST", "/numeros", corpo, { "Idempotency-Key": "k-1" })).then(rd),
    ]);
    const st = [c1.s, c2.s].sort();
    t(
      "concorrentes mesma chave: 201 + 409 em andamento (ou replay)",
      (st[0] === 201 && st[1] === 409) || (c1.s === 201 && c2.s === 201 && c1.b.data.id === c2.b.data.id),
      [c1, c2].map((x) => [x.s, x.b.erro?.codigo]),
    );
    const criado = c1.s === 201 ? c1 : c2;
    t(
      "201 com Location e campos",
      criado.b.data.id && criado.h.get("location") === `/api/v1/numeros/${criado.b.data.id}` && criado.b.data.origem === "api" && criado.b.data.valor_centavos === 200 && criado.b.data.moeda === "BRL",
      criado.b,
    );
    console.log(JSON.stringify(criado.b, null, 1).slice(0, 1500));
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", corpo, { "Idempotency-Key": "k-1" })));
    t("replay idempotente", r.s === 201 && r.b.data.id === criado.b.data.id && r.h.get("idempotent-replayed") === "true", r);
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", { ...corpo, servidor: 2 }, { "Idempotency-Key": "k-1" })));
    t("mesma chave corpo diferente -> 422", r.s === 422 && r.b.erro.codigo === "idempotencia_conflito", r);
    t("so 1 compra", (await prisma.pedido.count({ where: { usuarioId: A.u.id } })) === 1);

    r = await rd(await numR.POST(req(B.chave, "POST", "/numeros", corpo)));
    t("saldo insuficiente -> 402", r.s === 402 && r.b.erro.codigo === "saldo_insuficiente", r);

    const id = criado.b.data.id as string;
    r = await rd(await idR.GET(req(A.chave, "GET", `/numeros/${id}`), ctx(id)));
    t("GET numero 200", r.s === 200 && r.b.data.id === id && r.b.data.status === "AGUARDANDO" && r.b.data.ativo === true, r);
    r = await rd(await idR.GET(req(B.chave, "GET", `/numeros/${id}`), ctx(id)));
    t("numero de outra conta -> 404", r.s === 404 && r.b.erro.codigo === "nao_encontrado", r);
    r = await rd(await idR.GET(req(A.chave, "GET", `/numeros/x`), ctx("../x")));
    t("id lixo -> 404", r.s === 404, r);

    r = await rd(await acR.POST(req(A.chave, "POST", `/numeros/${id}/acoes`, { acao: "finish" }), ctx(id)));
    t("finish sem SMS -> 409", r.s === 409 && r.b.erro.codigo === "acao_nao_permitida", r);
    r = await rd(await acR.POST(req(A.chave, "POST", `/numeros/${id}/acoes`, { acao: "reuse" }), ctx(id)));
    t("acao invalida -> 422", r.s === 422 && r.b.erro.campo === "acao", r);
    await prisma.pedido.update({ where: { id }, data: { criadoEm: new Date(Date.now() - 5 * 60000) } });
    r = await rd(await acR.POST(req(A.chave, "POST", `/numeros/${id}/acoes`, { acao: "cancel" }), ctx(id)));
    t("cancel -> 200 estornado", r.s === 200 && r.b.data.status === "CANCELADO" && r.b.data.estornado === true && r.b.data.encerrado === true, r);
    console.log("     motivo_estorno:", r.b.data?.motivo_estorno);

    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", corpo, { "Idempotency-Key": "k-2" })));
    t("segunda compra 201", r.s === 201, r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?limite=1")));
    t("lista p1", r.s === 200 && r.b.data.length === 1 && r.b.paginacao.tem_mais === true && r.b.paginacao.proximo_cursor, r);
    const p1 = r.b.data[0]?.id;
    r = await rd(await numR.GET(req(A.chave, "GET", `/numeros?limite=1&cursor=${r.b.paginacao?.proximo_cursor}`)));
    t("lista p2", r.s === 200 && r.b.data.length === 1 && r.b.data[0].id !== p1 && r.b.paginacao.tem_mais === false, r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?status=cancelado")));
    t("filtro status (case-insens.)", r.s === 200 && r.b.data.length === 1 && r.b.data[0].status === "CANCELADO", r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?status=XPTO")));
    t("status invalido -> 422", r.s === 422 && r.b.erro.campo?.startsWith("status"), r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?cursor=lixo")));
    t("cursor invalido -> 422", r.s === 422 && r.b.erro.campo === "cursor", r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?desde=2099-01-01")));
    t("desde futuro -> vazio", r.s === 200 && r.b.data.length === 0, r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros?ate=ontem")));
    t("data invalida -> 422", r.s === 422 && r.b.erro.campo === "ate", r);

    r = await rd(await extR.GET(req(A.chave, "GET", "/extrato?tipo=compra,estorno")));
    t("extrato", r.s === 200 && r.b.data.length === 3 && r.b.data.every((l: { tipo: string }) => ["compra", "estorno"].includes(l.tipo)), r);

    await prisma.usuario.update({ where: { id: A.u.id }, data: { bloqueadoEm: new Date(), motivoBloqueio: "interno" } });
    r = await rd(await numR.POST(req(A.chave, "POST", "/numeros", corpo)));
    t("bloqueado -> 403 compra (sem motivo interno)", r.s === 403 && r.b.erro.codigo === "conta_suspensa" && !r.b.erro.mensagem.includes("interno"), r);
    r = await rd(await numR.GET(req(A.chave, "GET", "/numeros")));
    t("bloqueado -> leitura ok", r.s === 200, r);

    r = await rd(await oaR.GET(new Request("http://local/api/v1/openapi.json")));
    t("openapi 3.1", r.s === 200 && r.b.openapi === "3.1.0" && Object.keys(r.b.paths).length === 6, Object.keys(r.b.paths ?? {}));
    r = await rd(await caR.GET(new Request("http://local/api/v1/nada")));
    t("rota inexistente -> 404 envelope", r.s === 404 && r.b.erro.request_id, r);

    for (let i = 0; i < MAX_CHAVES_ATIVAS - 1; i++) await criarChaveApiLimitada(B.u.id, `k${i}`);
    const extra = await criarChaveApiLimitada(B.u.id, "excedente");
    t("11a chave recusada", !extra.ok && (await prisma.chaveApi.count({ where: { usuarioId: B.u.id, revogadaEm: null } })) === MAX_CHAVES_ATIVAS);

    const ipRuim = `10.8.${Math.floor(Math.random() * 250)}.1`;
    let ultimo = 0;
    for (let i = 0; i < 22; i++)
      ultimo = (await saldoR.GET(new Request("http://local/api/v1/saldo", { headers: { "X-Api-Key": "hyd_live_ruim", "x-forwarded-for": ipRuim } }))).status;
    const comBoa = await saldoR.GET(new Request("http://local/api/v1/saldo", { headers: { "X-Api-Key": A.chave, "x-forwarded-for": ipRuim } }));
    t("IP com falhas bloqueado antes da auth", ultimo === 429 && comBoa.status === 429 && comBoa.headers.get("retry-after") !== null, [ultimo, comBoa.status]);
    await prisma.limiteTaxa.deleteMany({ where: { chave: { contains: ipRuim } } });
  } finally {
    for (const u of usuarios) {
      await prisma.lancamento.deleteMany({ where: { usuarioId: u } });
      await prisma.pedido.deleteMany({ where: { usuarioId: u } });
      await prisma.idempotenciaApi.deleteMany({ where: { usuarioId: u } });
      await prisma.limiteTaxa.deleteMany({ where: { chave: { contains: u } } });
      await prisma.usuario.delete({ where: { id: u } }).catch((e: Error) => console.log("cleanup", e.message));
    }
    await prisma.limiteTaxa.deleteMany({ where: { chave: { contains: ip } } });
    await prisma.precoServico.update({ where: { id: regra.id }, data: { ativo: false } });
  }
  console.log(`\n${ok} ok, ${falha} falha(s)`);
  await prisma.$disconnect();
  process.exit(falha ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
