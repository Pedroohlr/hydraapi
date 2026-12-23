import "server-only";
import NextLink from "next/link";
import { Icone } from "./icone";
import { JsonLd } from "./faq";
import { urlAbsoluta } from "./site";
import { ATUALIZACAO_LEGAL, dadosEmpresa, linhaEmpresa } from "@/lib/empresa";

export type SecaoLegal = { id: string; titulo: string; conteudo: React.ReactNode };

/** Links entre os três documentos, mostrados no pé de cada um. */
const DOCUMENTOS = [
  { href: "/termos", rotulo: "Termos de Uso" },
  { href: "/privacidade", rotulo: "Política de Privacidade" },
  { href: "/reembolso", rotulo: "Política de Reembolso e Cancelamento" },
] as const;

/**
 * Esqueleto comum de Termos, Privacidade e Reembolso: trilha, título, data de
 * atualização, "Quem somos" (só com dados configurados), sumário com âncoras e
 * as seções numeradas.
 */
export function DocumentoLegal({
  caminho,
  titulo,
  resumo,
  secoes,
}: {
  caminho: (typeof DOCUMENTOS)[number]["href"];
  titulo: string;
  resumo: React.ReactNode;
  secoes: SecaoLegal[];
}) {
  const empresa = dadosEmpresa();
  const linha = linhaEmpresa(empresa);

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: urlAbsoluta("/") },
      { "@type": "ListItem", position: 2, name: titulo, item: urlAbsoluta(caminho) },
    ],
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
      <JsonLd dados={breadcrumb} />

      <nav aria-label="Trilha" className="text-sm text-muted">
        <ol className="flex items-center gap-1.5">
          <li><NextLink href="/" className="hover:text-foreground">Início</NextLink></li>
          <li aria-hidden><Icone nome="chevron-right" className="size-3.5" /></li>
          <li aria-current="page" className="text-foreground">{titulo}</li>
        </ol>
      </nav>

      <header className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">{titulo}</h1>
        <p className="text-muted text-sm">
          Última atualização:{" "}
          <time dateTime={ATUALIZACAO_LEGAL.iso}>{ATUALIZACAO_LEGAL.texto}</time>
        </p>
        <div className="text-muted text-lg leading-relaxed">{resumo}</div>
      </header>

      <aside
        aria-labelledby="quem-somos"
        className="rounded-2xl border border-border bg-surface p-5 text-sm space-y-1.5"
      >
        <h2 id="quem-somos" className="font-medium">Quem somos</h2>
        <p className="text-muted">
          A Hydra é o serviço de números virtuais para recebimento de SMS disponível em{" "}
          <NextLink href="/" className="text-accent underline underline-offset-4">hydrapi.store</NextLink>.
        </p>
        {linha && <p className="text-muted">Responsável: {linha}</p>}
        <p className="text-muted">
          Contato:{" "}
          <a href={`mailto:${empresa.email}`} className="text-accent underline underline-offset-4">
            {empresa.email}
          </a>
        </p>
      </aside>

      <nav aria-labelledby="sumario" className="rounded-2xl border border-border p-5 text-sm">
        <h2 id="sumario" className="font-medium mb-3">Sumário</h2>
        <ol className="space-y-1.5 text-muted list-decimal pl-5 marker:text-muted">
          {secoes.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="hover:text-foreground">{s.titulo}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-10">
        {secoes.map((s, i) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-titulo`} className="scroll-mt-20 space-y-3">
            <h2 id={`${s.id}-titulo`} className="text-xl sm:text-2xl font-semibold tracking-tight">
              {i + 1}. {s.titulo}
            </h2>
            <div
              className={[
                "space-y-3 text-muted leading-relaxed",
                "[&_strong]:text-foreground [&_strong]:font-medium",
                "[&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5",
                "[&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5",
                "[&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4",
                "[&_h3]:text-foreground [&_h3]:font-medium [&_h3]:pt-2",
              ].join(" ")}
            >
              {s.conteudo}
            </div>
          </section>
        ))}
      </div>

      <footer className="border-t border-border pt-6 text-sm text-muted space-y-3">
        <p>
          Dúvidas sobre este documento? Escreva para{" "}
          <a href={`mailto:${empresa.email}`} className="text-accent underline underline-offset-4">
            {empresa.email}
          </a>
          .
        </p>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {DOCUMENTOS.filter((d) => d.href !== caminho).map((d) => (
            <li key={d.href}>
              <NextLink href={d.href} className="hover:text-foreground underline underline-offset-4">
                {d.rotulo}
              </NextLink>
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
