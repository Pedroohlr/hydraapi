import type { Linguagem } from "./exemplo-codigo";

/** Gera os exemplos cURL / Node.js / Python de uma chamada, a partir da mesma definição. */
export function gerarExemplos(opcoes: {
  base: string;
  metodo: "GET" | "POST";
  caminho: string;
  query?: Record<string, string>;
  corpo?: Record<string, unknown>;
  idempotencia?: boolean;
}): Record<Linguagem, string> {
  const { base, metodo, caminho, query, corpo, idempotencia } = opcoes;
  const qs = query ? "?" + new URLSearchParams(query).toString() : "";
  const url = `${base}${caminho}${qs}`;
  const json = corpo ? JSON.stringify(corpo) : null;
  const jsonLegivel = corpo ? JSON.stringify(corpo).replace(/,"/g, ', "').replace(/":/g, '": ') : null;

  // cURL
  const linhasCurl = [`curl${metodo === "POST" ? " -X POST" : ""} "${url}"`, `  -H "X-Api-Key: $API_KEY"`];
  if (json) linhasCurl.push(`  -H "Content-Type: application/json"`);
  if (idempotencia) linhasCurl.push(`  -H "Idempotency-Key: $(uuidgen)"`);
  if (json) linhasCurl.push(`  -d '${json}'`);
  const curl = linhasCurl.join(" \\\n");

  // Node.js (18+, fetch nativo)
  const cabNode = [`    "X-Api-Key": process.env.API_KEY,`];
  if (json) cabNode.push(`    "Content-Type": "application/json",`);
  if (idempotencia) cabNode.push(`    "Idempotency-Key": crypto.randomUUID(),`);
  const node = [
    `const resposta = await fetch("${url}", {`,
    ...(metodo === "POST" ? [`  method: "POST",`] : []),
    `  headers: {`,
    ...cabNode,
    `  },`,
    ...(jsonLegivel ? [`  body: JSON.stringify(${jsonLegivel}),`] : []),
    `});`,
    `const json = await resposta.json();`,
    `if (!json.ok) throw new Error(\`\${json.erro.codigo}: \${json.erro.mensagem}\`);`,
    `console.log(json.data);`,
  ].join("\n");

  // Python (requests)
  const cabPy = [`"X-Api-Key": os.environ["API_KEY"]`];
  if (idempotencia) cabPy.push(`"Idempotency-Key": str(uuid.uuid4())`);
  const corpoPy = jsonLegivel
    ?.replace(/\btrue\b/g, "True")
    .replace(/\bfalse\b/g, "False")
    .replace(/\bnull\b/g, "None");
  const python = [
    `import os${idempotencia ? ", uuid" : ""}`,
    `import requests`,
    ``,
    `resposta = requests.${metodo === "POST" ? "post" : "get"}(`,
    `    "${url}",`,
    `    headers={${cabPy.join(", ")}},`,
    ...(corpoPy ? [`    json=${corpoPy},`] : []),
    `    timeout=30,`,
    `)`,
    `dados = resposta.json()`,
    `if not dados["ok"]:`,
    `    raise RuntimeError(f'{dados["erro"]["codigo"]}: {dados["erro"]["mensagem"]}')`,
    `print(dados["data"])`,
  ].join("\n");

  return { curl, node, python };
}

/** Fluxo completo: comprar com Idempotency-Key e acompanhar até o código chegar. */
export function exemplosFluxoCompleto(base: string): Record<Linguagem, string> {
  const curl = [
    `# 1) Comprar (guarde o "id" da resposta)`,
    `curl -X POST "${base}/numeros" \\`,
    `  -H "X-Api-Key: $API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "Idempotency-Key: $(uuidgen)" \\`,
    `  -d '{"produto":"whatsapp","servidor":1}'`,
    ``,
    `# 2) Consultar a cada 5 segundos até "recebeu_sms": true`,
    `curl "${base}/numeros/ID_DO_NUMERO" -H "X-Api-Key: $API_KEY"`,
    ``,
    `# 3) Concluir depois de usar o código`,
    `curl -X POST "${base}/numeros/ID_DO_NUMERO/acoes" \\`,
    `  -H "X-Api-Key: $API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"acao":"finish"}'`,
  ].join("\n");

  const node = `const BASE = "${base}";
const headers = { "X-Api-Key": process.env.API_KEY, "Content-Type": "application/json" };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function chamar(caminho, init = {}) {
  const resposta = await fetch(BASE + caminho, { ...init, headers: { ...headers, ...init.headers } });
  const json = await resposta.json();
  if (!json.ok) {
    const erro = new Error(json.erro.mensagem);
    Object.assign(erro, { codigo: json.erro.codigo, status: resposta.status, requestId: json.erro.request_id });
    throw erro;
  }
  return json.data;
}

// 1) Comprar — a mesma Idempotency-Key em novas tentativas nunca compra duas vezes
const chave = crypto.randomUUID();
const numero = await chamar("/numeros", {
  method: "POST",
  headers: { "Idempotency-Key": chave },
  body: JSON.stringify({ produto: "whatsapp", servidor: 1, preco_maximo_centavos: 500 }),
});
console.log("Use este número:", numero.telefone ?? "(reservando…)");

// 2) Acompanhar a cada 5 s até o código chegar ou o pedido encerrar
let atual = numero;
while (!atual.recebeu_sms && !atual.encerrado) {
  await esperar(5000);
  atual = await chamar(\`/numeros/\${numero.id}\`);
}

if (atual.recebeu_sms) {
  console.log("Código:", atual.mensagens.at(-1).codigo);
  await chamar(\`/numeros/\${numero.id}/acoes\`, { method: "POST", body: JSON.stringify({ acao: "finish" }) });
} else {
  console.log("Sem SMS:", atual.status, atual.estornado ? "(valor devolvido)" : "");
}`;

  const python = `import os, time, uuid
import requests

BASE = "${base}"
sessao = requests.Session()
sessao.headers.update({"X-Api-Key": os.environ["API_KEY"]})

def chamar(metodo, caminho, **kwargs):
    resposta = sessao.request(metodo, BASE + caminho, timeout=30, **kwargs)
    dados = resposta.json()
    if not dados["ok"]:
        erro = dados["erro"]
        raise RuntimeError(f'{resposta.status_code} {erro["codigo"]}: {erro["mensagem"]} ({erro["request_id"]})')
    return dados["data"]

# 1) Comprar — a mesma Idempotency-Key em novas tentativas nunca compra duas vezes
chave = str(uuid.uuid4())
numero = chamar("POST", "/numeros",
                headers={"Idempotency-Key": chave},
                json={"produto": "whatsapp", "servidor": 1, "preco_maximo_centavos": 500})
print("Use este número:", numero["telefone"] or "(reservando…)")

# 2) Acompanhar a cada 5 s até o código chegar ou o pedido encerrar
atual = numero
while not atual["recebeu_sms"] and not atual["encerrado"]:
    time.sleep(5)
    atual = chamar("GET", f'/numeros/{numero["id"]}')

if atual["recebeu_sms"]:
    print("Código:", atual["mensagens"][-1]["codigo"])
    chamar("POST", f'/numeros/{numero["id"]}/acoes', json={"acao": "finish"})
else:
    print("Sem SMS:", atual["status"], "(valor devolvido)" if atual["estornado"] else "")`;

  return { curl, node, python };
}

/** Conferência da assinatura do webhook (Hydra-Signature). */
export function exemplosWebhook(): Record<Linguagem, string> {
  return {
    curl: [
      "# Cabeçalho recebido: Hydra-Signature: t=1766500000,v1=<hex>",
      "# Assine \"<t>.<corpo bruto>\" com o segredo (HMAC-SHA256) e compare com v1:",
      "printf '%s.%s' \"$T\" \"$CORPO\" | openssl dgst -sha256 -hmac \"$WHSEC\" | awk '{print $2}'",
    ].join("\n"),
    node: [
      'import crypto from "node:crypto";',
      'import express from "express";',
      "",
      "const app = express();",
      "// Use o corpo BRUTO: re-serializar o JSON muda os bytes e quebra a assinatura.",
      'app.post("/webhooks/hydra", express.raw({ type: "application/json" }), (req, res) => {',
      '  const cab = req.get("Hydra-Signature") ?? "";',
      '  const { t, v1 } = Object.fromEntries(cab.split(",").map((p) => p.split("=")));',
      "  const esperado = crypto",
      '    .createHmac("sha256", process.env.HYDRA_WEBHOOK_SECRET)',
      "    .update(`${t}.${req.body}`)",
      '    .digest("hex");',
      "  const valido =",
      "    v1 && v1.length === esperado.length &&",
      "    crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(esperado)) &&",
      "    Math.abs(Date.now() / 1000 - Number(t)) < 300;",
      "  if (!valido) return res.sendStatus(400);",
      "",
      "  const evento = JSON.parse(req.body);",
      '  if (evento.tipo === "numero.sms_recebido") {',
      "    console.log(evento.data.numero.mensagens[0].codigo);",
      "  }",
      "  res.sendStatus(200); // responda 2xx rápido; processe em segundo plano",
      "});",
    ].join("\n"),
    python: [
      "import hashlib, hmac, json, os, time",
      "from flask import Flask, request",
      "",
      "app = Flask(__name__)",
      "SEGREDO = os.environ['HYDRA_WEBHOOK_SECRET'].encode()",
      "",
      "@app.post('/webhooks/hydra')",
      "def hydra():",
      "    corpo = request.get_data()  # bytes brutos",
      "    partes = dict(p.split('=', 1) for p in request.headers.get('Hydra-Signature', '').split(','))",
      "    t, v1 = partes.get('t', ''), partes.get('v1', '')",
      "    esperado = hmac.new(SEGREDO, f'{t}.'.encode() + corpo, hashlib.sha256).hexdigest()",
      "    if not hmac.compare_digest(v1, esperado) or abs(time.time() - int(t or 0)) > 300:",
      "        return '', 400",
      "    evento = json.loads(corpo)",
      "    if evento['tipo'] == 'numero.sms_recebido':",
      "        print(evento['data']['numero']['mensagens'][0]['codigo'])",
      "    return '', 200",
    ].join("\n"),
  };
}
