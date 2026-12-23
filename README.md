# Hydra — números virtuais para receber SMS

SaaS de números virtuais para receber SMS de verificação, com carteira
pré-paga em reais (Stripe: Pix e cartão), reembolso automático quando o
código não chega, painel do cliente, API pública e painel administrativo.
Next.js 16 (App Router, frontend e backend no mesmo projeto), HeroUI v3,
Tailwind 4, Postgres via Prisma 5.

O estoque de números vem de um fornecedor de SMS por API (`MEUSMS_API_KEY`).
A chave fica só no servidor: o cliente final compra do catálogo da Hydra, com
o preço da Hydra, e debita da própria carteira. O nome do fornecedor nunca
aparece para o cliente.

Produtos: **números/SMS** no lançamento; proxies e e-mail temporário estão
"em breve" (lista de espera no painel).

- Deploy em produção (Easypanel, Docker, cron, Stripe, backups): **[DEPLOY.md](DEPLOY.md)**
- Todas as variáveis de ambiente, comentadas: **[.env.example](.env.example)**

## Desenvolvimento local

Requisitos: Node 22, Docker (para o Postgres).

```bash
docker compose up -d          # Postgres 16 na 5432
cp .env.example .env          # preencha JWT_SECRET, CRON_SECRET, MEUSMS_API_KEY...
npm install                   # roda `prisma generate` no postinstall
npm run db:migrate            # aplica as migrations
npx tsx --conditions=react-server scripts/criar-admin.ts voce@exemplo.com "Seu Nome"
npm run dev                   # http://localhost:3000
```

Sem `SMTP_HOST`, os e-mails (verificação, recuperação de senha) não são
enviados: o link aparece no terminal. Sem `STRIPE_SECRET_KEY`, a recarga fica
desligada. Para testar o webhook localmente:
`stripe listen --forward-to localhost:3000/api/stripe/webhook`.

O cron que expira pedidos e devolve saldo não roda sozinho em dev; chame à mão
quando precisar:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/sincronizar
```

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento (Turbopack) |
| `npm run build` / `npm start` | Build de produção (`output: "standalone"`) e start local |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test:core` | Teste do núcleo financeiro contra o Postgres local, com fornecedor e Stripe simulados |
| `npm run db:migrate` | Cria/aplica migration em dev (`prisma migrate dev`) |
| `npm run db:deploy` | Aplica migrations pendentes (`prisma migrate deploy`) |
| `npm run db:studio` | Prisma Studio |
| `npm run icons:gerar` | Regera `src/lib/icones-embutidos.ts` a partir de `@iconify-json/*` |

## Docker

```bash
docker build -t hydra --build-arg APP_URL=http://localhost:3000 .
docker compose -f docker-compose.prod.yml up -d --build   # app + Postgres + cron de referência
```

A imagem roda `prisma migrate deploy` antes de subir, como usuário sem
privilégios, com `HEALTHCHECK` em `/api/health`.

## Rotas

**Público** — `/` landing com vitrine de preços (ISR, 5 min) · `/numero-virtual`
e `/numero-virtual/[servico]` guias por serviço · `/docs` documentação da API ·
`/entrar`, `/cadastrar`, `/esqueci-senha`, `/redefinir-senha`, `/verificar-email`.
SEO: `robots.txt`, `sitemap.xml`, `manifest.webmanifest`, imagem Open Graph,
JSON-LD e `/llms.txt`.

**Cliente (`/app`)** — visão geral, loja, acompanhamento do pedido com o código
em tempo real, pedidos, carteira (recarga e extrato), chaves de API, suporte e
conta.

**Admin (`/admin`)** — métricas (GMV, margem, recargas, sucesso de SMS, funil,
UTM), pedidos com estorno manual, pagamentos, clientes, preços, suporte,
auditoria e configuração.

**API** — `/api/v1/*` (chave em `X-Api-Key`, OpenAPI em `/api/v1/openapi.json`),
`/api/stripe/webhook`, `/api/cron/sincronizar`, `/api/health`.

## Como o preço funciona

Markup percentual global (padrão 60%) que cada serviço pode sobrescrever:

```
PrecoServico[produto, servidor]  →  mais específica ganha
PrecoServico[produto, null]      →  vale para todas as rotas
(sem regra ativa)                →  o serviço não é vendido
```

Cada regra escolhe entre **markup próprio**, **preço fixo** ou **piso de
preço**. O centavo é sempre arredondado para cima.

## O dinheiro

- **Centavos inteiros, nunca float.** Todo valor no banco é `Int`.
- **O ledger é a verdade.** `Usuario.saldoCentavos` é cache de leitura; a soma
  de `Lancamento.centavos` é a fonte, e as duas escritas acontecem na mesma
  transação.
- **O saldo não fica negativo.** O débito é um `updateMany` condicional
  (`saldoCentavos >= valor`): quem decide é o banco.
- **Debita antes, estorna se falhar.** O inverso abriria a porta para entregar
  número sem cobrar. Falhas ambíguas do fornecedor ficam em `CRIANDO` e o cron
  reconcilia.
- **Estorno acontece uma vez só** (`Pedido.estornadoEm` como trava
  condicional), mesmo com polling e cron simultâneos.
- **Crédito só pelo webhook** da Stripe, idempotente via `EventoStripe`.
- **Exclusão de conta = anonimização**; o ledger nunca é apagado.

## Estrutura

```
src/
  app/
    page.tsx                 landing
    (marketing)/             guias por serviço (/numero-virtual)
    (publico)/               entrar, cadastrar, recuperação e verificação
    (cliente)/app/           área do cliente
    (admin)/admin/           área do operador
    docs/                    documentação da API
    api/v1/                  API pública
    api/stripe/webhook/      única fonte de crédito na carteira
    api/cron/sincronizar/    rede de segurança do estorno
    api/health/              healthcheck (banco + idade do cron)
    robots.ts sitemap.ts manifest.ts opengraph-image.tsx apple-icon.tsx
  components/marketing/      header, footer, ícones SVG e dados da landing
  instrumentation.ts         valida env no boot e loga erros de request
  proxy.ts                   porta de entrada (sessão + papel)
  lib/                       pedidos, carteira, preços, stripe, fornecedor, auth, e-mail, logs, alertas...
prisma/                      schema e migrations
scripts/                     criar-admin, teste do núcleo, gerador de ícones
Dockerfile docker-entrypoint.sh docker-compose.prod.yml .github/workflows/ci.yml
```

Autorização é refeita em toda página e action (`exigirUsuario`,
`exigirAdmin`), não só no `proxy.ts`: server actions são alcançáveis por POST
direto.

## Fora do escopo deste repositório

Textos jurídicos (termos de uso, política de privacidade) e dados da empresa.
Antes de divulgar, confirme com a Stripe que a categoria do negócio é aceita.
