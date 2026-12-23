// Rode com: npm test  (compila e executa `node --test test/`)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Hydra, HydraError, HydraWebhookError, verificarWebhook } from "../dist/index.js";

const SEGREDO = "whsec_teste_123";

function assinar(corpo, t = Math.floor(Date.now() / 1000), segredo = SEGREDO) {
  const v1 = createHmac("sha256", segredo).update(`${t}.${corpo}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

const NUMERO = {
  id: "cmabc1234567890",
  produto: "whatsapp",
  produto_nome: "WhatsApp",
  servidor: 1,
  servidor_nome: "Rota Brasil",
  pais: "brazil",
  operadora: null,
  ddd: null,
  telefone: "5511999990000",
  status: "AGUARDANDO",
  ativo: true,
  encerrado: false,
  recebeu_sms: false,
  mensagens: [],
  valor_centavos: 350,
  moeda: "BRL",
  estornado: false,
  estornado_em: null,
  motivo_estorno: null,
  origem: "api",
  criado_em: "2026-12-23T12:00:00.000Z",
  expira_em: "2026-12-23T12:20:00.000Z",
  sms_recebido_em: null,
  atualizado_em: "2026-12-23T12:00:00.000Z",
};

/** fetch falso: devolve as respostas na ordem e guarda as chamadas. */
function fetchFalso(respostas) {
  const chamadas = [];
  const fn = async (url, init) => {
    chamadas.push({ url: String(url), init });
    const r = respostas.shift();
    if (!r) throw new Error("sem resposta configurada");
    if (r instanceof Error) throw r;
    return new Response(typeof r.corpo === "string" ? r.corpo : JSON.stringify(r.corpo), {
      status: r.status ?? 200,
      headers: { "Content-Type": "application/json", ...(r.headers ?? {}) },
    });
  };
  return { fn, chamadas };
}

/* ------------------------------------------------------------------ webhooks */

test("verificarWebhook aceita assinatura válida e devolve o evento", async () => {
  const corpo = JSON.stringify({
    id: "evt_1",
    tipo: "numero.sms_recebido",
    criado_em: "2026-12-23T12:00:00Z",
    modo: "live",
    data: { numero: NUMERO },
  });
  const evento = await verificarWebhook(corpo, assinar(corpo), SEGREDO);
  assert.equal(evento.tipo, "numero.sms_recebido");
  assert.equal(evento.data.numero.id, NUMERO.id);
});

test("verificarWebhook aceita corpo em bytes (Uint8Array/ArrayBuffer) com acentos", async () => {
  const corpo = JSON.stringify({ id: "evt_2", tipo: "webhook.teste", criado_em: "x", modo: "teste", data: { mensagem: "Olá, ação!" } });
  const bytes = new TextEncoder().encode(corpo);
  const ev1 = await verificarWebhook(bytes, assinar(corpo), SEGREDO);
  const ev2 = await verificarWebhook(bytes.buffer, assinar(corpo), SEGREDO);
  assert.equal(ev1.data.mensagem, "Olá, ação!");
  assert.equal(ev2.id, "evt_2");
});

test("verificarWebhook recusa corpo adulterado", async () => {
  const corpo = '{"id":"evt_3","tipo":"webhook.teste","data":{}}';
  const cab = assinar(corpo);
  await assert.rejects(
    verificarWebhook(corpo.replace("evt_3", "evt_4"), cab, SEGREDO),
    (e) => e instanceof HydraWebhookError && e.codigo === "assinatura_invalida",
  );
});

test("verificarWebhook recusa segredo errado", async () => {
  const corpo = "{}";
  await assert.rejects(
    verificarWebhook(corpo, assinar(corpo, undefined, "whsec_outro"), SEGREDO),
    (e) => e.codigo === "assinatura_invalida",
  );
});

test("verificarWebhook recusa timestamp fora da tolerância (padrão 300 s)", async () => {
  const corpo = "{}";
  const t = Math.floor(Date.now() / 1000) - 301;
  await assert.rejects(verificarWebhook(corpo, assinar(corpo, t), SEGREDO), (e) => e.codigo === "timestamp_expirado");
  // Com tolerância maior passa.
  const ev = await verificarWebhook(corpo, assinar(corpo, t), SEGREDO, { toleranciaSeg: 600 });
  assert.deepEqual(ev, {});
});

test("verificarWebhook: header ausente ou malformado", async () => {
  await assert.rejects(verificarWebhook("{}", undefined, SEGREDO), (e) => e.codigo === "assinatura_ausente");
  await assert.rejects(verificarWebhook("{}", "lixo", SEGREDO), (e) => e.codigo === "assinatura_invalida");
});

test("verificarWebhook aceita qualquer v1 válido entre vários (rotação de segredo)", async () => {
  const corpo = '{"ok":1}';
  const t = Math.floor(Date.now() / 1000);
  const bom = assinar(corpo, t).split("v1=")[1];
  const ev = await verificarWebhook(corpo, `t=${t},v1=${"0".repeat(64)},v1=${bom}`, SEGREDO);
  assert.equal(ev.ok, 1);
});

/* ------------------------------------------------------------------ erros */

test("erro da API vira HydraError com codigo, status, requestId, campo e retryAfter", async () => {
  const { fn } = fetchFalso([
    {
      status: 422,
      corpo: { ok: false, erro: { codigo: "parametro_invalido", mensagem: "ddd inválido", campo: "ddd", request_id: "req_abc" } },
    },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  await assert.rejects(hydra.numeros.comprar({ produto: "whatsapp", servidor: 1, ddd: 5 }), (e) => {
    assert.ok(e instanceof HydraError);
    assert.equal(e.codigo, "parametro_invalido");
    assert.equal(e.status, 422);
    assert.equal(e.requestId, "req_abc");
    assert.equal(e.campo, "ddd");
    assert.equal(e.message, "ddd inválido");
    return true;
  });
});

test("402 saldo_insuficiente não é repetido", async () => {
  const { fn, chamadas } = fetchFalso([
    { status: 402, corpo: { ok: false, erro: { codigo: "saldo_insuficiente", mensagem: "Sem saldo", request_id: "req_1" } } },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  await assert.rejects(hydra.saldo(), (e) => e.codigo === "saldo_insuficiente" && e.status === 402);
  assert.equal(chamadas.length, 1);
});

test("resposta não-JSON vira resposta_invalida / erro_interno com X-Request-Id", async () => {
  const { fn } = fetchFalso([{ status: 502, corpo: "<html>bad gateway</html>", headers: { "X-Request-Id": "req_h" } }]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn, maxRetries: 0 });
  await assert.rejects(hydra.saldo(), (e) => e.codigo === "erro_interno" && e.status === 502 && e.requestId === "req_h");
});

test("429 limite_requisicoes respeita Retry-After e repete", async () => {
  const { fn, chamadas } = fetchFalso([
    {
      status: 429,
      headers: { "Retry-After": "0" },
      corpo: { ok: false, erro: { codigo: "limite_requisicoes", mensagem: "Calma", request_id: "req_2" } },
    },
    { corpo: { ok: true, data: { saldo_centavos: 1000, moeda: "BRL" } } },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  const saldo = await hydra.saldo();
  assert.equal(saldo.saldo_centavos, 1000);
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0].init.headers["X-Api-Key"], "hyd_live_x");
});

test("429 limite_diario_atingido traz retryAfter e não repete", async () => {
  const { fn, chamadas } = fetchFalso([
    {
      status: 429,
      headers: { "Retry-After": "120" },
      corpo: { ok: false, erro: { codigo: "limite_diario_atingido", mensagem: "Teto", request_id: "req_3" } },
    },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  await assert.rejects(hydra.numeros.comprar({ produto: "x", servidor: 1 }), (e) => e.retryAfter === 120);
  assert.equal(chamadas.length, 1);
});

test("POST /numeros gera Idempotency-Key e reusa a mesma nas novas tentativas", async () => {
  const erro503 = {
    status: 503,
    headers: { "Retry-After": "0" },
    corpo: { ok: false, erro: { codigo: "indisponivel_temporariamente", mensagem: "Instável", request_id: "req_4" } },
  };
  const { fn, chamadas } = fetchFalso([erro503, { status: 201, corpo: { ok: true, data: NUMERO } }]);
  const hydra = new Hydra({ apiKey: "hyd_test_x", fetch: fn });
  assert.equal(hydra.modo, "teste");
  const n = await hydra.numeros.comprar({ produto: "whatsapp", servidor: 1 });
  assert.equal(n.id, NUMERO.id);
  assert.equal(chamadas.length, 2);
  const k1 = chamadas[0].init.headers["Idempotency-Key"];
  assert.match(k1, /^[0-9a-f-]{36}$/);
  assert.equal(chamadas[1].init.headers["Idempotency-Key"], k1);
  assert.deepEqual(JSON.parse(chamadas[0].init.body), { produto: "whatsapp", servidor: 1 });
});

test("ação em número (POST sem Idempotency-Key) não repete em 503", async () => {
  const { fn, chamadas } = fetchFalso([
    { status: 503, corpo: { ok: false, erro: { codigo: "indisponivel_temporariamente", mensagem: "x", request_id: "r" } } },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  await assert.rejects(hydra.numeros.cancelar("abc"), (e) => e.status === 503);
  assert.equal(chamadas.length, 1);
  assert.ok(chamadas[0].url.endsWith("/numeros/abc/acoes"));
  assert.deepEqual(JSON.parse(chamadas[0].init.body), { acao: "cancel" });
});

test("falha de rede em GET é repetida; esgotadas as tentativas vira erro_rede", async () => {
  const { fn, chamadas } = fetchFalso([new TypeError("fetch failed"), new TypeError("fetch failed")]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn, maxRetries: 1 });
  await assert.rejects(hydra.saldo(), (e) => e instanceof HydraError && e.codigo === "erro_rede" && e.status === 0);
  assert.equal(chamadas.length, 2);
});

test("listarTodos percorre as páginas pelo cursor e monta a query", async () => {
  const { fn, chamadas } = fetchFalso([
    { corpo: { ok: true, data: [NUMERO], paginacao: { limite: 1, tem_mais: true, proximo_cursor: "c2" } } },
    { corpo: { ok: true, data: [{ ...NUMERO, id: "n2" }], paginacao: { limite: 1, tem_mais: false, proximo_cursor: null } } },
  ]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn, baseUrl: "http://localhost:3000/api/v1/" });
  const ids = [];
  for await (const n of hydra.numeros.listarTodos({ limite: 1, status: ["RECEBIDO", "CONCLUIDO"] })) ids.push(n.id);
  assert.deepEqual(ids, [NUMERO.id, "n2"]);
  const u1 = new URL(chamadas[0].url);
  assert.equal(u1.origin + u1.pathname, "http://localhost:3000/api/v1/numeros");
  assert.equal(u1.searchParams.get("status"), "RECEBIDO,CONCLUIDO");
  assert.equal(new URL(chamadas[1].url).searchParams.get("cursor"), "c2");
});

test("aguardarSms consulta até chegar o SMS", async () => {
  const comSms = {
    ...NUMERO,
    status: "RECEBIDO",
    recebeu_sms: true,
    mensagens: [{ codigo: "123456", texto: "Seu código é 123456", remetente: "WhatsApp", recebida_em: "x" }],
  };
  const { fn, chamadas } = fetchFalso([{ corpo: { ok: true, data: NUMERO } }, { corpo: { ok: true, data: comSms } }]);
  const hydra = new Hydra({ apiKey: "hyd_live_x", fetch: fn });
  const n = await hydra.numeros.aguardarSms(NUMERO.id, { intervaloMs: 1000, timeoutMs: 10_000 });
  assert.equal(n.mensagens[0].codigo, "123456");
  assert.equal(chamadas.length, 2);
});

test("construtor exige apiKey", () => {
  assert.throws(() => new Hydra({ apiKey: "" }), TypeError);
});
