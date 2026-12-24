/**
 * Testes da API avançada: sandbox (chaves hyd_test_), permissões por chave,
 * IPs permitidos, limite diário e webhooks assinados.
 *
 *   npm run test:api-avancada   (precisa do Postgres do .env e de DNS para example.com)
 */
process.env.MEUSMS_API_KEY ||= "chave-falsa-de-teste";
process.env.MEUSMS_API_BASE = "https://fornecedor.teste/api/v1";
process.env.JWT_SECRET ||= "segredo-de-teste-com-mais-de-32-caracteres!!";
delete process.env.ALERTA_WEBHOOK_URL;
delete process.env.ALERTA_TELEGRAM_BOT_TOKEN;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_HOST;
delete process.env.IP_HEADER;

import { createHmac } from "node:crypto";

type PF = { id: number; product: string; phone: string; price: string; status: string; messages: unknown[]; server: number; created_at: string; expires: string };
const pedidosF = new Map<number, PF>();
let prox = 900_000 + Math.floor(Math.random() * 50_000);
const j = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });

/** Webhooks recebidos pelo "servidor do cliente" (example.com, interceptado). */
const recebidos: { corpo: string; cab: Record<string, string> }[] = [];
let respostaWebhook = 200;

const fo = globalThis.fetch;
globalThis.fetch = (async (e: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof e === "string" ? e : e instanceof URL ? e.href : e.url);
  if (url.hostname === "example.com") {
    recebidos.push({ corpo: String(init?.body), cab: Object.fromEntries(new Headers(init?.headers).entries()) });
    return new Response("ok", { status: respostaWebhook });
  }
  if (url.hostname !== "fornecedor.teste") return fo(e, init);
  const c = url.pathname.replace("/api/v1", "");
  const m = init?.method ?? "GET";
  if (c === "/services") return j([{ product: "teste_whatsapp", price: "1.00", count: 10, rate: null, countries: [] }]);
  if (/^\/services\/[^/]+\/countries$/.test(c)) return j({ detail: "sem país" }, 404);
  if (c === "/orders" && m === "POST") {
    const b = JSON.parse(String(init?.body));
    const id = prox++;
    const p: PF = { id, product: b.product, phone: `55119${id}`, price: "1.00", status: "PENDING", messages: [], server: b.server, created_at: new Date().toISOString(), expires: new Date(Date.now() + 1_200_000).toISOString() };
    pedidosF.set(id, p);
    return j(p, 201);
  }
  const q = c.match(/^\/orders\/(\d+)$/);
  if (q) return pedidosF.get(+q[1]) ? j(pedidosF.get(+q[1])) : j({ detail: "nf" }, 404);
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
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { criarChaveApiLimitada, ipPermitido, normalizarIpPermitido } = await import("@/lib/chave-api");
  const { creditar } = await import("@/lib/carteira");
  const { cifrarSegredo, decifrarSegredo, validarUrlWebhook, processarEntregasPendentes } = await import("@/lib/webhooks");
  const { avancarPedidosTeste } = await import("@/lib/sandbox");
  const saldoR = await import("@/app/api/v1/saldo/route");
  const numR = await import("@/app/api/v1/numeros/route");
  const idR = await import("@/app/api/v1/numeros/[id]/route");
  const acR = await import("@/app/api/v1/numeros/[id]/acoes/route");
  const extR = await import("@/app/api/v1/extrato/route");

  const usuarios: string[] = [];
  await prisma.precoServico.upsert({
    where: { tipo_produto_servidor: { tipo: "NUMERO_VIRTUAL", produto: "teste_whatsapp", servidor: 1 } },
    create: { tipo: "NUMERO_VIRTUAL", produto: "teste_whatsapp", servidor: 1, markupPct: 100, ativo: true },
    update: { markupPct: 100, ativo: true, precoFixoCentavos: null, minimoCentavos: null },
  });
  const ipBase = `10.8.${Math.floor(Math.random() * 250)}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rd = async (r: Response): Promise<{ s: number; h: Headers; b: any }> => ({ s: r.status, h: r.headers, b: await r.json() });
  const req = (chave: string, metodo: string, caminho: string, corpo?: unknown, ip = `${ipBase}.1`) =>
    new Request(`http://local/api/v1${caminho}`, {
      method: metodo,
      headers: { "X-Api-Key": chave, "x-forwarded-for": ip, ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

  try {
    const u = await prisma.usuario.create({
      data: { email: `api-av-${Date.now()}@ex.local`, nome: "Teste Avançado", senhaHash: "x" },
    });
    usuarios.push(u.id);
    await creditar({ usuarioId: u.id, tipo: "BONUS", centavos: 1000, descricao: "teste" });
    const chave = async (opcoes: Parameters<typeof criarChaveApiLimitada>[2]) => {
      const k = await criarChaveApiLimitada(u.id, "k", opcoes);
      if (!k.ok) throw new Error(k.erro);
      return k.chave;
    };

    console.log("== 1. Sandbox ==");
    const teste = await chave({ modo: "TESTE" });
    const live = await chave({});
    t("chave de teste começa com hyd_test_", teste.startsWith("hyd_test_"));
    let r = await rd(await saldoR.GET(req(teste, "GET", "/saldo")));
    t("saldo de teste fixo + Hydra-Mode", r.s === 200 && r.b.data.saldo_centavos === 100000 && r.h.get("hydra-mode") === "teste", r);
    r = await rd(await extR.GET(req(teste, "GET", "/extrato")));
    t("extrato de teste vazio", r.s === 200 && Array.isArray(r.b.data) && r.b.data.length === 0, r);
    const pedidosAntes = await prisma.pedido.count({ where: { usuarioId: u.id } });
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 })));
    const idTeste = r.b.data?.id;
    t("compra de teste 201 com preço real do catálogo", r.s === 201 && r.b.data.modo === "teste" && r.b.data.valor_centavos === 200 && r.b.data.status === "AGUARDANDO", r);
    const u2 = await prisma.usuario.findUnique({ where: { id: u.id } });
    t("compra de teste não mexe no saldo nem cria Pedido real", u2?.saldoCentavos === 1000 && (await prisma.pedido.count({ where: { usuarioId: u.id } })) === pedidosAntes);
    r = await rd(await idR.GET(req(live, "GET", `/numeros/${idTeste}`), ctx(idTeste)));
    t("chave de produção não enxerga pedido de teste", r.s === 404, r);
    await prisma.pedidoTeste.update({ where: { id: idTeste }, data: { criadoEm: new Date(Date.now() - 15_000) } });
    r = await rd(await idR.GET(req(teste, "GET", `/numeros/${idTeste}`), ctx(idTeste)));
    t("SMS simulado chega com 123456 e conclui na hora", r.s === 200 && r.b.data.status === "CONCLUIDO" && r.b.data.mensagens[0]?.codigo === "123456", r);
    r = await rd(await acR.POST(req(teste, "POST", `/numeros/${idTeste}/acoes`, { acao: "resend" }), ctx(idTeste)));
    t("resend descontinuado → 409", r.s === 409 && r.b.erro.codigo === "acao_nao_permitida", r);
    r = await rd(await acR.POST(req(teste, "POST", `/numeros/${idTeste}/acoes`, { acao: "cancel" }), ctx(idTeste)));
    t("cancelar depois do SMS → 409 acao_nao_permitida", r.s === 409 && r.b.erro.codigo === "acao_nao_permitida", r);
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_sem_estoque", servidor: 1 })));
    t("teste_sem_estoque → 409", r.s === 409 && r.b.erro.codigo === "sem_estoque", r);
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_saldo_insuficiente", servidor: 1 })));
    t("teste_saldo_insuficiente → 402", r.s === 402, r);
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_sem_sms", servidor: 1 })));
    const semSms = r.b.data?.id;
    r = await rd(await acR.POST(req(teste, "POST", `/numeros/${semSms}/acoes`, { acao: "cancel" }), ctx(semSms)));
    t("Rota Global: cancelar antes de 2 min → 409 com o tempo", r.s === 409 && /Faltam \d+ s/.test(r.b.erro.mensagem), r);
    await prisma.pedidoTeste.update({ where: { id: semSms }, data: { criadoEm: new Date(Date.now() - 3 * 60_000) } });
    r = await rd(await acR.POST(req(teste, "POST", `/numeros/${semSms}/acoes`, { acao: "cancel" }), ctx(semSms)));
    t("cancelar sem SMS → estornado", r.s === 200 && r.b.data.status === "CANCELADO" && r.b.data.estornado === true, r);
    r = await rd(await numR.GET(req(teste, "GET", "/numeros")));
    t("lista de teste só traz pedidos de teste", r.s === 200 && r.b.data.length === 2 && r.b.data.every((n: { modo: string }) => n.modo === "teste"), r.b.data?.length);

    await prisma.usuario.update({ where: { id: u.id }, data: { cancelarAutoMin: 3 } });
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_sem_sms", servidor: 1 })));
    const idAuto = r.b.data?.id;
    t(
      "cancelamento automático agendado no sandbox",
      r.s === 201 && typeof r.b.data.cancelamento_automatico_em === "string" && typeof r.b.data.cancelavel_em === "string",
      r,
    );
    await prisma.pedidoTeste.update({ where: { id: idAuto }, data: { cancelarAutoEm: new Date(Date.now() - 1000) } });
    r = await rd(await idR.GET(req(teste, "GET", `/numeros/${idAuto}`), ctx(idAuto)));
    t("vencido: sandbox cancela sozinho e estorna", r.s === 200 && r.b.data.status === "CANCELADO" && r.b.data.estornado === true, r);
    await prisma.usuario.update({ where: { id: u.id }, data: { cancelarAutoMin: null } });

    console.log("== 2. Permissões, IP e limite diário ==");
    const leitura = await chave({ escopos: ["leitura"] });
    r = await rd(await saldoR.GET(req(leitura, "GET", "/saldo")));
    t("chave só leitura lê saldo", r.s === 200, r);
    r = await rd(await numR.POST(req(leitura, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 })));
    t("chave só leitura não compra → 403 permissao_negada", r.s === 403 && r.b.erro.codigo === "permissao_negada", r);
    const comIp = await chave({ ipsPermitidos: ["203.0.113.0/24"] });
    r = await rd(await saldoR.GET(req(comIp, "GET", "/saldo", undefined, `${ipBase}.9`)));
    t("IP fora da lista → 403 ip_nao_permitido", r.s === 403 && r.b.erro.codigo === "ip_nao_permitido", r);
    r = await rd(await saldoR.GET(req(comIp, "GET", "/saldo", undefined, "203.0.113.77")));
    t("IP dentro da faixa → 200", r.s === 200, r);
    t("CIDR e normalização", ipPermitido("10.0.5.9", ["10.0.0.0/16"]) && !ipPermitido("10.1.0.1", ["10.0.0.0/16"]) && normalizarIpPermitido("1.2.3.4/40") === null && normalizarIpPermitido(" 2001:DB8::1 ") === "2001:db8::1");
    const limitada = await chave({ limiteDiarioCentavos: 300 });
    r = await rd(await numR.POST(req(limitada, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 })));
    t("1ª compra dentro do limite diário", r.s === 201, r);
    r = await rd(await numR.POST(req(limitada, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 })));
    t("2ª compra estoura o limite → 429 limite_diario_atingido", r.s === 429 && r.b.erro.codigo === "limite_diario_atingido", r);
    const gravado = await prisma.pedido.findFirst({ where: { usuarioId: u.id }, orderBy: { criadoEm: "desc" } });
    t("pedido real guarda a chave que comprou", Boolean(gravado?.chaveApiId), gravado?.chaveApiId);

    console.log("== 3. Webhooks ==");
    for (const ruim of ["http://example.com/x", "https://localhost/x", "https://10.0.0.1/x", "https://user:pw@example.com/x"]) {
      t(`URL recusada: ${ruim}`, !(await validarUrlWebhook(ruim)).ok);
    }
    t("URL pública aceita", (await validarUrlWebhook("https://example.com/hook")).ok);
    const segredo = "whsec_teste_123";
    t("segredo cifrado e recuperável", decifrarSegredo(cifrarSegredo(segredo)) === segredo);
    const ep = await prisma.endpointWebhook.create({
      data: {
        usuarioId: u.id,
        url: "https://example.com/hook",
        eventos: ["numero.sms_recebido", "numero.estornado", "numero.encerrado"],
        modo: "TESTE",
        segredoCifrado: cifrarSegredo(segredo),
      },
    });
    recebidos.length = 0;
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 })));
    const idHook = r.b.data.id;
    await prisma.pedidoTeste.update({ where: { id: idHook }, data: { criadoEm: new Date(Date.now() - 15_000) } });
    await avancarPedidosTeste();
    await espera(200);
    const sms = recebidos.find((x) => x.cab["hydra-event"] === "numero.sms_recebido");
    t("webhook numero.sms_recebido entregue", Boolean(sms), recebidos.map((x) => x.cab["hydra-event"]));
    if (sms) {
      const [tsParte, v1Parte] = sms.cab["hydra-signature"].split(",");
      const ts = tsParte.split("=")[1];
      const esperado = createHmac("sha256", segredo).update(`${ts}.${sms.corpo}`).digest("hex");
      t("assinatura Hydra-Signature confere", v1Parte.split("=")[1] === esperado);
      const ev = JSON.parse(sms.corpo);
      t("corpo do evento", ev.id.startsWith("evt_") && ev.modo === "teste" && ev.data.numero.id === idHook && ev.data.numero.mensagens[0].codigo === "123456", ev);
    }
    const entregue = await prisma.entregaWebhook.findFirst({ where: { endpointId: ep.id, tipo: "numero.sms_recebido" } });
    t("entrega registrada como ENTREGUE", entregue?.status === "ENTREGUE" && entregue.ultimoStatusHttp === 200, entregue);

    t("SMS concluiu o número: numero.encerrado também sai", recebidos.some((x) => x.cab["hydra-event"] === "numero.encerrado"));

    respostaWebhook = 500;
    recebidos.length = 0;
    r = await rd(await numR.POST(req(teste, "POST", "/numeros", { produto: "teste_sem_sms", servidor: 1 })));
    const idFalha = r.b.data.id;
    await prisma.pedidoTeste.update({ where: { id: idFalha }, data: { criadoEm: new Date(Date.now() - 3 * 60_000) } });
    await acR.POST(req(teste, "POST", `/numeros/${idFalha}/acoes`, { acao: "cancel" }), ctx(idFalha));
    await espera(200);
    const falhou = await prisma.entregaWebhook.findFirst({ where: { endpointId: ep.id, tipo: "numero.estornado" } });
    t("falha 500 → PENDENTE com reenvio agendado", falhou?.status === "PENDENTE" && falhou.tentativas === 1 && falhou.proximaTentativaEm > new Date(), falhou);
    respostaWebhook = 200;
    await prisma.entregaWebhook.update({ where: { id: falhou!.id }, data: { proximaTentativaEm: new Date(Date.now() - 1000) } });
    const rodada = await processarEntregasPendentes();
    const depois = await prisma.entregaWebhook.findUnique({ where: { id: falhou!.id } });
    t("cron reenvia e entrega", rodada.entregues >= 1 && depois?.status === "ENTREGUE" && depois.tentativas === 2, { rodada, depois });
    const epDepois = await prisma.endpointWebhook.findUnique({ where: { id: ep.id } });
    t("sucesso zera falhas seguidas", epDepois?.falhasSeguidas === 0, epDepois?.falhasSeguidas);

    const recebidosLive = recebidos.length;
    await numR.POST(req(live, "POST", "/numeros", { produto: "teste_whatsapp", servidor: 1 }));
    await espera(200);
    t("endpoint de teste não recebe evento de produção", recebidos.length === recebidosLive);
  } finally {
    await prisma.lancamento.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.pedido.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await prisma.$disconnect();
  }
  console.log(`\n${ok} ok, ${falha} falha(s)`);
  process.exit(falha ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
