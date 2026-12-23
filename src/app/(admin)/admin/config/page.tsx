import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { FormConfig } from "@/components/admin-form-config";
import { FormCustoProxy } from "@/components/admin-form-custo-proxy";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { obterSaldo } from "@/lib/meusms";
import { webshareConfigurado } from "@/lib/webshare";
import { stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, formatarCentavos, lerTodaConfig } from "@/lib/precos";
import { API_BASE, obterApiKey, mascararChave } from "@/lib/config";

export default async function ConfigPage() {
  await exigirAdmin();

  const config = await lerTodaConfig();
  const chaveFornecedor = await obterApiKey();
  const regraProxy = await prisma.precoServico.findFirst({
    where: { tipo: "PROXY", produto: "residential", servidor: null },
  });
  const webshareOk = webshareConfigurado();

  let saldoFornecedor: string | null = null;
  let erroFornecedor: string | null = null;
  try {
    const saldo = await obterSaldo();
    saldoFornecedor = saldo.balance;
  } catch (e) {
    erroFornecedor = e instanceof Error ? e.message : "indisponível";
  }

  const stripeOk = stripeConfigurada();
  const webhookOk = Boolean(process.env.STRIPE_WEBHOOK_SECRET);
  const cronOk = Boolean(process.env.CRON_SECRET);

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Configurações"
        descricao="Preço padrão, limites de recarga e estado das integrações."
      />

      <Card className="p-6 space-y-4 max-w-2xl">
        <div>
          <p className="font-medium text-sm">Loja e preços</p>
          <p className="text-muted text-sm">
            O markup padrão vale para todo serviço sem regra própria em Preços.
          </p>
        </div>

        <FormConfig
          nomeLoja={config[CHAVES_CONFIG.nomeLoja] ?? "Hydra"}
          markupPadrao={config[CHAVES_CONFIG.markupPadraoPct] ?? "60"}
          recargaMinima={(
            Number(config[CHAVES_CONFIG.recargaMinimaCentavos] ?? 1000) / 100
          )
            .toFixed(2)
            .replace(".", ",")}
          recargaMaxima={(
            Number(config[CHAVES_CONFIG.recargaMaximaCentavos] ?? 500000) / 100
          )
            .toFixed(2)
            .replace(".", ",")}
        />
      </Card>

      <Card className="p-6 space-y-4 max-w-2xl">
        <div>
          <p className="font-medium text-sm">Proxy residencial</p>
          <p className="text-muted text-sm">
            Sem catálogo ao vivo como o do meusms — o custo por GB é o que você paga no seu plano
            do Webshare, configurado à mão. O markup padrão acima se aplica em cima dele.
          </p>
        </div>
        <FormCustoProxy
          custoAtual={
            regraProxy?.custoManualCentavos != null
              ? (regraProxy.custoManualCentavos / 100).toFixed(2).replace(".", ",")
              : ""
          }
        />
      </Card>

      <Card className="p-6 space-y-4 max-w-2xl">
        <p className="font-medium text-sm">Integrações</p>

        <LinhaStatus
          ok={Boolean(chaveFornecedor)}
          titulo="Fornecedor de números (meusms)"
          detalhe={
            chaveFornecedor
              ? `${mascararChave(chaveFornecedor)} · ${API_BASE}`
              : "Defina MEUSMS_API_KEY no ambiente."
          }
          extra={
            saldoFornecedor !== null
              ? `Saldo: ${formatarCentavos(Math.round(Number(saldoFornecedor) * 100))}`
              : erroFornecedor ?? undefined
          }
        />

        <LinhaStatus
          ok={webshareOk}
          titulo="Fornecedor de proxy (Webshare)"
          detalhe={
            webshareOk
              ? "WEBSHARE_API_KEY configurada."
              : "Defina WEBSHARE_API_KEY no ambiente para liberar a venda de proxy."
          }
        />

        <LinhaStatus
          ok={stripeOk}
          titulo="Stripe — cobrança"
          detalhe={
            stripeOk
              ? "STRIPE_SECRET_KEY configurada. Checkout hospedado ativo."
              : "Defina STRIPE_SECRET_KEY no ambiente para liberar recargas."
          }
        />

        <LinhaStatus
          ok={webhookOk}
          titulo="Stripe — webhook"
          detalhe={
            webhookOk
              ? "STRIPE_WEBHOOK_SECRET configurada."
              : "Sem isso, o pagamento acontece mas o saldo não é creditado."
          }
          extra="Endpoint: POST /api/stripe/webhook"
        />

        <LinhaStatus
          ok={cronOk}
          titulo="Cron de sincronização"
          detalhe={
            cronOk
              ? "CRON_SECRET configurada."
              : "Sem isso, pedido abandonado pode não devolver o valor ao cliente."
          }
          extra="Chame GET /api/cron/sincronizar a cada 1–2 minutos"
        />
      </Card>

      {!webhookOk && stripeOk && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Falta o webhook da Stripe</Alert.Title>
            <Alert.Description>
              O crédito na carteira só acontece pelo webhook — a página de retorno não credita
              nada, de propósito. Em desenvolvimento, rode{" "}
              <code className="mono text-xs">
                stripe listen --forward-to localhost:3000/api/stripe/webhook
              </code>{" "}
              e copie o segredo que ele imprime para STRIPE_WEBHOOK_SECRET.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Card className="p-6 space-y-3 max-w-2xl">
        <p className="font-medium text-sm">Para ativar as recargas</p>
        <ol className="text-muted text-sm space-y-2 list-decimal list-inside">
          <li>
            No dashboard da Stripe, copie a chave secreta e ponha em{" "}
            <code className="mono text-xs">STRIPE_SECRET_KEY</code>.
          </li>
          <li>
            Ligue o <strong>Adaptive Pricing</strong> em Configurações → Adaptive Pricing. É isso
            que faz o cliente ver o preço na moeda dele enquanto você recebe em real, sem risco de
            câmbio.
          </li>
          <li>
            Em Formas de pagamento, habilite Pix, cartões e carteiras. O Stripe Link já vem
            embutido no checkout.
          </li>
          <li>
            Crie o webhook apontando para{" "}
            <code className="mono text-xs">{process.env.APP_URL ?? "https://seu-dominio"}/api/stripe/webhook</code>{" "}
            com os eventos <code className="mono text-xs">checkout.session.completed</code>,{" "}
            <code className="mono text-xs">checkout.session.expired</code> e{" "}
            <code className="mono text-xs">charge.refunded</code>.
          </li>
          <li>
            Ponha o segredo do webhook em{" "}
            <code className="mono text-xs">STRIPE_WEBHOOK_SECRET</code> e reinicie o app.
          </li>
        </ol>
      </Card>
    </div>
  );
}

function LinhaStatus({
  ok,
  titulo,
  detalhe,
  extra,
}: {
  ok: boolean;
  titulo: string;
  detalhe: string;
  extra?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon
        icon={ok ? "lucide:circle-check" : "lucide:circle-alert"}
        className={`size-5 shrink-0 mt-0.5 ${ok ? "text-success" : "text-warning"}`}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">{titulo}</p>
          <Chip size="sm" variant="soft" color={ok ? "success" : "warning"}>
            {ok ? "ok" : "pendente"}
          </Chip>
        </div>
        <p className="text-muted text-xs break-all">{detalhe}</p>
        {extra && <p className="text-muted text-xs mono break-all">{extra}</p>}
      </div>
    </div>
  );
}
