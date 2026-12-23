# Deploy em produção (Easypanel)

Passo a passo para colocar o Hydra no ar num servidor com
[Easypanel](https://easypanel.io): app buildado a partir do `Dockerfile` do
repositório, Postgres gerenciado pelo próprio Easypanel, HTTPS automático,
cron a cada minuto e webhook da Stripe.

> Resumo da arquitetura: **1 container** (Next.js standalone, porta 3000) +
> **1 Postgres**. Ao subir, o container roda `prisma migrate deploy` e depois
> `node server.js`. Um agendador externo chama `/api/cron/sincronizar` a cada
> 60 s. O saldo do cliente só entra pelo webhook da Stripe.

---

## 1. Pré-requisitos

- Servidor com Easypanel instalado (2 vCPU / 2 GB RAM é suficiente para
  começar; o build do Next usa ~1,5 GB).
- Repositório no GitHub com acesso concedido ao Easypanel
  (Settings → GitHub → conectar conta/organização).
- Domínio com acesso ao DNS.
- Conta Stripe com Pix/cartão habilitados e a chave secreta (`sk_live_...`).
- Chave do fornecedor de SMS (`MEUSMS_API_KEY`) com saldo.
- Conta na [Resend](https://resend.com) com o domínio verificado (e-mails
  transacionais).

## 2. Criar o projeto e o Postgres

1. No Easypanel: **Create project** → nome `hydra`.
2. Dentro do projeto: **+ Service → Postgres**.
   - Nome do serviço: `db` · imagem `postgres:16` · defina uma senha forte.
   - Depois de criado, abra o serviço e copie a **Internal Connection URL**,
     algo como `postgres://postgres:SENHA@hydra_db:5432/hydra`.
3. Monte a `DATABASE_URL` a partir dela, acrescentando `?schema=public`:

   ```
   postgresql://postgres:SENHA@hydra_db:5432/hydra?schema=public
   ```

   Use sempre o **host interno** (`<projeto>_<serviço>`). Não exponha a porta do
   Postgres publicamente.

## 3. Criar o app a partir do GitHub

1. **+ Service → App** → nome `app`.
2. **Source → GitHub**: escolha o repositório e o branch (`main`).
3. **Build → Dockerfile** (caminho `Dockerfile`, contexto `/`).
4. **Build arguments** (aba Build ou "Build Args"):

   | Build arg | Valor |
   | --- | --- |
   | `APP_URL` | `https://seu-dominio.com.br` |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | site key do Turnstile (se usar) |
   | `API_URL` | `https://api.seu-dominio.com.br/v1` (se usar o subdomínio da API) |
   | `APP_VERSION` | opcional, ex.: `1.0.0` (aparece em `/api/health`) |

   Por que build args: `APP_URL` entra no HTML pré-renderizado (canonical,
   Open Graph) e variáveis `NEXT_PUBLIC_*` são embutidas no JavaScript no
   momento do build. Banco e segredos **não** são necessários no build.

5. **Environment** (variáveis de runtime) — veja a seção 4.
6. **Domains**: porta do container **3000**.
7. **Deploy**. O primeiro build leva de 3 a 6 minutos.

O `Dockerfile` já define `HEALTHCHECK` em `/api/health`; o Easypanel/Docker
reinicia o container se ele parar de responder.

## 4. Variáveis de ambiente

Cadastre em **app → Environment**. As marcadas com ✅ são obrigatórias: sem
elas o container **não sobe** (o boot valida e imprime a lista do que falta
no log).

| Variável | Obrig. | Para quê |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Postgres interno do Easypanel (seção 2) |
| `APP_URL` | ✅ | URL pública com https, sem barra final. Links de e-mail, retorno do checkout, sitemap |
| `JWT_SECRET` | ✅ | Assina a sessão. ≥ 32 caracteres. Trocar desloga todo mundo |
| `CRON_SECRET` | ✅ | Protege o cron. ≥ 16 caracteres |
| `MEUSMS_API_KEY` | ✅ | Chave do fornecedor de SMS |
| `MEUSMS_API_BASE` | | Padrão `https://meusms.com/api/v1` |
| `STRIPE_SECRET_KEY` | ✅* | `sk_live_...`. Sem ela não há recarga |
| `STRIPE_WEBHOOK_SECRET` | ✅* | `whsec_...` do endpoint (seção 7). Obrigatória se a Stripe estiver ligada |
| `STRIPE_MODO` | | `teste` permite `sk_test_` em produção (homologação). Em produção real, deixe vazio |
| `RESEND_API_KEY` | ✅** | Chave da Resend (`re_...`). Sem ela, nenhum e-mail sai (o link vai para o log). Ver seção 5.1 |
| `EMAIL_REMETENTE` | | `Hydra <nao-responda@hydrapi.store>` — domínio verificado na Resend |
| `EMAIL_SUPORTE_ADMIN` | | Recebe aviso de ticket novo (vários: separados por vírgula) |
| `EMAIL_ALERTAS` | | Alertas críticos, disputas e resumo diário das 8h. Padrão: `EMAIL_SUPORTE_ADMIN` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_SECURE` | | Alternativa à Resend (só se `RESEND_API_KEY` estiver vazia) |
| `API_URL` | | `https://api.seu-dominio/v1` — subdomínio da API (**também como build arg**). Ver seção 5 |
| `EMPRESA_RAZAO_SOCIAL` / `EMPRESA_DOCUMENTO` / `EMPRESA_ENDERECO` | | Identificação da empresa no rodapé, nos e-mails e nas páginas legais |
| `CONTATO_EMAIL` | | E-mail público no rodapé do site |
| `TURNSTILE_SECRET_KEY` | | Cloudflare Turnstile no cadastro/login (liga junto com a site key) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | | Site key do Turnstile — **também como build arg** |
| `IP_HEADER` | | `cf-connecting-ip` se o domínio passar pelo Cloudflare (proxy laranja). Sem Cloudflare, deixe vazio (usa `x-forwarded-for` do Traefik) |
| `ALERTA_WEBHOOK_URL` | | Webhook do Discord/Slack para alertas (fornecedor fora, saldo baixo, cron parado, chargeback) |
| `ALERTA_TELEGRAM_BOT_TOKEN` / `ALERTA_TELEGRAM_CHAT_ID` | | Alertas no Telegram |
| `ALERTA_SALDO_FORNECEDOR_MIN_CENTAVOS` | | Piso de saldo no fornecedor para alertar. Padrão `20000` (R$ 200) |
| `LOG_DEBUG` | | `1` liga logs debug |
| `PULAR_MIGRATE` | | `1` sobe sem rodar migrations (emergência) |
| `PULAR_VALIDACAO_ENV` | | `1` ignora a validação de env no boot (emergência) |

\*\* Não derruba o boot, mas sem e-mail não há confirmação de cadastro nem recuperação de senha.

Não defina `PORT`/`HOSTNAME`: a imagem já usa `3000` e `0.0.0.0`.
`ADMIN_EMAIL`/`ADMIN_NOME`/`ADMIN_SENHA` **não** precisam ficar no app — são
usadas só no comando da seção 6.

Gerar segredos:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 5. Domínio e HTTPS

1. No DNS do domínio, crie um registro **A** apontando para o IP do servidor
   (e `www` como CNAME, se quiser).
2. Em **app → Domains → Add domain**: `seu-dominio.com.br`, porta `3000`,
   **HTTPS ligado**. O Easypanel emite o certificado Let's Encrypt sozinho.
3. Se usar Cloudflare com proxy (nuvem laranja): SSL/TLS em **Full (strict)**
   e `IP_HEADER=cf-connecting-ip`.
4. Confira que `APP_URL` (env **e** build arg) é exatamente esse domínio, com
   `https://`.
5. **Subdomínio da API** (opcional): registro `CNAME api → seu-dominio`, adicione
   `api.seu-dominio` no mesmo app (porta 3000, HTTPS) e defina
   `API_URL=https://api.seu-dominio/v1` no env **e** no build arg. As rotas
   ficam `https://api.seu-dominio/v1/saldo` etc.; a raiz do subdomínio leva à
   documentação e o site não aparece duplicado nele. `/api/v1/...` no domínio
   principal continua funcionando.

### 5.1 E-mail (Resend)

1. Crie a conta em [resend.com](https://resend.com) → **Domains → Add domain**
   → `seu-dominio` (região São Paulo, se disponível).
2. A Resend mostra 3–4 registros DNS (MX + TXT de SPF em `send.`, TXT de DKIM
   `resend._domainkey`). Crie todos no Cloudflare **como "DNS only"** e clique
   em **Verify**. Leva de minutos a algumas horas.
3. Recomendado: um registro DMARC — TXT `_dmarc` com
   `v=DMARC1; p=none; rua=mailto:voce@seu-dominio`.
4. **API Keys → Create** (permissão *Sending access*) → `RESEND_API_KEY`.
5. `EMAIL_REMETENTE=Hydra <nao-responda@seu-dominio>`.
6. Depois do deploy, em **/admin/emails** clique em **Teste** em qualquer modelo
   e confira a chegada (e a pasta de spam). Lá ficam a prévia dos 34 modelos,
   o histórico de envios com erros e o envio de campanhas.

Limites do plano grátis: 3.000 e-mails/mês e 100/dia; 2 requisições/s (o
sistema já espera e tenta de novo em caso de 429). Envio em massa (lista de
espera, campanhas) usa o endpoint de lote, 100 por chamada.

## 6. Criar o administrador

Não existe mais "primeiro cadastro vira admin". Depois do primeiro deploy
com sucesso, abra **app → Console** (terminal dentro do container) e rode:

```bash
node node_modules/tsx/dist/cli.mjs --conditions=react-server \
  scripts/criar-admin.ts voce@seu-dominio.com.br "Seu Nome"
```

- Sem `ADMIN_SENHA`, uma senha aleatória é impressa **uma única vez** — copie
  e troque em `/app/conta` depois de entrar.
- Para definir a senha: `ADMIN_SENHA='senha-forte' node node_modules/tsx/dist/cli.mjs --conditions=react-server scripts/criar-admin.ts voce@... "Nome"`.
- Se o e-mail já tiver conta, ela é promovida a admin (dono) sem mudar a senha.

A imagem já inclui `scripts/`, `tsx`, `esbuild`, `bcryptjs` e o Prisma Client
para isso funcionar sem acesso à rede.

Alternativa fora do container (máquina local com o repositório):

```bash
DATABASE_URL="postgresql://...produção..." \
  npx tsx --conditions=react-server scripts/criar-admin.ts voce@... "Nome"
```

(exige expor o Postgres temporariamente ou um túnel SSH — prefira o Console.)

## 7. Webhook da Stripe

1. Dashboard da Stripe → **Developers → Webhooks → Add endpoint**.
2. URL: `https://seu-dominio.com.br/api/stripe/webhook`
3. Eventos (selecione exatamente estes):
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `charge.refunded`
   - `charge.dispute.created`
   - `charge.dispute.updated`
   - `charge.dispute.closed`
4. Copie o **Signing secret** (`whsec_...`) para `STRIPE_WEBHOOK_SECRET` e
   faça redeploy (ou restart) do app.
5. Em **Settings → Payment methods**, habilite Pix e cartões. Em **Adaptive
   Pricing**, ative se quiser mostrar o preço na moeda do cliente.
6. Teste: faça uma recarga mínima real e confira em `/admin` que o saldo
   entrou; no dashboard da Stripe o evento deve aparecer com resposta `200`.

## 8. Cron a cada 1 minuto (obrigatório)

`GET /api/cron/sincronizar` com `Authorization: Bearer $CRON_SECRET`. É a rede
de segurança do reembolso: se o cliente fecha a aba antes do SMS chegar, é o
cron que expira o pedido e devolve o saldo. Também reconcilia pedidos presos
e dispara alertas. O último horário de execução aparece em `/api/health`
(`cron.ultimaExecucao`) e no painel admin.

**Opção A — Cron Job do Easypanel** (se disponível na sua versão): no
projeto, **+ Service → Cron Job** (ou a aba *Cron* do app), agenda
`* * * * *`, comando:

```bash
curl -fsS -m 50 -H "Authorization: Bearer $CRON_SECRET" https://seu-dominio.com.br/api/cron/sincronizar
```

(Defina `CRON_SECRET` nas variáveis desse serviço também.)

**Opção B — serviço com curl em loop** (funciona em qualquer versão):
**+ Service → App** → nome `cron` → **Source: Docker image**
`curlimages/curl:8.11.1`. Em **Environment**, `CRON_SECRET=<mesmo valor>`.
Em **Deploy → Command** (sobrescreve o entrypoint):

```sh
/bin/sh -c 'while true; do curl -fsS -m 50 -H "Authorization: Bearer $CRON_SECRET" http://hydra_app:3000/api/cron/sincronizar >/dev/null || echo "cron falhou $(date)"; sleep 60; done'
```

Use o host interno do app (`<projeto>_app:3000`) para não depender do DNS.
Sem domínio nem porta publicada para esse serviço.

**Opção C — externo**: cron-job.org, GitHub Actions agendado (mínimo 5 min,
não recomendado) ou crontab de outra máquina com o mesmo `curl`.

## 9. Backups do Postgres

- **Easypanel**: no serviço `db` → **Backups** → configure um destino S3
  (AWS S3, Cloudflare R2, Backblaze B2) e agendamento **diário** (retenção
  ≥ 14 dias). Rode um backup manual logo após o go-live.
- **Manual / extra** (no Console do serviço `db`):

  ```bash
  pg_dump -U postgres -d hydra -Fc -f /tmp/hydra-$(date +%F).dump
  ```

  Restaurar num banco vazio: `pg_restore -U postgres -d hydra --clean /tmp/arquivo.dump`.
- Teste uma restauração ao menos uma vez antes de precisar. O ledger
  (`Lancamento`) é a fonte da verdade do saldo dos clientes — perder o banco
  é perder dinheiro de cliente.

## 10. Checklist de go-live

- [ ] `https://seu-dominio.com.br/api/health` responde `200` com
      `"banco":{"ok":true}` e `cron.ok: true` depois de 2 minutos.
- [ ] Log do container mostra `aplicando migrations` sem erro e
      `app.boot` (nenhum `[env] Configuração inválida`).
- [ ] Admin criado (seção 6) e consegue entrar em `/admin`.
- [ ] `/admin/config`: todas as integrações verdes (fornecedor, Stripe,
      webhook, e-mail).
- [ ] Preços revisados em `/admin/precos` (markup padrão e regras dos
      serviços de destaque). A landing mostra a vitrine em até 5 min.
- [ ] Cadastro de cliente de teste → e-mail de verificação chega (checar spam
      e SPF/DKIM).
- [ ] Recarga real mínima com Pix e com cartão → saldo entra; recibo por e-mail.
- [ ] Compra de um número real → código chega; um pedido cancelado devolve o
      saldo; um pedido sem SMS expira e devolve sozinho (cron).
- [ ] Webhook: eventos com `200` no dashboard da Stripe.
- [ ] Alertas: `ALERTA_WEBHOOK_URL`/Telegram recebendo (ex.: derrube o cron
      por 15 min em homologação).
- [ ] Backup automático configurado e um backup manual feito.
- [ ] `https://seu-dominio.com.br/robots.txt` e `/sitemap.xml` com o domínio
      certo; enviar o sitemap no Google Search Console.
- [ ] Testar a landing no celular (menu, preços, FAQ) e o compartilhamento do
      link (imagem Open Graph) no WhatsApp.
- [ ] Saldo no fornecedor suficiente para o volume do primeiro dia.

## 11. Atualizações

Push no branch configurado → **Deploy** (ou ative auto-deploy no Easypanel).
O container novo aplica as migrations pendentes antes de subir. Migrations
devem ser sempre aditivas/compatíveis com a versão anterior, porque durante o
deploy as duas versões podem conviver por alguns segundos.

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, `prisma validate`,
confere que as migrations batem com o schema, roda `npm run test:core` e
builda a imagem Docker. Só faça deploy de commits com CI verde.

## 12. Troubleshooting

| Sintoma | Causa provável / solução |
| --- | --- |
| Container reinicia em loop, log `[env] Configuração inválida` | Falta variável obrigatória ou formato inválido (ex.: `APP_URL` sem https, `JWT_SECRET` curto). Corrija em Environment |
| `P1001: Can't reach database server` | `DATABASE_URL` com host externo/errado. Use o host interno `<projeto>_db` e confira a senha |
| Migration falha no boot (`P3009`/`P3018`) | Uma migration quebrou no meio. Veja o erro, corrija no banco e rode `node node_modules/prisma/build/index.js migrate resolve --rolled-back <nome>` no Console; depois redeploy. Em emergência, `PULAR_MIGRATE=1` |
| Cliente pagou e saldo não entrou | Webhook: URL errada, `STRIPE_WEBHOOK_SECRET` de outro endpoint/modo, ou evento não assinado. Veja o evento no dashboard da Stripe e reenvie |
| `/api/health` com `cron.ok: false` | O agendador parou ou o `CRON_SECRET` diverge (o cron recebe 401). Veja os logs do serviço `cron` |
| Pedidos ficam "aguardando" para sempre | Mesmo caso do cron acima |
| Landing mostra "Preços indisponíveis" | Fornecedor fora, `MEUSMS_API_KEY` inválida ou nenhuma regra ativa em `/admin/precos`. Após corrigir, a vitrine volta em até 5 min |
| Links de e-mail/canonical apontam para localhost | `APP_URL` faltando no env ou no build arg. Ajuste os dois e faça novo deploy |
| Turnstile não aparece | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` não foi passada como **build arg** |
| E-mails não chegam | Veja o erro em /admin/emails (histórico). Causas comuns: domínio não verificado na Resend, `EMAIL_REMETENTE` com outro domínio, `RESEND_API_KEY` errada, limite diário do plano |
| Rate limit pegando todo mundo junto | IP real não chega: atrás do Cloudflare use `IP_HEADER=cf-connecting-ip` |
| Build falha por memória | Aumente a RAM/swap do servidor (o `next build` precisa de ~1,5 GB) |

Logs: **app → Logs**. Cada linha é um JSON (`nivel`, `evento`, dados), fácil
de filtrar por `"nivel":"error"`.
