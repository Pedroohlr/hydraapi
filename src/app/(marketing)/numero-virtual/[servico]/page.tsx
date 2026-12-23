import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { LogoServico } from "@/components/marketing/logo-servico";
import { Icone } from "@/components/marketing/icone";
import { Faq, JsonLd, faqJsonLd } from "@/components/marketing/faq";
import {
  PAGINAS_SERVICO,
  doServico,
  noServico,
  paginaServico,
  type PerguntaFaq,
} from "@/components/marketing/servicos";
import { MARCA, precoAPartirDe, urlAbsoluta } from "@/components/marketing/dados";
import { formatarCentavos } from "@/lib/formato";

// Preço "a partir de" refeito a cada 5 min (ISR); slugs fora da lista = 404.
export const revalidate = 300;
export const dynamicParams = false;

export function generateStaticParams() {
  return PAGINAS_SERVICO.map((p) => ({ servico: p.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/numero-virtual/[servico]">): Promise<Metadata> {
  const { servico } = await params;
  const pagina = paginaServico(servico);
  if (!pagina) return {};
  const caminho = `/numero-virtual/${pagina.slug}`;
  return {
    title: pagina.titulo,
    description: pagina.descricao,
    alternates: { canonical: caminho },
    openGraph: { url: caminho, title: `${pagina.titulo} | ${MARCA}`, description: pagina.descricao },
    twitter: { title: `${pagina.titulo} | ${MARCA}`, description: pagina.descricao },
  };
}

/** Perguntas comuns a todos os serviços, depois das específicas. */
const FAQ_GERAL: PerguntaFaq[] = [
  {
    pergunta: "Quando o valor é cobrado?",
    resposta:
      "O valor fica reservado na compra e só é cobrado se o código chegar. Sem SMS dentro do prazo, ele volta automaticamente para o seu saldo.",
  },
  {
    pergunta: "Como adiciono saldo?",
    resposta: "No painel, por Pix ou cartão. O saldo entra assim que o pagamento é confirmado.",
  },
];

export default async function PaginaNumeroServico({
  params,
}: PageProps<"/numero-virtual/[servico]">) {
  const { servico } = await params;
  const pagina = paginaServico(servico);
  if (!pagina) notFound();

  const preco = await precoAPartirDe(pagina.produto);
  const faq = [...pagina.faq, ...FAQ_GERAL];
  const url = urlAbsoluta(`/numero-virtual/${pagina.slug}`);
  const outros = PAGINAS_SERVICO.filter((p) => p.slug !== pagina.slug).slice(0, 6);

  const produtoLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: pagina.titulo,
    description: pagina.descricao,
    brand: { "@type": "Brand", name: MARCA },
    url,
    image: urlAbsoluta("/opengraph-image"),
    ...(preco !== null
      ? {
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "BRL",
            lowPrice: (preco / 100).toFixed(2),
            offerCount: 1,
            availability: "https://schema.org/InStock",
            url,
          },
        }
      : {}),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: urlAbsoluta("/") },
      { "@type": "ListItem", position: 2, name: "Número virtual", item: urlAbsoluta("/numero-virtual") },
      { "@type": "ListItem", position: 3, name: pagina.nome, item: url },
    ],
  };

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-14">
      <JsonLd dados={produtoLd} />
      <JsonLd dados={faqJsonLd(faq)} />
      <JsonLd dados={breadcrumb} />

      <div className="space-y-8">
        <nav aria-label="Trilha" className="text-sm text-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><NextLink href="/" className="hover:text-foreground">Início</NextLink></li>
            <li aria-hidden><Icone nome="chevron-right" className="size-3.5" /></li>
            <li><NextLink href="/numero-virtual" className="hover:text-foreground">Número virtual</NextLink></li>
            <li aria-hidden><Icone nome="chevron-right" className="size-3.5" /></li>
            <li aria-current="page" className="text-foreground">{pagina.nome}</li>
          </ol>
        </nav>

        <header className="space-y-5">
          <span className="size-14 rounded-2xl border border-border bg-surface flex items-center justify-center">
            <LogoServico produto={pagina.produto} className="size-7" />
          </span>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-balance">
            {pagina.titulo}
          </h1>
          <p className="text-muted text-lg max-w-2xl">{pagina.descricao}</p>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2">
            <NextLink href="/cadastrar" className="button button--primary button--lg">
              Receber código {doServico(pagina)}
              <Icone nome="arrow-right" className="size-4" />
            </NextLink>
            <p className="text-sm">
              {preco !== null ? (
                <>
                  <span className="text-muted">a partir de </span>
                  <strong className="mono text-lg">{formatarCentavos(preco)}</strong>
                </>
              ) : (
                <span className="text-muted">Preço indisponível no momento — entre para ver.</span>
              )}
            </p>
          </div>
        </header>
      </div>

      <section className="space-y-4 text-muted leading-relaxed max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Por que usar um número virtual {noServico(pagina)}
        </h2>
        {pagina.intro.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-semibold tracking-tight">Passo a passo</h2>
        <ol className="space-y-3">
          {pagina.passos.map((passo, i) => (
            <li key={passo} className="flex gap-4 rounded-2xl border border-border bg-surface p-4">
              <span className="size-8 shrink-0 rounded-lg bg-accent/15 text-accent mono font-semibold flex items-center justify-center">
                {i + 1}
              </span>
              <span className="pt-1">{passo}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Dicas para o código chegar de primeira</h2>
        <ul className="space-y-2">
          {pagina.dicas.map((d) => (
            <li key={d} className="flex gap-3 text-muted">
              <Icone nome="check" className="size-5 text-accent shrink-0 mt-0.5" />
              <span>{d}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-accent/30 bg-accent/5 p-6 flex gap-4">
        <Icone nome="shield-check" className="size-6 text-accent shrink-0" />
        <div className="space-y-1">
          <h2 className="font-semibold">Sem código, sem cobrança</h2>
          <p className="text-muted text-sm">
            Se {pagina.feminino ? "a" : "o"} {pagina.nome} não enviar o SMS dentro do prazo, o pedido é cancelado e o valor volta
            automaticamente para o seu saldo.
          </p>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-semibold tracking-tight">Perguntas frequentes sobre {pagina.feminino ? "a" : "o"} {pagina.nome}</h2>
        <Faq itens={faq} />
      </section>

      <aside className="rounded-2xl border border-border p-5 text-sm text-muted space-y-2">
        <p>
          <strong className="text-foreground">Uso responsável:</strong> use números virtuais apenas
          para verificar contas que são suas, com os seus dados, respeitando os termos{" "}
          {doServico(pagina)}.
        </p>
        <p>
          {pagina.nome} é marca de terceiros e pertence ao seu respectivo dono. A {MARCA} não tem
          afiliação, patrocínio ou endosso {doServico(pagina)}.
        </p>
      </aside>

      <nav aria-label="Outros serviços" className="space-y-4">
        <h2 className="text-lg font-semibold">Outros serviços</h2>
        <ul className="flex flex-wrap gap-2">
          {outros.map((p) => (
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
          <li>
            <NextLink
              href="/numero-virtual"
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-accent"
            >
              Ver todos
            </NextLink>
          </li>
        </ul>
      </nav>
    </article>
  );
}
