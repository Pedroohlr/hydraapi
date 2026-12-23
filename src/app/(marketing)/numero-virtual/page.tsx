import type { Metadata } from "next";
import NextLink from "next/link";
import { LogoServico } from "@/components/marketing/logo-servico";
import { Icone } from "@/components/marketing/icone";
import { JsonLd } from "@/components/marketing/faq";
import { PAGINAS_SERVICO } from "@/components/marketing/servicos";
import { obterVitrine, urlAbsoluta } from "@/components/marketing/dados";
import { formatarCentavos } from "@/lib/formato";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Número virtual por serviço",
  description:
    "Escolha o serviço e veja como receber o SMS de verificação num número virtual: WhatsApp, Telegram, Google, Instagram, iFood, Uber e mais.",
  alternates: { canonical: "/numero-virtual" },
  openGraph: { url: "/numero-virtual" },
};

export default async function IndiceServicos() {
  const vitrine = await obterVitrine();
  const preco = new Map(vitrine?.map((i) => [i.produto, i.vendaCentavos]) ?? []);

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: urlAbsoluta("/") },
      { "@type": "ListItem", position: 2, name: "Número virtual", item: urlAbsoluta("/numero-virtual") },
    ],
  };
  const lista = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: PAGINAS_SERVICO.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: urlAbsoluta(`/numero-virtual/${p.slug}`),
      name: p.titulo,
    })),
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
      <JsonLd dados={breadcrumb} />
      <JsonLd dados={lista} />

      <nav aria-label="Trilha" className="text-sm text-muted">
        <ol className="flex items-center gap-1.5">
          <li><NextLink href="/" className="hover:text-foreground">Início</NextLink></li>
          <li aria-hidden><Icone nome="chevron-right" className="size-3.5" /></li>
          <li aria-current="page" className="text-foreground">Número virtual</li>
        </ol>
      </nav>

      <header className="space-y-3 max-w-3xl">
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
          Número virtual para receber SMS, por serviço
        </h1>
        <p className="text-muted text-lg">
          Guias com passo a passo, dicas e preço atualizado para os serviços mais procurados. Todos
          com reembolso automático se o código não chegar.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PAGINAS_SERVICO.map((p) => {
          const valor = preco.get(p.produto);
          return (
            <li key={p.slug}>
              <NextLink
                href={`/numero-virtual/${p.slug}`}
                className="h-full flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 hover:bg-surface-secondary transition-colors"
              >
                <span className="flex items-center gap-3">
                  <span className="size-10 rounded-xl bg-surface-secondary flex items-center justify-center shrink-0">
                    <LogoServico produto={p.produto} className="size-5" />
                  </span>
                  <h2 className="font-semibold">{p.nome}</h2>
                </span>
                <span className="text-muted text-sm flex-1">{p.descricao}</span>
                <span className="text-sm">
                  {valor !== undefined ? (
                    <>
                      a partir de <strong className="mono">{formatarCentavos(valor)}</strong>
                    </>
                  ) : (
                    <span className="text-muted">Preço no painel</span>
                  )}
                </span>
              </NextLink>
            </li>
          );
        })}
      </ul>

      <p className="text-muted text-sm">
        Não encontrou o serviço? O painel tem muitos outros, com preço e disponibilidade em tempo
        real.{" "}
        <NextLink href="/cadastrar" className="text-accent underline underline-offset-4">
          Crie sua conta
        </NextLink>{" "}
        para ver a lista completa.
      </p>
    </div>
  );
}
