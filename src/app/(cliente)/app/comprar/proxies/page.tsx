import { Alert, Card } from "@heroui/react";
import { AvisoContaSuspensa, Cabecalho } from "@/components/ui";
import { EmBreve } from "@/components/em-breve";
import { FormCompraProxy } from "@/components/form-compra-proxy";
import { CredencialProxy } from "@/components/credencial-proxy";
import { exigirUsuario, pendenciaParaComprar } from "@/lib/guarda";
import { produtoAtivo } from "@/lib/produtos";
import { prisma } from "@/lib/prisma";
import { precoProxyPorGb, FORNECEDOR_WEBSHARE, type DetalhesFornecedor } from "@/lib/proxy";
import { webshareConfigurado, obterSubUsuario, type EstatisticasSubUsuario } from "@/lib/webshare";
import { formatarCentavos } from "@/lib/formato";

export const metadata = { title: "Proxies" };

export default async function ComprarProxiesPage() {
  const usuario = await exigirUsuario();

  // Enquanto o produto não estiver ativo, a aba é só lista de espera.
  if (!(await produtoAtivo("proxies"))) {
    return <EmBreve produto="proxies" usuarioId={usuario.id} />;
  }

  const bloqueio = pendenciaParaComprar(usuario);
  const [preco, contaFornecedor] = await Promise.all([
    precoProxyPorGb(),
    prisma.usuarioFornecedor.findUnique({
      where: { usuarioId_fornecedor: { usuarioId: usuario.id, fornecedor: FORNECEDOR_WEBSHARE } },
    }),
  ]);

  if (preco === null || !webshareConfigurado()) {
    return <EmBreve produto="proxies" usuarioId={usuario.id} />;
  }

  // Uso ao vivo; se a consulta falhar, a credencial (que não muda) aparece sem os números.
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
      // segue sem estatísticas
    }
  }

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Proxies"
        descricao="Residencial rotativo por GB, com o mesmo saldo que você usa para os números."
      />

      {bloqueio && <AvisoContaSuspensa motivo={bloqueio} />}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        {contaFornecedor && (
          <CredencialProxy
            detalhes={contaFornecedor.detalhes as unknown as DetalhesFornecedor}
            stats={stats}
            proxyLimitGb={proxyLimitGb}
          />
        )}

        {bloqueio ? (
          <Alert>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>Compras indisponíveis enquanto a conta estiver suspensa.</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : (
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
    </div>
  );
}
