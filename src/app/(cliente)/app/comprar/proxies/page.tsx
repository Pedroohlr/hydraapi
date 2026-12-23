import { redirect } from "next/navigation";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho } from "@/components/ui";
import { exigirUsuario, contaBloqueada } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import {
  precoProxyPorGb,
  FORNECEDOR_WEBSHARE,
  PROXY_LOJA_ATIVA,
  type DetalhesFornecedor,
} from "@/lib/proxy";
import { webshareConfigurado, obterSubUsuario, type EstatisticasSubUsuario } from "@/lib/webshare";
import { formatarCentavos } from "@/lib/precos";
import { FormCompraProxy } from "@/components/form-compra-proxy";
import { CredencialProxy } from "@/components/credencial-proxy";

const EM_BREVE = [
  {
    icone: "lucide:server",
    titulo: "Datacenter",
    resumo: "IP fixo, lote mensal (ex.: 100 IPs com banda inclusa) — modelo diferente do GB avulso.",
  },
  {
    icone: "lucide:pin",
    titulo: "Residencial fixo",
    resumo: "Mesmo IP sempre, também por lote mensal — bom pra manter sessão/login logado.",
  },
] as const;

export default async function ComprarProxiesPage() {
  if (!PROXY_LOJA_ATIVA) redirect("/app/comprar/numeros");

  const usuario = await exigirUsuario();
  const bloqueio = contaBloqueada(usuario);

  const [preco, contaFornecedor] = await Promise.all([
    precoProxyPorGb(),
    prisma.usuarioFornecedor.findUnique({
      where: { usuarioId_fornecedor: { usuarioId: usuario.id, fornecedor: FORNECEDOR_WEBSHARE } },
    }),
  ]);

  const disponivel = preco !== null && webshareConfigurado();

  // Estatísticas são buscadas ao vivo — não ficam em cache, porque mudam o
  // tempo todo. Se o fornecedor falhar na hora de montar a página, a
  // credencial (que não muda) ainda aparece, só sem os números de uso.
  let stats: EstatisticasSubUsuario | null = null;
  let proxyLimitGb = 0;
  if (contaFornecedor) {
    const detalhes = contaFornecedor.detalhes as unknown as DetalhesFornecedor;
    proxyLimitGb = detalhes.proxyLimitGb;
    try {
      const subUsuario = await obterSubUsuario(Number(contaFornecedor.referencia));
      stats = subUsuario.aggregate_stats;
      proxyLimitGb = subUsuario.proxy_limit;
    } catch {
      // Mantém o limite em cache e segue sem stats.
    }
  }

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Proxies"
        descricao="Residencial rotativo por GB — mesmo saldo que você já usa pros números."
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

      {!disponivel ? (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Em integração</Alert.Title>
            <Alert.Description>
              Ainda estamos terminando a configuração do fornecedor de proxy. Essa aba abre pra
              compra assim que terminar.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4 items-start">
          {contaFornecedor && (
            <CredencialProxy
              detalhes={contaFornecedor.detalhes as unknown as DetalhesFornecedor}
              stats={stats}
              proxyLimitGb={proxyLimitGb}
            />
          )}

          {!bloqueio && (
            <Card className="p-5 space-y-4">
              <div>
                <p className="font-medium text-sm">
                  {contaFornecedor ? "Adicionar mais GB" : "Residencial rotativo"}
                </p>
                <p className="text-muted text-sm">{formatarCentavos(preco.vendaCentavos)} por GB.</p>
              </div>
              <FormCompraProxy
                precoPorGbCentavos={preco.vendaCentavos}
                saldoCentavos={usuario.saldoCentavos}
                jaTemConta={contaFornecedor !== null}
              />
            </Card>
          )}
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        {EM_BREVE.map((categoria) => (
          <Card key={categoria.titulo} className="p-5 flex flex-col gap-3">
            <div className="size-10 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0">
              <Icon icon={categoria.icone} className="size-5 text-accent" />
            </div>
            <div className="space-y-1 flex-1">
              <p className="font-medium text-sm">{categoria.titulo}</p>
              <p className="text-muted text-sm">{categoria.resumo}</p>
            </div>
            <Chip size="sm" variant="soft" className="self-start">
              Em breve
            </Chip>
          </Card>
        ))}
      </div>
    </div>
  );
}
