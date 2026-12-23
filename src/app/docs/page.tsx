import NextLink from "next/link";
import { Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { lerConfig, CHAVES_CONFIG } from "@/lib/precos";

export const dynamic = "force-dynamic";

type Endpoint = {
  metodo: "GET" | "POST";
  caminho: string;
  titulo: string;
  descricao: string;
  corpo?: string;
  resposta: string;
};

const ENDPOINTS: Endpoint[] = [
  {
    metodo: "GET",
    caminho: "/api/v1/saldo",
    titulo: "Ver saldo",
    descricao: "Saldo atual da carteira.",
    resposta: `{
  "ok": true,
  "data": { "saldoCentavos": 5000, "saldoFormatado": "R$ 50,00" }
}`,
  },
  {
    metodo: "GET",
    caminho: "/api/v1/catalogo?servidor=1",
    titulo: "Ver catálogo",
    descricao: "Serviços à venda nesse servidor (1, 2 ou 3), com preço e estoque.",
    resposta: `{
  "ok": true,
  "data": {
    "servidor": 1,
    "itens": [
      { "produto": "whatsapp", "nome": "WhatsApp", "vendaCentavos": 2885, "estoque": 110276 }
    ]
  }
}`,
  },
  {
    metodo: "POST",
    caminho: "/api/v1/numeros",
    titulo: "Comprar número",
    descricao: "Debita o valor da carteira e pede o número ao fornecedor.",
    corpo: `{ "produto": "whatsapp", "servidor": 1 }`,
    resposta: `{
  "ok": true,
  "data": {
    "id": "cly...",
    "produto": "whatsapp",
    "servidor": 1,
    "telefone": "5511999999999",
    "status": "AGUARDANDO",
    "vendaCentavos": 2885,
    "expiraEm": "2026-12-11T15:30:00.000Z"
  }
}`,
  },
  {
    metodo: "GET",
    caminho: "/api/v1/numeros/:id",
    titulo: "Ver status / código",
    descricao: "Sincroniza com o fornecedor e devolve o estado atual, incluindo o SMS se já chegou.",
    resposta: `{
  "ok": true,
  "data": {
    "id": "cly...",
    "status": "RECEBIDO",
    "mensagens": [{ "code": "482913", "text": "Seu código é 482913", "sender": "WhatsApp" }],
    "recebeuSms": true,
    "estornado": false,
    "expiraEm": "2026-12-11T15:30:00.000Z"
  }
}`,
  },
  {
    metodo: "POST",
    caminho: "/api/v1/numeros/:id/acoes",
    titulo: "Agir no pedido",
    descricao: "Concluir, cancelar, reportar (banido) ou pedir outro SMS no mesmo número.",
    corpo: `{ "acao": "finish" }  // finish | cancel | ban | resend`,
    resposta: `{ "ok": true, "data": { "id": "cly...", "status": "CONCLUIDO" } }`,
  },
];

export default async function DocsPage() {
  const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);

  return (
    <main className="min-h-screen">
      <header className="border-b border-border">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <NextLink href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
            <img src="/logo-icone.svg" alt="" className="size-8 rounded-lg" />
            <span className="font-semibold">{nomeLoja}</span>
          </NextLink>
          <NextLink href="/app/api" className="button button--secondary button--sm">
            Gerenciar minha chave
          </NextLink>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-12 space-y-10">
        <div className="space-y-3">
          <Chip size="sm" variant="soft">
            <Icon icon="lucide:terminal" className="size-3.5" />
            API v1
          </Chip>
          <h1 className="text-3xl font-semibold tracking-tight">Documentação da API</h1>
          <p className="text-muted max-w-xl">
            Compre números e acompanhe o SMS direto do seu sistema — sem abrir o painel. A mesma
            carteira do painel vale pra API.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Autenticação</h2>
          <p className="text-muted text-sm">
            Toda chamada precisa do header <code className="mono text-xs">X-Api-Key</code> com uma
            chave gerada em{" "}
            <NextLink href="/app/api" className="underline">
              Minha API
            </NextLink>
            .
          </p>
          <pre className="bg-surface rounded-lg p-4 text-xs overflow-x-auto mono">
            {`curl -H "X-Api-Key: hyd_live_SUACHAVE" \\\n  https://seu-dominio.com/api/v1/saldo`}
          </pre>
        </section>

        <section className="space-y-5">
          <h2 className="text-lg font-semibold">Endpoints</h2>
          {ENDPOINTS.map((ep) => (
            <div key={ep.caminho + ep.metodo} className="border border-border rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Chip size="sm" variant="soft" color={ep.metodo === "POST" ? "success" : "default"}>
                  {ep.metodo}
                </Chip>
                <code className="mono text-sm">{ep.caminho}</code>
              </div>
              <div>
                <p className="font-medium text-sm">{ep.titulo}</p>
                <p className="text-muted text-sm">{ep.descricao}</p>
              </div>
              {ep.corpo && (
                <div>
                  <p className="text-muted text-xs mb-1">Corpo (JSON)</p>
                  <pre className="bg-surface rounded-lg p-3 text-xs overflow-x-auto mono">{ep.corpo}</pre>
                </div>
              )}
              <div>
                <p className="text-muted text-xs mb-1">Resposta</p>
                <pre className="bg-surface rounded-lg p-3 text-xs overflow-x-auto mono">{ep.resposta}</pre>
              </div>
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Limites e erros</h2>
          <ul className="text-muted text-sm space-y-1.5 list-disc list-inside">
            <li>
              Toda resposta tem <code className="mono text-xs">ok: true|false</code>. Em erro, vem
              junto um campo <code className="mono text-xs">erro</code> com a mensagem.
            </li>
            <li>
              <code className="mono text-xs">401</code> chave ausente, inválida ou revogada ·{" "}
              <code className="mono text-xs">402</code> saldo insuficiente ou compra recusada ·{" "}
              <code className="mono text-xs">404</code> pedido não encontrado ·{" "}
              <code className="mono text-xs">422</code> dados inválidos ·{" "}
              <code className="mono text-xs">429</code> limite de requisições excedido.
            </li>
            <li>
              Limite padrão: 60 requisições por minuto na maioria dos endpoints, 30/min em compra.
            </li>
            <li>O custo do fornecedor nunca aparece na resposta — só o que você pagou.</li>
          </ul>
        </section>
      </div>

      <footer className="border-t border-border">
        <div className="max-w-4xl mx-auto px-6 py-6 text-muted text-sm">{nomeLoja}</div>
      </footer>
    </main>
  );
}
