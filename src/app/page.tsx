import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { prisma } from "@/lib/prisma";
import { listarServicos } from "@/lib/meusms";
import {
  CHAVES_CONFIG,
  calcularPreco,
  escolherRegra,
  formatarCentavos,
  lerConfig,
  lerConfigNumero,
} from "@/lib/precos";
import { SERVIDORES, ehDestaque, iconeServico, nomeServico, ordemDestaque } from "@/lib/dominio";

// Vitrine com preço e estoque reais: nada de prerender.
export const dynamic = "force-dynamic";

export default async function Landing() {
  const nomeLoja = await lerConfig(CHAVES_CONFIG.nomeLoja);

  // Melhor preço de cada serviço entre os servidores, para a vitrine.
  const [regras, markupPadraoPct] = await Promise.all([
    prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
    lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
  ]);

  const melhores = new Map<string, { vendaCentavos: number; estoque: number }>();

  await Promise.all(
    SERVIDORES.map(async (servidor) => {
      try {
        const servicos = await listarServicos(servidor);
        for (const servico of servicos) {
          const regra = escolherRegra(regras, servico.product, servidor);
          const preco = calcularPreco(servico.price, regra, markupPadraoPct);
          if (!preco || servico.count === 0) continue;

          const atual = melhores.get(servico.product);
          if (!atual || preco.vendaCentavos < atual.vendaCentavos) {
            melhores.set(servico.product, {
              vendaCentavos: preco.vendaCentavos,
              estoque: servico.count,
            });
          }
        }
      } catch {
        // Servidor fora do ar não derruba a vitrine.
      }
    }),
  );

  const vitrine = [...melhores.entries()]
    .map(([produto, dados]) => ({ produto, ...dados }))
    .sort((a, b) => {
      const destaqueA = ehDestaque(a.produto);
      const destaqueB = ehDestaque(b.produto);
      if (destaqueA !== destaqueB) return destaqueA ? -1 : 1;
      if (destaqueA && destaqueB) return ordemDestaque(a.produto) - ordemDestaque(b.produto);
      return a.vendaCentavos - b.vendaCentavos;
    })
    .slice(0, 12);

  return (
    <main className="min-h-screen">
      <header className="border-b border-border">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- svg estático, sem otimização a ganhar */}
            <img src="/logo-icone.svg" alt="" className="size-8 rounded-lg" />
            <span className="font-semibold">{nomeLoja}</span>
          </div>
          <div className="flex items-center gap-2">
            <NextLink href="/docs" className="button button--ghost button--sm">
              Documentação
            </NextLink>
            <NextLink href="/entrar" className="button button--ghost button--sm">
              Entrar
            </NextLink>
            <NextLink href="/cadastrar" className="button button--primary button--sm">
              Criar conta
            </NextLink>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-16 space-y-6 text-center">
        <Chip size="sm" variant="soft">
          <Icon icon="lucide:layers" className="size-3.5" />
          Tudo numa única API
        </Chip>

        <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight max-w-2xl mx-auto">
          Números, proxies, contas e e-mail — num lugar só
        </h1>

        <p className="text-muted text-lg max-w-xl mx-auto">
          Uma chave, um saldo, um painel. Sem abrir conta em quatro fornecedores diferentes pra
          montar sua automação.
        </p>

        <div className="flex items-center justify-center gap-3 pt-2">
          <NextLink href="/cadastrar" className="button button--primary button--lg">
            Começar agora
          </NextLink>
          <NextLink href="/entrar" className="button button--secondary button--lg">
            Já tenho conta
          </NextLink>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-6 pb-16">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <NextLink href="/docs">
            <Card className="p-5 space-y-2 h-full hover:bg-surface-hover transition-colors">
              <Icon icon="lucide:terminal" className="size-5 text-accent" />
              <p className="font-medium text-sm">Painel ou API, sua escolha</p>
              <p className="text-muted text-sm">
                Compre e acompanhe pela tela ou direto do seu sistema, com chave própria.{" "}
                <span className="underline">Ver documentação</span>.
              </p>
            </Card>
          </NextLink>
          <Card className="p-5 space-y-2">
            <Icon icon="lucide:shield-check" className="size-5 text-accent" />
            <p className="font-medium text-sm">Só paga se receber</p>
            <p className="text-muted text-sm">
              No número, o valor fica reservado enquanto ele espera. Sem código, volta para o
              saldo sozinho.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <Icon icon="lucide:globe" className="size-5 text-accent" />
            <p className="font-medium text-sm">Pague na sua moeda</p>
            <p className="text-muted text-sm">
              Cartão, Pix e carteiras digitais, com o preço convertido para a moeda do seu país no
              checkout.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <Icon icon="lucide:timer" className="size-5 text-accent" />
            <p className="font-medium text-sm">Código em tempo real</p>
            <p className="text-muted text-sm">
              A tela acompanha o número sozinha e mostra o código assim que ele chega, pronto para
              copiar.
            </p>
          </Card>
        </div>
      </section>

      {vitrine.length > 0 && (
        <section className="max-w-5xl mx-auto px-6 pb-20 space-y-4">
          <div className="text-center space-y-1">
            <h2 className="text-xl font-semibold">Preços</h2>
            <p className="text-muted text-sm">
              A partir de. O valor final aparece antes de você confirmar a compra.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {vitrine.map((item) => (
              <Card key={item.produto} className="p-4 flex items-center gap-3">
                <div className="size-9 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                  <Icon icon={iconeServico(item.produto)} className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{nomeServico(item.produto)}</p>
                  <p className="text-muted text-xs">disponível agora</p>
                </div>
                <p className="mono text-base font-semibold shrink-0">
                  {formatarCentavos(item.vendaCentavos)}
                </p>
              </Card>
            ))}
          </div>

          <p className="text-muted text-xs text-center">
            Mais serviços disponíveis depois de entrar.
          </p>
        </section>
      )}

      <footer className="border-t border-border">
        <div className="max-w-5xl mx-auto px-6 py-6 text-muted text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{nomeLoja}</span>
          <span>Use apenas para verificar contas que são suas.</span>
        </div>
      </footer>
    </main>
  );
}
