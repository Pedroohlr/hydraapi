import type { Metadata } from "next";
import NextLink from "next/link";
import { Cabecalho } from "@/components/marketing/cabecalho";
import { Rodape } from "@/components/marketing/rodape";
import { CapturaUtm } from "@/components/marketing/captura-utm";
import { Icone, type NomeIcone } from "@/components/marketing/icone";
import { LogoServico } from "@/components/marketing/logo-servico";
import { Faq, JsonLd, faqJsonLd } from "@/components/marketing/faq";
import { PAGINAS_SERVICO, type PerguntaFaq } from "@/components/marketing/servicos";
import { MARCA, contatoEmail, obterVitrine, urlAbsoluta } from "@/components/marketing/dados";
import { urlApi } from "@/components/marketing/site";
import { formatarCentavos } from "@/lib/formato";
import { nomeServico } from "@/lib/dominio";

// ISR: a vitrine é refeita no máximo a cada 5 min (o catálogo em si tem cache
// próprio de 5 min em `obterVitrine`). Sem force-dynamic: a landing sai do
// cache, rápida, e não chama o fornecedor a cada visita.
export const revalidate = 300;

const DESCRICAO =
  "Números virtuais para receber SMS de verificação de WhatsApp, Telegram, Google e muitos outros serviços. Código em segundos, reembolso automático se não chegar e API para desenvolvedores.";

export const metadata: Metadata = {
  title: { absolute: "Hydra — números virtuais para receber SMS de verificação" },
  description: DESCRICAO,
  alternates: { canonical: "/" },
  openGraph: {
    url: "/",
    title: "Hydra — receba SMS de verificação sem expor seu número",
    description: DESCRICAO,
  },
};

const PASSOS: { icone: NomeIcone; titulo: string; texto: string }[] = [
  {
    icone: "wallet",
    titulo: "Adicione saldo",
    texto: "Crie sua conta e recarregue por Pix ou cartão. O saldo fica na sua carteira, sem mensalidade.",
  },
  {
    icone: "smartphone",
    titulo: "Escolha o serviço",
    texto: "Selecione o app ou site que vai enviar o código. Você vê o preço final antes de confirmar.",
  },
  {
    icone: "message-square-dot",
    titulo: "Receba o código",
    texto: "Use o número na verificação. O SMS aparece no painel em tempo real, pronto para copiar.",
  },
];

const DIFERENCIAIS: { icone: NomeIcone; titulo: string; texto: string }[] = [
  {
    icone: "eye-off",
    titulo: "Seu número fica com você",
    texto: "Separe cadastros de trabalho, testes e projetos do seu celular pessoal.",
  },
  {
    icone: "zap",
    titulo: "Código em tempo real",
    texto: "O painel acompanha o número sozinho e mostra o SMS assim que ele chega.",
  },
  {
    icone: "undo-2",
    titulo: "Reembolso automático",
    texto: "Sem código dentro do prazo, o valor volta para o seu saldo — sem abrir chamado.",
  },
  {
    icone: "code",
    titulo: "API para desenvolvedores",
    texto: "Compre números e leia códigos direto do seu sistema, com chave própria e limites claros.",
  },
];

const FAQ: PerguntaFaq[] = [
  {
    pergunta: "O que é um número virtual para SMS?",
    resposta:
      "É um número de telefone temporário que recebe mensagens de texto pela internet. Você usa esse número na verificação de um app ou site e o código aparece no seu painel da Hydra.",
  },
  {
    pergunta: "Quando eu pago?",
    resposta:
      "Ao comprar, o valor do número é reservado do seu saldo. Se o código chegar, a compra é concluída. Se nenhum SMS chegar dentro do prazo, o pedido é cancelado e o valor volta automaticamente para o seu saldo.",
  },
  {
    pergunta: "Quanto tempo o número fica disponível?",
    resposta:
      "Cada número fica reservado para você por cerca de 20 minutos — tempo suficiente para receber o código de verificação. Ele não é uma linha permanente.",
  },
  {
    pergunta: "Como adiciono saldo?",
    resposta:
      "Pelo painel, com Pix ou cartão. O pagamento é processado com segurança e o saldo entra assim que a confirmação chega, normalmente em segundos.",
  },
  {
    pergunta: "Quais serviços são suportados?",
    resposta:
      "WhatsApp, Telegram, Google, Instagram, Facebook, TikTok, iFood, Uber, Mercado Livre, Shopee, Discord, Microsoft e muitos outros. A lista completa, com preço e disponibilidade, aparece no painel.",
  },
  {
    pergunta: "Os números são do Brasil?",
    resposta:
      "Há números do Brasil para a maioria dos serviços e, em vários deles, também de outros países. O painel mostra as opções disponíveis antes da compra.",
  },
  {
    pergunta: "Posso receber o código por ligação ou WhatsApp?",
    resposta:
      "Não. Os números recebem apenas SMS. Na tela de verificação do serviço, escolha sempre a opção de envio por SMS.",
  },
  {
    pergunta: "Tem API?",
    resposta:
      "Sim. Com uma chave de API você compra números, consulta o status e lê os códigos a partir do seu sistema. A documentação completa, com exemplos, está em /docs.",
  },
  {
    pergunta: "Posso usar para qualquer finalidade?",
    resposta:
      "Não. Os números devem ser usados apenas para verificar contas que são suas, respeitando os termos de cada serviço. Uso para fraude ou para se passar por outra pessoa é proibido e leva ao bloqueio da conta.",
  },
  {
    pergunta: "Como falo com o suporte?",
    resposta:
      "Clientes abrem chamados direto pelo painel, em Suporte. A equipe responde por lá e você é avisado quando houver resposta.",
  },
];

const EM_BREVE: { icone: NomeIcone; titulo: string; texto: string }[] = [
  {
    icone: "network",
    titulo: "Proxies",
    texto: "Proxies residenciais e de datacenter, no mesmo saldo e na mesma API.",
  },
  {
    icone: "mail",
    titulo: "E-mail temporário",
    texto: "Caixas de entrada descartáveis para testes e cadastros.",
  },
];

export default async function Landing() {
  const vitrine = await obterVitrine();
  const destaques = vitrine?.slice(0, 12) ?? [];
  const email = contatoEmail();

  const precos = vitrine?.map((i) => i.vendaCentavos) ?? [];
  const minimo = precos.length ? Math.min(...precos) : null;

  const organizacao = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": urlAbsoluta("/#organizacao"),
    name: MARCA,
    url: urlAbsoluta("/"),
    logo: urlAbsoluta("/logo-icone.svg"),
    ...(email
      ? { contactPoint: { "@type": "ContactPoint", email, contactType: "customer support", availableLanguage: "pt-BR" } }
      : {}),
  };
  const site = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": urlAbsoluta("/#site"),
    name: MARCA,
    url: urlAbsoluta("/"),
    inLanguage: "pt-BR",
    publisher: { "@id": urlAbsoluta("/#organizacao") },
  };
  const produto =
    vitrine && precos.length
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: "Número virtual para receber SMS de verificação",
          description: DESCRICAO,
          brand: { "@type": "Brand", name: MARCA },
          image: urlAbsoluta("/opengraph-image"),
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "BRL",
            lowPrice: (Math.min(...precos) / 100).toFixed(2),
            highPrice: (Math.max(...precos) / 100).toFixed(2),
            offerCount: precos.length,
            availability: "https://schema.org/InStock",
          },
        }
      : null;

  return (
    <>
      <CapturaUtm />
      <JsonLd dados={organizacao} />
      <JsonLd dados={site} />
      {produto && <JsonLd dados={produto} />}
      <JsonLd dados={faqJsonLd(FAQ)} />

      <Cabecalho />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-40 h-[480px] bg-[radial-gradient(ellipse_at_center,color-mix(in_oklch,var(--accent)_22%,transparent),transparent_65%)]"
          />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 sm:pt-24 sm:pb-28 text-center space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
              <Icone nome="shield-check" className="size-3.5 text-accent" />
              Sem código, sem cobrança
            </p>

            <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight max-w-3xl mx-auto text-balance">
              Números virtuais para receber SMS de verificação.{" "}
              <span className="text-accent">Só paga se o código chegar.</span>
            </h1>

            <p className="text-muted text-lg max-w-2xl mx-auto text-pretty">
              Verifique WhatsApp, Telegram, Google e muitos outros serviços sem expor o seu número
              pessoal. O código aparece no painel em segundos — e, se não chegar, o valor volta
              sozinho para o seu saldo.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <NextLink href="/cadastrar" className="button button--primary button--lg">
                Criar conta grátis
                <Icone nome="arrow-right" className="size-4" />
              </NextLink>
              <NextLink href="#precos" className="button button--secondary button--lg">
                Ver preços
              </NextLink>
            </div>

            <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted pt-2">
              {["Pix ou cartão", "Sem mensalidade", "Reembolso automático", "API REST"].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Icone nome="check" className="size-4 text-accent" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Como funciona */}
        <section id="como-funciona" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="text-center space-y-2 mb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Como funciona</h2>
            <p className="text-muted">Três passos, menos de um minuto.</p>
          </div>
          <ol className="grid gap-4 md:grid-cols-3">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <span className="size-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                    <Icone nome={p.icone} className="size-5" />
                  </span>
                  <span className="text-muted text-sm mono">Passo {i + 1}</span>
                </div>
                <h3 className="font-semibold text-lg">{p.titulo}</h3>
                <p className="text-muted text-sm leading-relaxed">{p.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Preços */}
        <section id="precos" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="text-center space-y-2 mb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Preços</h2>
            <p className="text-muted">
              {minimo !== null
                ? `A partir de ${formatarCentavos(minimo)} por número. O valor final aparece antes de você confirmar.`
                : "O valor final de cada número aparece no painel antes de você confirmar."}
            </p>
          </div>

          {destaques.length > 0 ? (
            <>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {destaques.map((item) => {
                  const pagina = PAGINAS_SERVICO.find((p) => p.produto === item.produto);
                  const conteudo = (
                    <>
                      <span className="size-10 rounded-xl bg-surface-secondary flex items-center justify-center shrink-0">
                        <LogoServico produto={item.produto} className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium truncate">{nomeServico(item.produto)}</span>
                        <span className="block text-muted text-xs">a partir de</span>
                      </span>
                      <span className="mono text-base font-semibold shrink-0">
                        {formatarCentavos(item.vendaCentavos)}
                      </span>
                    </>
                  );
                  return (
                    <li key={item.produto}>
                      {pagina ? (
                        <NextLink
                          href={`/numero-virtual/${pagina.slug}`}
                          className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 hover:bg-surface-secondary transition-colors"
                        >
                          {conteudo}
                        </NextLink>
                      ) : (
                        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4">
                          {conteudo}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-muted text-xs text-center mt-4">
                Preços atualizados a cada poucos minutos. Mais serviços e países disponíveis no painel.
              </p>
            </>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
              <p className="font-medium">Preços indisponíveis no momento — entre para ver.</p>
              <p className="text-muted text-sm">
                Estamos atualizando o catálogo. No painel você vê o preço e a disponibilidade de cada
                serviço em tempo real.
              </p>
              <NextLink href="/entrar" className="button button--secondary">
                Entrar no painel
              </NextLink>
            </div>
          )}
        </section>

        {/* Garantia */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="rounded-3xl border border-accent/30 bg-accent/5 p-8 sm:p-12 grid gap-8 md:grid-cols-[auto_1fr] items-center">
            <span className="size-16 rounded-2xl bg-accent text-accent-foreground flex items-center justify-center">
              <Icone nome="shield-check" className="size-8" />
            </span>
            <div className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight">Garantia de reembolso automático</h2>
              <p className="text-muted leading-relaxed max-w-3xl">
                Quando você compra um número, o valor fica reservado. Se o código chegar, a compra é
                concluída. Se não chegar dentro do prazo — ou se você cancelar antes — o valor volta
                integralmente para o seu saldo, automaticamente. Sem formulário, sem esperar resposta
                do suporte.
              </p>
            </div>
          </div>
        </section>

        {/* Diferenciais */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <h2 className="sr-only">Por que usar a Hydra</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DIFERENCIAIS.map((d) => (
              <li key={d.titulo} className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <Icone nome={d.icone} className="size-6 text-accent" />
                <h3 className="font-semibold">{d.titulo}</h3>
                <p className="text-muted text-sm leading-relaxed">{d.texto}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* API */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="grid gap-8 lg:grid-cols-2 items-center">
            <div className="space-y-4">
              <p className="inline-flex items-center gap-2 text-sm text-accent">
                <Icone nome="terminal" className="size-4" />
                Para desenvolvedores
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Automatize verificações pela API
              </h2>
              <p className="text-muted leading-relaxed">
                Uma API REST simples, com chave própria, respostas em JSON, idempotência na compra e
                códigos de erro documentados. Ideal para testes automatizados, QA de fluxos de cadastro
                e integrações internas.
              </p>
              <NextLink href="/docs" className="button button--secondary">
                <Icone nome="book-open" className="size-4" />
                Ler a documentação
              </NextLink>
            </div>
            <pre className="rounded-2xl border border-border bg-surface p-5 text-xs sm:text-sm overflow-x-auto mono leading-relaxed">
              <code>{`curl -X POST ${urlApi()}/numeros \\
  -H "X-Api-Key: SUA_CHAVE" \\
  -H "Content-Type: application/json" \\
  -d '{"produto": "whatsapp", "servidor": 1}'`}</code>
            </pre>
          </div>
        </section>

        {/* Serviços populares */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="text-center space-y-2 mb-8">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Serviços mais procurados</h2>
            <p className="text-muted">Guias com passo a passo e dicas para cada serviço.</p>
          </div>
          <ul className="flex flex-wrap justify-center gap-2">
            {PAGINAS_SERVICO.map((p) => (
              <li key={p.slug}>
                <NextLink
                  href={`/numero-virtual/${p.slug}`}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm hover:bg-surface-secondary transition-colors"
                >
                  <LogoServico produto={p.produto} className="size-4" />
                  {p.nome}
                </NextLink>
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 max-w-3xl mx-auto px-4 sm:px-6 pb-20">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center mb-8">
            Perguntas frequentes
          </h2>
          <Faq itens={FAQ} />
        </section>

        {/* Em breve */}
        <section aria-labelledby="em-breve" className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
          <div className="rounded-3xl border border-dashed border-border p-8 sm:p-10 space-y-6">
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wider text-muted">Em breve</p>
              <h2 id="em-breve" className="text-xl font-semibold">
                Novos produtos no mesmo saldo
              </h2>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {EM_BREVE.map((e) => (
                <li key={e.titulo} className="flex gap-3">
                  <Icone nome={e.icone} className="size-5 text-muted shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-medium">{e.titulo}</h3>
                    <p className="text-muted text-sm">{e.texto}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA final */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-24 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            Pronto para receber seu primeiro código?
          </h2>
          <p className="text-muted">Crie a conta em segundos. Você só paga pelos códigos que receber.</p>
          <NextLink href="/cadastrar" className="button button--primary button--lg">
            Criar conta grátis
          </NextLink>
        </section>
      </main>

      <Rodape />
    </>
  );
}
