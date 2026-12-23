import { Icone } from "./icone";
import type { PerguntaFaq } from "./servicos";

/** FAQ visível (o mesmo conteúdo vai no JSON-LD FAQPage da página). */
export function Faq({ itens }: { itens: PerguntaFaq[] }) {
  return (
    <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
      {itens.map((item) => (
        <details key={item.pergunta} className="group px-5 py-4">
          <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer flex items-start justify-between gap-4">
            <h3 className="font-medium text-base">{item.pergunta}</h3>
            <Icone
              nome="chevron-down"
              className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180 mt-0.5"
            />
          </summary>
          <p className="text-muted text-sm leading-relaxed pt-3">{item.resposta}</p>
        </details>
      ))}
    </div>
  );
}

export function faqJsonLd(itens: PerguntaFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: itens.map((i) => ({
      "@type": "Question",
      name: i.pergunta,
      acceptedAnswer: { "@type": "Answer", text: i.resposta },
    })),
  };
}

export function JsonLd({ dados }: { dados: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(dados).replace(/</g, "\\u003c") }}
    />
  );
}
