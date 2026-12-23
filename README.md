# meusms — SaaS de números virtuais

Revenda de números virtuais para receber SMS, com carteira pré-paga,
pagamento pela Stripe e painel administrativo. Next.js (frontend e backend no
mesmo projeto), HeroUI v3, Postgres via Prisma.

O fornecedor é o [meusms.com](https://meusms.com). A chave dele é sua e nunca
sai do servidor: o cliente final compra do seu catálogo, com o seu preço, e
debita da carteira dele.

## Subindo o projeto

```bash
docker compose up -d        # Postgres na 5432
cp .env.example .env        # preencha os valores
npm install
npm run db:migrate          # cria as tabelas
npm run dev
```

O **primeiro cadastro em `/cadastrar` vira ADMIN** automaticamente — sem isso
não haveria como entrar no painel numa instalação nova. Os seguintes são
clientes.

### Variáveis obrigatórias

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Postgres |
| `JWT_SECRET` | assina o cookie de sessão |
| `MEUSMS_API_KEY` | sua chave de revenda no fornecedor |
| `STRIPE_SECRET_KEY` | sem ela, ninguém recarrega |
| `STRIPE_WEBHOOK_SECRET` | **sem ela o cliente paga e o saldo não entra** |
| `APP_URL` | monta as URLs de retorno do checkout |
| `CRON_SECRET` | protege `/api/cron/sincronizar` |

Gere segredos com
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### Ligando a Stripe

1. Chave secreta → `STRIPE_SECRET_KEY`.
2. Ative o **Adaptive Pricing** em Configurações → Adaptive Pricing. É o que
   faz o cliente ver o preço na moeda dele enquanto você recebe em real.
3. Em Formas de pagamento, habilite Pix, cartões e carteiras. O Stripe Link já
   vem embutido no Checkout.
4. Webhook apontando para `{APP_URL}/api/stripe/webhook`, com os eventos
   `checkout.session.completed`, `checkout.session.expired` e
   `charge.refunded`. O segredo vai em `STRIPE_WEBHOOK_SECRET`.
5. Em desenvolvimento:
   `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

A tela `/admin/config` mostra o estado de cada integração.

### Cron obrigatório

```
GET /api/cron/sincronizar
Authorization: Bearer $CRON_SECRET
```

A cada 1–2 minutos. É a rede de segurança do estorno: o polling da tela só
roda com o cliente olhando, e se ele fecha a aba sem o SMS chegar é o cron
que devolve o dinheiro. Também libera pedidos presos em `CRIANDO` por mais de
5 minutos.

## Telas

**Público** — `/` vitrine com preços reais, `/entrar`, `/cadastrar`.

**Cliente (`/app`)** — visão geral com números ativos e código em destaque ·
`/app/comprar` catálogo por servidor, com o preço de venda e o saldo na hora
da compra · `/app/pedidos/[id]` acompanhamento com polling de 4s, contador de
validade e ações (concluir, cancelar, pedir outro SMS, reportar) ·
`/app/carteira` recarga via Stripe e extrato completo.

**Admin (`/admin`)** — receita, margem, crédito em poder dos clientes e saldo
no fornecedor · `/admin/precos` catálogo completo do fornecedor com custo,
venda e margem, e o editor de regras · `/admin/pedidos` todos os pedidos com
custo e margem por linha · `/admin/usuarios/[id]` extrato, ajuste de saldo,
suspensão e promoção a admin · `/admin/config` markup padrão, limites e
estado das integrações.

## Como o preço funciona

Markup percentual global (padrão 60%) que cada serviço pode sobrescrever:

```
PrecoServico[produto, servidor]  →  mais específica ganha
PrecoServico[produto, null]      →  vale para todos os servidores
(sem regra ativa)                →  o serviço não é vendido
```

Cada regra escolhe entre **markup próprio**, **preço fixo** ou **piso de
preço**. O arredondamento do centavo é sempre para cima: truncar favoreceria o
cliente em toda venda e, com ticket de centavos, isso come a margem.

Markup percentual é o padrão porque o custo no fornecedor muda ao longo do
dia. Preço fixo trava a margem e, se o custo subir, você vende no prejuízo —
o admin mostra um alerta vermelho no topo de `/admin/precos` quando isso
acontece.

## O dinheiro

**Centavos inteiros, nunca float.** Todo valor no banco é `Int`.

**O ledger é a verdade.** `Usuario.saldoCentavos` existe para leitura rápida,
mas a soma de `Lancamento.centavos` é a fonte. As duas escritas acontecem na
mesma transação, e `/admin/usuarios/[id]` acusa divergência em vermelho —
divergir ali significa bug, não dado ruim.

**O saldo não fica negativo.** O débito é um `updateMany` com
`saldoCentavos: { gte: valor }`: quem decide se há saldo é o banco, não a
aplicação. Cinco compras simultâneas com saldo para três resultam em três
aprovadas e duas recusadas (coberto por `npm run test:core`).

**A ordem da compra importa.** Debitamos a carteira **antes** de pedir o
número ao fornecedor e estornamos se ele falhar. O inverso deixaria a porta
aberta para entregar número sem cobrar, e número entregue não volta.

**O estorno acontece uma vez só.** `Pedido.estornadoEm` é a trava: o update é
condicional, então o polling do cliente e o cron podem rodar ao mesmo tempo
sem creditar em dobro.

**O crédito só vem do webhook.** A página de sucesso não credita nada — o
cliente pode fechar o browser antes de voltar, e uma URL de retorno é
falsificável. `EventoStripe` garante idempotência, porque a Stripe reentrega
eventos.

**Reembolso na Stripe não debita automático.** O pagamento é marcado como
reembolsado e o ajuste da carteira fica para o admin: o cliente pode já ter
gastado o saldo, e um débito automático deixaria o saldo negativo.

## Estrutura

```
src/
  app/
    page.tsx               vitrine pública
    (publico)/             entrar, cadastrar, actions de auth
    (cliente)/app/         área do cliente
    (admin)/admin/         área do operador
    api/
      app/pedidos/[id]/    polling da tela de acompanhamento
      stripe/webhook/      única fonte de crédito na carteira
      cron/sincronizar/    rede de segurança do estorno
    proxy.ts               porta de entrada (sessão + papel)
  lib/
    carteira.ts            ledger: creditar, debitar, conferir
    pedidos.ts             compra, estorno e sincronização
    precos.ts              markup, regras e formatação
    stripe.ts              Checkout e processamento de webhook
    meusms.ts              cliente do fornecedor
    dominio.ts             servidores, operadoras, países, status
    auth.ts / guarda.ts    sessão e autorização
scripts/teste-saas.ts      teste do núcleo financeiro
prisma/schema.prisma
```

Autorização é refeita em toda página e action (`exigirUsuario`,
`exigirAdmin`), não só no `proxy.ts`: server actions são alcançáveis por POST
direto, e o JWT não reflete mudanças de papel ou bloqueio feitas depois que o
cookie foi emitido.

## Testes

```bash
npm run test:core
```

23 verificações sobre ledger, concorrência, cálculo de preço, precedência de
regras e os caminhos de recusa da compra. Não faz compra real no fornecedor.

## O que ainda falta para produção

- **Verificar com a sua adquirente/Stripe se a categoria é aceita.** Número
  virtual para verificação é alto risco; confirme antes de divulgar.
- Antifraude próprio: limite por conta nova, bloqueio de e-mail descartável,
  teto de recarga por dia.
- E-mail transacional: verificação de conta, recibo de recarga, aviso de
  código recebido.
- Recuperação de senha.
- Termos de uso e política de privacidade.
- Conciliação periódica entre o saldo no fornecedor e o passivo dos clientes
  (hoje o admin mostra os dois lado a lado, mas o alerta é manual).
