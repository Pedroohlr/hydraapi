import type { Metadata } from "next";
import NextLink from "next/link";
import { connection } from "next/server";
import { DocumentoLegal, type SecaoLegal } from "@/components/marketing/documento-legal";
import { emailContato } from "@/lib/empresa";

export const metadata: Metadata = {
  title: "Política de Reembolso e Cancelamento",
  description:
    "Quando a Hydra devolve o valor de um número virtual, como funciona o reembolso automático ao saldo, o direito de arrependimento sobre recargas e o tratamento de contestações.",
  alternates: { canonical: "/reembolso" },
  openGraph: { url: "/reembolso" },
};

export default async function Reembolso() {
  // Dados da empresa e e-mail vêm do ambiente de execução, não do build.
  await connection();
  const email = emailContato();
  const mailto = <a href={`mailto:${email}`}>{email}</a>;

  const secoes: SecaoLegal[] = [
    {
      id: "resumo",
      titulo: "Resumo",
      conteudo: (
        <ul>
          <li>
            <strong>Sem SMS, sem custo:</strong> se o código não chegar antes de o número expirar, ou
            se você cancelar antes de receber um SMS, o valor volta automaticamente para o seu saldo.
          </li>
          <li>
            <strong>Código recebido = pedido utilizado:</strong> depois que um SMS chega, o pedido não
            é reembolsável.
          </li>
          <li>
            <strong>Recarga não utilizada:</strong> pode ser reembolsada no meio de pagamento
            original em até 7 dias do pagamento (direito de arrependimento), mediante solicitação ao
            suporte.
          </li>
          <li>
            <strong>Saldo não é sacável</strong> em dinheiro fora dos casos previstos em lei.
          </li>
        </ul>
      ),
    },
    {
      id: "carteira",
      titulo: "Como funciona a carteira",
      conteudo: (
        <>
          <p>
            A Hydra funciona com saldo pré-pago em reais (BRL). Você recarrega a carteira por Pix ou
            cartão, pela página de pagamento segura da Stripe, e o valor é creditado{" "}
            <strong>somente após a confirmação do pagamento</strong>. Pagamentos não confirmados,
            recusados ou expirados não geram saldo nem cobrança.
          </p>
          <p>
            Ao comprar um número, o preço exibido é debitado do saldo. Todas as movimentações
            (recargas, compras e devoluções) ficam registradas no extrato da carteira, no painel.
          </p>
        </>
      ),
    },
    {
      id: "automatico",
      titulo: "Reembolso automático de pedidos",
      conteudo: (
        <>
          <p>O valor de um pedido volta integralmente para o saldo, sem precisar pedir, quando:</p>
          <ul>
            <li>nenhum SMS chega antes de o número expirar (em geral, cerca de 20 minutos);</li>
            <li>você cancela o pedido antes de receber qualquer SMS;</li>
            <li>
              o número não pôde ser entregue por falha nossa ou dos parceiros de telecomunicação.
            </li>
          </ul>
          <p>
            A devolução aparece no extrato da carteira, normalmente em poucos instantes. Em casos
            raros de instabilidade, a confirmação pode levar alguns minutos, mas o valor nunca é
            devolvido em dobro nem fica perdido.
          </p>
          <p>
            Esses reembolsos são feitos <strong>para o saldo da carteira</strong>, e não para o cartão
            ou a conta usada na recarga, e podem ser usados em novas compras.
          </p>
        </>
      ),
    },
    {
      id: "cancelamento",
      titulo: "Cancelamento de pedidos",
      conteudo: (
        <>
          <p>
            Você pode cancelar um pedido ativo pelo painel ou pela API enquanto nenhum SMS tiver
            chegado. Logo após a compra, pode haver alguns instantes em que o cancelamento ainda não
            está disponível; nesse caso, basta tentar novamente em seguida.
          </p>
          <p>
            Depois que um código é recebido, o cancelamento deixa de estar disponível, porque o
            serviço já foi prestado.
          </p>
        </>
      ),
    },
    {
      id: "nao-reembolsavel",
      titulo: "Quando não há reembolso",
      conteudo: (
        <>
          <p>
            <strong>Uma vez recebido um código SMS, o pedido é considerado consumido e não é
            reembolsável</strong>, inclusive quando:
          </p>
          <ul>
            <li>você não usa o código ou ele expira na plataforma de destino;</li>
            <li>
              a plataforma de destino recusa, bloqueia ou suspende a conta depois da verificação;
            </li>
            <li>você escolheu o serviço ou o país errado;</li>
            <li>o pedido foi feito em desacordo com os <NextLink href="/termos">Termos de Uso</NextLink>.</li>
          </ul>
          <p>
            Lembre-se de que não garantimos que uma plataforma específica aceite o número: a
            proteção oferecida é a devolução automática quando o SMS não chega.
          </p>
        </>
      ),
    },
    {
      id: "arrependimento",
      titulo: "Recargas: direito de arrependimento",
      conteudo: (
        <>
          <p>
            O saldo da carteira não pode ser sacado ou convertido em dinheiro, exceto nos casos
            exigidos por lei. Em respeito ao direito de arrependimento previsto no art. 49 do Código
            de Defesa do Consumidor:
          </p>
          <ul>
            <li>
              <strong>a recarga não utilizada pode ser reembolsada no meio de pagamento original
              em até 7 dias corridos contados do pagamento</strong>, mediante solicitação ao
              suporte;
            </li>
            <li>
              se parte da recarga já tiver sido usada em pedidos, o reembolso corresponde ao valor
              ainda não utilizado;
            </li>
            <li>
              o valor reembolsado é retirado do saldo da carteira no momento em que o reembolso é
              processado.
            </li>
          </ul>
          <p>
            Para solicitar, abra um chamado no suporte do painel ou escreva para {mailto} a partir do
            e-mail da conta, informando a data e o valor da recarga. Após a aprovação, o estorno é
            enviado à Stripe; o prazo para aparecer no extrato do cartão ou na conta de origem do Pix
            depende da instituição financeira, geralmente de 5 a 10 dias úteis.
          </p>
          <p>
            Fora desse prazo, e fora de outras hipóteses legais, o saldo permanece disponível para
            uso no Serviço, mas não é devolvido em dinheiro.
          </p>
        </>
      ),
    },
    {
      id: "falhas",
      titulo: "Cobranças indevidas e falhas",
      conteudo: (
        <p>
          Se você identificar uma cobrança em duplicidade, um pagamento confirmado que não virou
          saldo ou qualquer outro erro, fale com o suporte. Analisaremos o caso e, confirmado o erro,
          corrigiremos o saldo ou reembolsaremos o valor no meio de pagamento original.
        </p>
      ),
    },
    {
      id: "contestacoes",
      titulo: "Contestações e chargebacks",
      conteudo: (
        <>
          <p>
            Antes de contestar um pagamento junto ao banco ou à operadora do cartão, fale conosco:
            a maior parte dos problemas é resolvida rapidamente pelo suporte.
          </p>
          <p>
            Ao ser aberta uma contestação (chargeback), <strong>a conta é suspensa e o saldo
            correspondente fica retido</strong> enquanto o caso é analisado. Se a contestação for
            encerrada a nosso favor, a conta pode ser reativada; se for procedente, o valor
            contestado é descontado do saldo. Contestações abertas de má-fé, sobre serviços
            efetivamente prestados, podem levar ao encerramento definitivo da conta.
          </p>
        </>
      ),
    },
    {
      id: "exclusao",
      titulo: "Exclusão da conta",
      conteudo: (
        <p>
          O saldo não é devolvido automaticamente quando você exclui a conta. Se tiver direito a
          reembolso de uma recarga, solicite-o antes da exclusão; depois dela, o saldo restante deixa
          de estar disponível. Saiba mais na{" "}
          <NextLink href="/privacidade">Política de Privacidade</NextLink>.
        </p>
      ),
    },
    {
      id: "contato",
      titulo: "Como falar com a gente",
      conteudo: (
        <p>
          Clientes logados podem abrir um chamado em Suporte, no painel. Também atendemos pelo
          e-mail {mailto}. Respondemos o mais rápido possível.
        </p>
      ),
    },
  ];

  return (
    <DocumentoLegal
      caminho="/reembolso"
      titulo="Política de Reembolso e Cancelamento"
      resumo={
        <p>
          Você só paga pelo número se o código chegar. Veja quando o valor volta automaticamente para
          o saldo, como cancelar um pedido e como pedir o reembolso de uma recarga.
        </p>
      }
      secoes={secoes}
    />
  );
}
