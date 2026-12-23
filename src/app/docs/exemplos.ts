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
