import NextLink from "next/link";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio, AvisoErro } from "@/components/ui";
import { FormCompra } from "@/components/form-compra";
import { exigirUsuario, contaBloqueada } from "@/lib/guarda";
import { listarServicos, mensagemDeErro } from "@/lib/meusms";
import { CHAVES_CONFIG, calcularPreco, escolherRegra, formatarCentavos, lerConfigNumero } from "@/lib/precos";
import { prisma } from "@/lib/prisma";
import {
  INFO_SERVIDOR,
  SERVIDORES,
  ehDestaque,
  ehServidor,
  formatarQuantidade,
  iconeServico,
  nomeServico,
  ordemDestaque,
  type Servidor,
} from "@/lib/dominio";

type ItemCatalogo = {
  produto: string;
  vendaCentavos: number;
  estoque: number;
  markupPct: number;
};

export default async function ComprarNumerosPage({
  searchParams,
}: {
  searchParams: Promise<{ servidor?: string }>;
}) {
  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);

  const { servidor: servidorParam } = await searchParams;
  const numero = Number(servidorParam);
  const servidor: Servidor = ehServidor(numero) ? numero : 1;

  let itens: ItemCatalogo[] = [];
  let erro: string | null = null;

  try {
    const [servicos, regras, markupPadraoPct] = await Promise.all([
      listarServicos(servidor),
      prisma.precoServico.findMany({ where: { tipo: "NUMERO_VIRTUAL", ativo: true } }),
      lerConfigNumero(CHAVES_CONFIG.markupPadraoPct),
    ]);

    // Só entra no catálogo do cliente o que tem regra de preço ativa.
    itens = servicos.flatMap((servico) => {
      const regra = escolherRegra(regras, servico.product, servidor);
      const preco = calcularPreco(servico.price, regra, markupPadraoPct);
      if (!preco) return [];
      return [
        {
          produto: servico.product,
          vendaCentavos: preco.vendaCentavos,
          estoque: servico.count,
          markupPct: preco.markupAplicadoPct ?? markupPadraoPct,
        },
      ];
    });
  } catch (e) {
    erro = mensagemDeErro(e);
  }

  const ordenados = [...itens].sort((a, b) => {
    if ((a.estoque === 0) !== (b.estoque === 0)) return a.estoque === 0 ? 1 : -1;
    const destaqueA = ehDestaque(a.produto);
    const destaqueB = ehDestaque(b.produto);
    if (destaqueA !== destaqueB) return destaqueA ? -1 : 1;
    if (destaqueA && destaqueB) return ordemDestaque(a.produto) - ordemDestaque(b.produto);
    return a.vendaCentavos - b.vendaCentavos;
  });

  const info = INFO_SERVIDOR[servidor];

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Comprar número"
        descricao="Escolha o serviço. O valor sai do seu saldo e volta se o SMS não chegar."
      />

      {bloqueio && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Conta suspensa</Alert.Title>
            <Alert.Description>{bloqueio}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {SERVIDORES.map((s) => (
          <NextLink
            key={s}
            href={`/app/comprar/numeros?servidor=${s}`}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              s === servidor
                ? "bg-accent text-accent-foreground"
                : "bg-surface text-muted hover:text-foreground"
            }`}
          >
            {INFO_SERVIDOR[s].rotulo}
          </NextLink>
        ))}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">{info.rotulo}</p>
            <p className="text-muted text-sm max-w-md">{info.resumo}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {info.permiteDdd && (
              <Chip size="sm" variant="soft" color="success">
                Escolhe DDD (+30%)
              </Chip>
            )}
            <Chip size="sm" variant="soft">
              {info.operadoraEm === "*"
                ? `Escolhe ${info.rotuloOperadora.toLowerCase()}`
                : "Operadora automática"}
            </Chip>
            <Chip
              size="sm"
              variant="soft"
              color={info.esperaCancelamentoMs === 0 ? "success" : "warning"}
            >
              {info.esperaCancelamentoMs === 0 ? "Cancela na hora" : "Cancela após ~2 min"}
            </Chip>
          </div>
        </div>
      </Card>

      {erro ? (
        <AvisoErro titulo="Não deu para carregar o catálogo" mensagem={erro} />
      ) : ordenados.length === 0 ? (
        <Card className="p-4">
          <Vazio
            icone="lucide:package-search"
            texto={`Nenhum serviço disponível no ${info.rotulo} agora. Tente outro servidor.`}
          />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ordenados.map((item) => {
            const semEstoque = item.estoque === 0;
            return (
              <Card
                key={item.produto}
                className={`p-5 flex flex-col gap-4 ${semEstoque ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <div className="size-10 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
                    <Icon icon={iconeServico(item.produto)} className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate" title={nomeServico(item.produto)}>
                      {nomeServico(item.produto)}
                    </p>
                    <p className="mono text-muted text-xs truncate">{item.produto}</p>
                  </div>
                </div>

                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-muted text-xs">Preço por número</p>
                    <p className="mono text-2xl font-semibold">
                      {formatarCentavos(item.vendaCentavos)}
                    </p>
                  </div>
                  <p className="text-muted text-xs text-right">
                    {semEstoque ? "sem números" : `${formatarQuantidade(item.estoque)} livres`}
                  </p>
                </div>

                {bloqueio ? (
                  <p className="text-muted text-sm">Compra indisponível.</p>
                ) : (
                  <FormCompra
                    produto={item.produto}
                    servidor={servidor}
                    vendaCentavos={item.vendaCentavos}
                    estoque={item.estoque}
                    saldoCentavos={usuario.saldoCentavos}
                    markupPct={item.markupPct}
                  />
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
