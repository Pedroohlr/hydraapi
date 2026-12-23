import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { Secao } from "@/components/admin/ui";
import { FormConfig } from "@/components/admin-form-config";
import { FormCustoProxy } from "@/components/admin-form-custo-proxy";
import { FormLimites } from "@/components/admin/form-limites";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { verificarEnv } from "@/lib/env";
import { emailConfigurado, provedorEmail } from "@/lib/email";
import { webshareConfigurado } from "@/lib/webshare";
import { stripeConfigurada } from "@/lib/stripe";
import { CHAVES_CONFIG, lerTodaConfig } from "@/lib/precos";
import { API_BASE, obterApiKey, mascararChave } from "@/lib/config";
import { PRODUTOS_COM_BACKEND, statusDosProdutos, type IdProduto } from "@/lib/produtos";
import { PRODUTOS_LOJA } from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";
import { listaDeEspera, saldoFornecedor } from "@/lib/metricas";
import { alterarStatusProduto } from "../actions";
import { CHAVES_LIMITES, PADROES_LIMITES } from "../constantes";

export const metadata = { title: "Configurações — Admin" };

const reais = (centavos: string | undefined, padrao: number) =>
  (Number(centavos ?? padrao) / 100).toFixed(2).replace(".", ",");

export default async function ConfigPage() {
  await exigirAdmin();

  const [config, chaveFornecedor, regraProxy, status, espera, fornecedor] = await Promise.all([
    lerTodaConfig(),
    obterApiKey(),
    prisma.precoServico.findFirst({ where: { tipo: "PROXY", produto: "residential", servidor: null } }),
    statusDosProdutos(),
    listaDeEspera(),
    saldoFornecedor(),
  ]);

  const problemas = verificarEnv();
  const problemaDe = (v: string) => problemas.find((p) => p.variavel === v)?.problema;
  const stripeOk = stripeConfigurada();
  const webhookOk = Boolean(process.env.STRIPE_WEBHOOK_SECRET);
  const cronOk = Boolean(process.env.CRON_SECRET) && !problemaDe("CRON_SECRET");
  const smtpOk = emailConfigurado();
  const alertasOk = Boolean(
    process.env.ALERTA_WEBHOOK_URL || (process.env.ALERTA_TELEGRAM_BOT_TOKEN && process.env.ALERTA_TELEGRAM_CHAT_ID),
  );
  const limite = (chave: string) => config[chave] ?? PADROES_LIMITES[chave] ?? "";

  return (
    <div className="space-y-8">
      <Cabecalho titulo="Configurações" descricao="Produtos à venda, preço padrão, limites antifraude e integrações." />

      {problemas.length > 0 && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Variáveis de ambiente com problema</Alert.Title>
            <Alert.Description>
              <ul className="list-disc list-inside">
                {problemas.map((p) => (
                  <li key={p.variavel + p.problema}>
                    <code className="mono text-xs">{p.variavel}</code>: {p.problema}
                  </li>
                ))}
              </ul>
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <Secao titulo="Produtos da loja" descricao="Só produtos com venda implementada podem ser ativados. Toda mudança vai para a auditoria.">
        <Card className="p-4 divide-y divide-separator">
          {PRODUTOS_LOJA.map((p) => {
            const id = p.id as IdProduto;
            const ativo = status[id] === "ativo";
            const temBackend = PRODUTOS_COM_BACKEND.includes(id);
            return (
              <div key={id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Icon icon={p.icone} className="size-5 text-muted shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium flex items-center gap-2">
                    {p.rotulo}
                    <Chip size="sm" variant="soft" color={ativo ? "success" : "default"}>
                      {ativo ? "à venda" : "em breve"}
                    </Chip>
                  </p>
                  <p className="text-muted text-xs">
                    {espera[id] ? `${espera[id]} pessoa(s) na lista de espera · ` : ""}
                    {temBackend ? p.resumo : "Venda ainda não implementada — fica travado em “em breve”."}
                  </p>
                </div>
                {temBackend ? (
                  <BotaoAcao
                    acao={alterarStatusProduto.bind(null, id, ativo ? "em_breve" : "ativo")}
                    rotulo={ativo ? "Marcar em breve" : "Ativar na loja"}
                    icone={ativo ? "lucide:eye-off" : "lucide:eye"}
                    titulo={ativo ? `Tirar ${p.rotulo} da loja?` : `Ativar ${p.rotulo} na loja?`}
                    texto={
                      ativo
                        ? "Novas compras deste produto ficam bloqueadas na hora (painel e API). Pedidos em andamento não são afetados."
                        : "O produto passa a aparecer e a ser vendido para todos os clientes imediatamente."
                    }
                    confirmar={ativo ? "Marcar em breve" : "Ativar"}
                    perigoso={ativo}
                    variante={ativo ? "secondary" : "primary"}
                  />
                ) : (
                  <Chip size="sm" variant="soft">
                    <Icon icon="lucide:shield" className="size-3" aria-hidden /> travado
                  </Chip>
                )}
              </div>
            );
          })}
        </Card>
      </Secao>

      <div className="grid lg:grid-cols-2 gap-6">
        <Secao titulo="Loja e preços" descricao="O markup padrão vale para todo serviço sem regra própria em Preços.">
          <Card className="p-4 sm:p-6">
            <FormConfig
              nomeLoja={config[CHAVES_CONFIG.nomeLoja] ?? "Hydra"}
              markupPadrao={config[CHAVES_CONFIG.markupPadraoPct] ?? "60"}
              recargaMinima={reais(config[CHAVES_CONFIG.recargaMinimaCentavos], 1000)}
              recargaMaxima={reais(config[CHAVES_CONFIG.recargaMaximaCentavos], 500000)}
            />
          </Card>
        </Secao>

        <Secao titulo="Limites e antifraude" descricao="Aplicados na compra e na recarga. Valem para painel e API.">
          <Card className="p-4 sm:p-6">
            <FormLimites
              valores={{
                limiteNumerosAtivos: limite(CHAVES_LIMITES.limiteNumerosAtivos),
                limiteComprasDia: limite(CHAVES_LIMITES.limiteComprasDia),
                limiteRecargaDia: reais(limite(CHAVES_LIMITES.limiteRecargaDiaCentavos), 200000),
                limiteRecargaDiaContaNova: reais(limite(CHAVES_LIMITES.limiteRecargaDiaContaNovaCentavos), 30000),
                diasContaNova: limite(CHAVES_LIMITES.diasContaNova),
              }}
            />
          </Card>
        </Secao>
      </div>

      <Secao titulo="Integrações" descricao="Segredos ficam só em variáveis de ambiente; aqui você vê o estado de cada uma.">
        <Card className="p-4 sm:p-6 space-y-4">
          <LinhaStatus
            ok={Boolean(chaveFornecedor)}
            titulo="Fornecedor de números"
            detalhe={
              chaveFornecedor
                ? `${mascararChave(chaveFornecedor)} · origem: variável de ambiente (MEUSMS_API_KEY) · ${API_BASE}`
                : "Defina MEUSMS_API_KEY no ambiente."
            }
            extra={
              fornecedor.ok
                ? `Saldo: ${formatarCentavos(fornecedor.centavos)}${fornecedor.cache ? " (cache do cron)" : ""}`
                : fornecedor.erro
            }
          />
          <LinhaStatus
            ok={stripeOk && !problemaDe("STRIPE_SECRET_KEY")}
            titulo="Stripe — cobrança"
            detalhe={
              !stripeOk
                ? "Defina STRIPE_SECRET_KEY no ambiente para liberar recargas."
                : (problemaDe("STRIPE_SECRET_KEY") ?? "STRIPE_SECRET_KEY configurada. Checkout hospedado ativo.")
            }
          />
          <LinhaStatus
            ok={webhookOk}
            titulo="Stripe — webhook"
            detalhe={webhookOk ? "STRIPE_WEBHOOK_SECRET configurada." : "Sem isso, o pagamento acontece mas o saldo não é creditado."}
            extra={`Endpoint: ${process.env.APP_URL ?? ""}/api/stripe/webhook`}
          />
          <LinhaStatus
            ok={cronOk}
            titulo="Cron de sincronização"
            detalhe={cronOk ? "CRON_SECRET configurada." : (problemaDe("CRON_SECRET") ?? "Sem isso, pedido abandonado não é devolvido ao cliente.")}
            extra="Chame /api/cron/sincronizar a cada 1 minuto"
          />
          <LinhaStatus
            ok={smtpOk}
            titulo="E-mail transacional"
            detalhe={
              smtpOk
                ? provedorEmail() === "resend"
                  ? "Resend configurado (RESEND_API_KEY). Modelos, testes e histórico em E-mails."
                  : `SMTP configurado (${process.env.SMTP_HOST}).`
                : "Sem RESEND_API_KEY, e-mails de verificação, recuperação de senha e avisos não são enviados (só aparecem no log)."
            }
          />
          <LinhaStatus
            ok={alertasOk}
            titulo="Alertas operacionais"
            detalhe={
              alertasOk
                ? process.env.ALERTA_WEBHOOK_URL
                  ? "ALERTA_WEBHOOK_URL configurada (Discord/Slack)."
                  : "Telegram configurado."
                : "Defina ALERTA_WEBHOOK_URL ou ALERTA_TELEGRAM_BOT_TOKEN + ALERTA_TELEGRAM_CHAT_ID para receber alertas."
            }
          />
          <LinhaStatus
            ok={webshareConfigurado()}
            titulo="Fornecedor de proxy"
            detalhe={webshareConfigurado() ? "WEBSHARE_API_KEY configurada." : "Opcional enquanto proxies estiverem em breve."}
            opcional
          />
        </Card>
      </Secao>

      <Secao titulo="Proxy residencial" descricao="Custo por GB do plano contratado; o markup padrão é aplicado em cima.">
        <Card className="p-4 sm:p-6 max-w-2xl">
          <FormCustoProxy
            custoAtual={
              regraProxy?.custoManualCentavos != null
                ? (regraProxy.custoManualCentavos / 100).toFixed(2).replace(".", ",")
                : ""
            }
          />
        </Card>
      </Secao>

      <Secao titulo="Para ativar as recargas">
        <Card className="p-4 sm:p-6 max-w-2xl">
          <ol className="text-muted text-sm space-y-2 list-decimal list-inside">
            <li>
              No dashboard da Stripe, copie a chave secreta para <code className="mono text-xs">STRIPE_SECRET_KEY</code>.
            </li>
            <li>Em Formas de pagamento, habilite Pix e cartões.</li>
            <li>
              Crie o webhook apontando para{" "}
              <code className="mono text-xs">{process.env.APP_URL ?? "https://seu-dominio"}/api/stripe/webhook</code>{" "}
              com os eventos de checkout, reembolso e disputa.
            </li>
            <li>
              Ponha o segredo do webhook em <code className="mono text-xs">STRIPE_WEBHOOK_SECRET</code> e reinicie o app.
            </li>
          </ol>
        </Card>
      </Secao>
    </div>
  );
}

function LinhaStatus({
  ok,
  titulo,
  detalhe,
  extra,
  opcional = false,
}: {
  ok: boolean;
  titulo: string;
  detalhe: string;
  extra?: string;
  opcional?: boolean;
}) {
  const cor = ok ? "success" : opcional ? "default" : "warning";
  return (
    <div className="flex items-start gap-3">
      <Icon
        icon={ok ? "lucide:circle-check" : "lucide:circle-alert"}
        className={`size-5 shrink-0 mt-0.5 ${ok ? "text-success" : opcional ? "text-muted" : "text-warning"}`}
        aria-hidden
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{titulo}</p>
          <Chip size="sm" variant="soft" color={cor}>
            {ok ? "ok" : opcional ? "opcional" : "pendente"}
          </Chip>
        </div>
        <p className="text-muted text-xs break-all">{detalhe}</p>
        {extra && <p className="text-muted text-xs mono break-all">{extra}</p>}
      </div>
    </div>
  );
}
