# @hydra/sms — SDK JavaScript/TypeScript da Hydra

Cliente oficial da [API da Hydra](https://hydrapi.store/docs) para comprar números virtuais e receber
SMS de verificação. Escrito em TypeScript, **sem dependências**, usa o `fetch` global: funciona em
Node 18+, Deno, Bun, Cloudflare Workers, Vercel Edge e navegadores.

> **Nunca exponha sua chave de API no navegador.** Use o SDK no servidor (back-end, funções
> serverless, edge). Uma chave no front-end pode ser copiada por qualquer visitante.

## Instalação

A publicação no npm sai em breve. Por enquanto, instale a partir desta pasta do repositório:

```bash
# 1. compile o SDK (uma vez)
cd sdks/js
npm install
npm run build

# 2. no seu projeto, aponte para a pasta (ou copie-a para dentro do projeto)
npm install /caminho/para/hydraapi/sdks/js
```

Se preferir um pacote fechado, rode `npm pack` dentro de `sdks/js` e instale o `.tgz` gerado
(`npm install ./hydra-sms-0.1.0.tgz`).

## Início rápido

```ts
import { Hydra } from "@hydra/sms";

const hydra = new Hydra({ apiKey: process.env.HYDRA_API_KEY! });

const { saldo_centavos } = await hydra.saldo();
console.log(`Saldo: R$ ${(saldo_centavos / 100).toFixed(2)}`);

const catalogo = await hydra.catalogo({ servidor: 1 });
for (const item of catalogo.itens.slice(0, 5)) {
  console.log(item.nome, item.preco_centavos, item.estoque);
}
```

Opções do construtor:

| Opção        | Padrão                          | Descrição                                          |
| ------------ | ------------------------------- | -------------------------------------------------- |
| `apiKey`     | (obrigatória)                   | `hyd_live_...` (produção) ou `hyd_test_...` (sandbox) |
| `baseUrl`    | `https://api.hydrapi.store/v1`  | URL base da API                                    |
| `timeoutMs`  | `30000`                         | Tempo máximo por requisição                        |
| `maxRetries` | `2`                             | Novas tentativas em 429, 5xx e falha de rede       |
| `fetch`      | `globalThis.fetch`              | `fetch` alternativo (testes, proxy)                |

### Sandbox

Chaves `hyd_test_...` usam os mesmos endpoints sem dinheiro de verdade: o saldo é fixo, o SMS
"chega" alguns segundos depois da compra e nada é cobrado. `hydra.modo` diz em qual modo a chave
está (`"live"` ou `"teste"`). Os produtos especiais do sandbox estão na
[documentação](https://hydrapi.store/docs).

## Comprar um número e esperar o SMS

```ts
import { Hydra, HydraError } from "@hydra/sms";

const hydra = new Hydra({ apiKey: process.env.HYDRA_API_KEY! });

try {
  const numero = await hydra.numeros.comprar({
    produto: "whatsapp",
    servidor: 1,
    preco_maximo_centavos: 500, // opcional: não compra se o preço subir
  });
  console.log("Use este número:", numero.telefone);

  // Consulta a cada 5 s até chegar o SMS ou o número encerrar (padrão: até 20 min).
  const atual = await hydra.numeros.aguardarSms(numero.id, { timeoutMs: 10 * 60_000 });

  if (atual.recebeu_sms) {
    console.log("Código:", atual.mensagens[0]?.codigo);
    await hydra.numeros.concluir(numero.id);
  } else {
    // Encerrou sem SMS: o valor volta automaticamente para o saldo.
    console.log("Sem SMS. Status:", atual.status, "estornado:", atual.estornado);
  }
} catch (erro) {
  if (erro instanceof HydraError) {
    console.error(erro.codigo, erro.status, erro.message, erro.requestId);
  } else {
    throw erro;
  }
}
```

Outras ações: `hydra.numeros.cancelar(id)` (sem SMS, o valor volta), `banir(id)` (número com problema)
e `reenviar(id)` (descontinuado: o número é concluído quando o código chega, e a API responde 409).

**Idempotência:** `comprar` sempre envia o header `Idempotency-Key` (gerado com
`crypto.randomUUID()` se você não passar um). Por isso as novas tentativas automáticas nunca compram
duas vezes. Se o seu processo pode cair no meio da compra, gere a chave antes, guarde-a e reutilize:

```ts
const chave = crypto.randomUUID();
await hydra.numeros.comprar({ produto: "telegram", servidor: 1 }, { idempotencyKey: chave });
```

## Listas paginadas

```ts
// Uma página (com cursor)
const pagina = await hydra.numeros.listar({ limite: 50, status: ["RECEBIDO", "CONCLUIDO"] });
console.log(pagina.data.length, pagina.paginacao.tem_mais, pagina.paginacao.proximo_cursor);

// Todas as páginas, sob demanda
for await (const numero of hydra.numeros.listarTodos({ desde: "2026-12-01" })) {
  console.log(numero.id, numero.status);
}

for await (const lancamento of hydra.extratoTodos({ tipo: "recarga" })) {
  console.log(lancamento.criado_em, lancamento.valor_centavos);
}
```

## Erros

Toda falha vira um `HydraError`:

| Propriedade  | Descrição                                                          |
| ------------ | ------------------------------------------------------------------ |
| `codigo`     | Código estável da API (`saldo_insuficiente`, `sem_estoque`, ...)   |
| `status`     | Status HTTP (0 quando não houve resposta)                          |
| `message`    | Mensagem em português, pronta para exibir                          |
| `requestId`  | Identificador da requisição: informe ao suporte                    |
| `campo`      | Campo inválido (erros 422)                                         |
| `retryAfter` | Segundos sugeridos pelo `Retry-After` (429/503)                    |

Códigos do próprio SDK: `erro_rede`, `tempo_esgotado` e `resposta_invalida`. Os códigos da API, como
`permissao_negada` (a chave não tem o escopo), `ip_nao_permitido` e `limite_diario_atingido` (teto de
gasto diário da chave), estão na [documentação](https://hydrapi.store/docs).

O SDK repete sozinho (com espera exponencial e respeitando `Retry-After`) em falha de rede, 429
`limite_requisicoes`, 409 `requisicao_em_andamento` e 5xx. Ações em números (`POST /numeros/:id/acoes`)
não são repetidas em 5xx/rede, para não executar duas vezes.

## Webhooks

Configure o endpoint em **Minha API** no painel e guarde o segredo (`whsec_...`). Cada entrega chega
com os headers `Hydra-Event`, `Hydra-Delivery` e `Hydra-Signature`. Use `verificarWebhook` com o
**corpo bruto** (antes de qualquer `JSON.parse`):

```ts
import { verificarWebhook, HydraWebhookError } from "@hydra/sms";

const evento = await verificarWebhook(corpoBruto, cabecalhoAssinatura, process.env.HYDRA_WEBHOOK_SECRET!);
// tolerância padrão: 300 s. Para mudar: { toleranciaSeg: 600 }
```

Ele confere o HMAC-SHA256 em tempo constante e a janela de tempo (proteção contra replay), e devolve
o evento já tipado. Se algo não bater, lança `HydraWebhookError` (`codigo`: `assinatura_ausente`,
`assinatura_invalida`, `timestamp_expirado` ou `corpo_invalido`).

Eventos: `numero.sms_recebido`, `numero.estornado`, `numero.encerrado` (com `data.numero`, igual ao
`GET /numeros/:id`), `carteira.recarga_confirmada` (`data.valor_centavos`, `data.saldo_centavos`,
`data.moeda`) e `webhook.teste`. Responda 2xx rápido; a Hydra tenta de novo se falhar. Use
`evento.id` para ignorar entregas repetidas.

### Express

```ts
import express from "express";
import { verificarWebhook } from "@hydra/sms";

const app = express();

// express.raw: o corpo chega como Buffer, sem ser reserializado.
app.post("/webhooks/hydra", express.raw({ type: "application/json" }), async (req, res) => {
  let evento;
  try {
    evento = await verificarWebhook(req.body, req.get("Hydra-Signature"), process.env.HYDRA_WEBHOOK_SECRET!);
  } catch {
    return res.status(400).send("assinatura inválida");
  }

  if (evento.tipo === "numero.sms_recebido") {
    console.log("SMS para", evento.data.numero.telefone, evento.data.numero.mensagens[0]?.codigo);
  }
  res.sendStatus(200);
});
```

### Next.js (App Router, route handler)

```ts
// app/api/webhooks/hydra/route.ts
import { verificarWebhook } from "@hydra/sms";

export async function POST(req: Request) {
  const corpo = await req.text(); // corpo bruto
  try {
    const evento = await verificarWebhook(corpo, req.headers.get("hydra-signature"), process.env.HYDRA_WEBHOOK_SECRET!);

    switch (evento.tipo) {
      case "numero.sms_recebido":
        // salve o código: evento.data.numero.mensagens
        break;
      case "carteira.recarga_confirmada":
        console.log("Recarga de", evento.data.valor_centavos);
        break;
    }
    return new Response("ok");
  } catch {
    return new Response("assinatura inválida", { status: 400 });
  }
}
```

## Desenvolvimento

```bash
npm install
npm test   # compila com tsc e roda node --test
```
