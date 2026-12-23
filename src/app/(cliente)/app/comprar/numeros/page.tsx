import NextLink from "next/link";
import { Icon } from "@iconify/react";
import { AvisoContaSuspensa, AvisoErro, Cabecalho } from "@/components/ui";
import { CatalogoNumeros, type ItemCatalogo } from "@/components/catalogo-numeros";
import { EmBreve } from "@/components/em-breve";
import { exigirUsuario, pendenciaParaComprar } from "@/lib/guarda";
import { produtoAtivo } from "@/lib/produtos";
import { listarServicos } from "@/lib/meusms";
import { mensagemPublica } from "@/lib/pedidos";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, lerConfigNumero } from "@/lib/precos";
import { prisma } from "@/lib/prisma";
import {
  INFO_SERVIDOR,
  SERVIDORES,
  ehDestaque,
  ehServidor,
  nomeServico,
  ordemDestaque,
  type Servidor,
} from "@/lib/dominio";

export const metadata = { title: "Comprar número" };

export default async function ComprarNumerosPage({
  searchParams,
}: PageProps<"/app/comprar/numeros">) {
  const usuario = await exigirUsuario();
  if (!(await produtoAtivo("numeros"))) {
    return <EmBreve produto="numeros" usuarioId={usuario.id} />;
  }
  const bloqueio = pendenciaParaComprar(usuario);

  const sp = await searchParams;
  const numero = Number(sp.rota ?? sp.servidor);
  const servidor: Servidor = ehServidor(numero) ? numero : 1;
  const busca = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";

  let itens: ItemCatalogo[] = [];
  let erro: string | null = null;

  try {
    const [servicos, regras, markupPadraoPct] = await Promise.all([
      listarServicos(servidor),
      prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
      lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
    ]);

    // Só entra no catálogo o que tem regra de preço ativa.
    itens = servicos.flatMap((servico) => {
      const regra = escolherRegra(regras, servico.product, servidor);
      if (!regra) return [];
      const preco = calcularPreco(servico.price, regra, markupPadraoPct);
      if (!preco) return [];
      return [
        {
          produto: servico.product,
          nome: nomeServico(servico.product),
          vendaCentavos: preco.vendaCentavos,
          estoque: servico.count,
          destaque: ehDestaque(servico.product),
        },
      ];
    });
  } catch (e) {
    erro = mensagemPublica(e);
  }

  itens.sort((a, b) => {
    if ((a.estoque === 0) !== (b.estoque === 0)) return a.estoque === 0 ? 1 : -1;
    if (a.destaque !== b.destaque) return a.destaque ? -1 : 1;
    if (a.destaque && b.destaque) return ordemDestaque(a.produto) - ordemDestaque(b.produto);
    return a.vendaCentavos - b.vendaCentavos;
  });

  const info = INFO_SERVIDOR[servidor];

  return (
    <div className="space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Comprar número"
        descricao="Escolha o serviço e receba o código aqui. Se o SMS não chegar, o valor volta para o seu saldo."
      />

      {bloqueio && <AvisoContaSuspensa motivo={bloqueio} />}

      {/* Rotas */}
      <div className="space-y-2">
        <p className="text-sm font-medium">Rota</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="list">
          {SERVIDORES.map((s) => {
            const r = INFO_SERVIDOR[s];
            const selecionada = s === servidor;
            return (
              <NextLink
                key={s}
                role="listitem"
                href={`/app/comprar/numeros?rota=${s}${busca ? `&q=${encodeURIComponent(busca)}` : ""}`}
                aria-current={selecionada ? "true" : undefined}
                scroll={false}
                className={`rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${
                  selecionada
                    ? "border-accent bg-accent/10"
                    : "border-border hover:border-muted/50 hover:bg-surface"
                }`}
              >
                <Icon
                  icon={r.icone}
                  className={`size-5 shrink-0 mt-0.5 ${selecionada ? "text-accent" : "text-muted"}`}
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{r.rotulo}</span>
                  <span className="block text-muted text-xs">{r.resumo}</span>
                </span>
              </NextLink>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted pt-1">
          <span className="inline-flex items-center gap-1.5">
            <Icon icon="lucide:timer" className="size-3.5" aria-hidden />
            {info.esperaCancelamentoMs === 0
              ? "Cancelamento imediato"
              : "Cancelamento liberado ~2 min após a compra"}
          </span>
          {info.permiteDdd && (
            <span className="inline-flex items-center gap-1.5">
              <Icon icon="lucide:map-pin" className="size-3.5" aria-hidden />
              Escolha de DDD (+30%)
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Icon icon="lucide:signal" className="size-3.5" aria-hidden />
            {info.operadoraEm === "*"
              ? `Escolha de ${info.rotuloOperadora.toLowerCase()}`
              : "Operadora escolhida automaticamente"}
          </span>
        </div>
      </div>

      {erro ? (
        <AvisoErro
          titulo="Não conseguimos carregar os serviços agora"
          mensagem={`${erro} Tente outra rota ou recarregue a página em instantes.`}
        />
      ) : (
        <CatalogoNumeros
          itens={itens}
          servidor={servidor}
          saldoCentavos={usuario.saldoCentavos}
          bloqueado={bloqueio !== null}
          buscaInicial={busca}
        />
      )}
    </div>
  );
}
