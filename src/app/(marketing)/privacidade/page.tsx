import type { Metadata } from "next";
import NextLink from "next/link";
import { connection } from "next/server";
import { DocumentoLegal, type SecaoLegal } from "@/components/marketing/documento-legal";
import { emailContato } from "@/lib/empresa";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description:
    "Como a Hydra coleta, usa, compartilha e protege seus dados pessoais, quais cookies usa e como exercer seus direitos previstos na LGPD.",
  alternates: { canonical: "/privacidade" },
  openGraph: { url: "/privacidade" },
};

export default async function Privacidade() {
  // Dados da empresa e e-mail vêm do ambiente de execução, não do build.
  await connection();
  const email = emailContato();
  const mailto = <a href={`mailto:${email}`}>{email}</a>;

  const secoes: SecaoLegal[] = [
    {
      id: "escopo",
      titulo: "Escopo e controlador",
      conteudo: (
        <>
          <p>
            Esta Política explica como a Hydra trata dados pessoais de visitantes do site, clientes do
            painel e usuários da API, em conformidade com a Lei Geral de Proteção de Dados Pessoais
            (Lei nº 13.709/2018, &quot;LGPD&quot;) e o Marco Civil da Internet (Lei nº 12.965/2014).
          </p>
          <p>
            A Hydra é a controladora dos dados pessoais tratados no Serviço. Os dados de
            identificação do responsável, quando disponíveis, aparecem no quadro &quot;Quem
            somos&quot; acima.
          </p>
        </>
      ),
    },
    {
      id: "dados-coletados",
      titulo: "Dados que coletamos",
      conteudo: (
        <>
          <h3>Dados que você fornece</h3>
          <ul>
            <li><strong>Cadastro:</strong> nome, e-mail e senha. A senha é guardada apenas como hash criptográfico; nunca temos acesso a ela em texto.</li>
            <li><strong>Suporte:</strong> o conteúdo dos chamados e mensagens que você envia.</li>
          </ul>
          <h3>Dados gerados pelo uso do Serviço</h3>
          <ul>
            <li>
              <strong>Pedidos:</strong> serviço e país escolhidos, número virtual atribuído, datas,
              status e o <strong>conteúdo dos SMS recebidos</strong> nesse número, que exibimos no
              seu histórico.
            </li>
            <li>
              <strong>Carteira:</strong> recargas, débitos, reembolsos e saldo.
            </li>
            <li>
              <strong>Pagamentos:</strong> valor, status, meio de pagamento (Pix ou cartão) e
              identificadores da transação informados pela Stripe.{" "}
              <strong>Nunca recebemos nem armazenamos o número completo do seu cartão</strong>: os
              dados do cartão são digitados diretamente na página de pagamento da Stripe.
            </li>
            <li>
              <strong>Chaves de API:</strong> nome, data de criação e de último uso das chaves que
              você gera.
            </li>
          </ul>
          <h3>Dados técnicos e de origem</h3>
          <ul>
            <li>
              <strong>Endereço IP</strong> no cadastro e no último acesso, data e hora de login e
              registros de acesso exigidos por lei.
            </li>
            <li>
              <strong>Origem do cadastro:</strong> parâmetros de campanha (utm_source, utm_medium,
              utm_campaign) e o site de onde você veio (referrer) na primeira visita, para sabermos
              quais canais trazem clientes.
            </li>
          </ul>
          <p>
            Não coletamos dados pessoais sensíveis de propósito. Evite enviar esse tipo de
            informação pelo suporte.
          </p>
        </>
      ),
    },
    {
      id: "finalidades",
      titulo: "Para que usamos os dados e bases legais",
      conteudo: (
        <>
          <ul>
            <li>
              <strong>Prestar o Serviço</strong> (criar a conta, entregar números e códigos, manter a
              carteira, processar recargas e reembolsos, responder ao suporte): execução de contrato
              (art. 7º, V, da LGPD).
            </li>
            <li>
              <strong>Enviar e-mails transacionais</strong> (confirmação de cadastro, redefinição de
              senha, avisos sobre a conta e pagamentos): execução de contrato.
            </li>
            <li>
              <strong>Prevenir fraudes e proteger o Serviço</strong> (antirrobô no cadastro e no
              login, limites de uso, análise de contestações e chargebacks, segurança de contas):
              legítimo interesse (art. 7º, IX) e proteção ao crédito (art. 7º, X).
            </li>
            <li>
              <strong>Cumprir obrigações legais e regulatórias</strong> (registros fiscais e
              contábeis, guarda de registros de acesso, atendimento a ordens de autoridades):
              obrigação legal (art. 7º, II).
            </li>
            <li>
              <strong>Medir a origem dos cadastros</strong> (UTM e referrer) de forma agregada:
              legítimo interesse.
            </li>
            <li>
              <strong>Exercer direitos</strong> em processos judiciais, administrativos ou
              arbitrais: art. 7º, VI.
            </li>
          </ul>
          <p>
            Não vendemos seus dados pessoais e não os usamos para publicidade direcionada.
          </p>
        </>
      ),
    },
    {
      id: "compartilhamento",
      titulo: "Com quem compartilhamos",
      conteudo: (
        <>
          <p>
            Compartilhamos dados apenas com operadores necessários para o funcionamento do Serviço,
            sempre no limite do necessário:
          </p>
          <ul>
            <li>
              <strong>Stripe</strong>: processamento de pagamentos por Pix e cartão, prevenção a
              fraudes e gestão de contestações.
            </li>
            <li>
              <strong>Resend</strong>: envio dos e-mails transacionais (seu nome e e-mail).
            </li>
            <li>
              <strong>Cloudflare</strong>: DNS, proteção da rede e verificação antirrobô (Turnstile)
              nos formulários de cadastro e login.
            </li>
            <li>
              <strong>Parceiros de telecomunicação</strong>: fornecem os números virtuais e entregam
              os SMS. Não enviamos a eles seu nome, e-mail ou dados de pagamento.
            </li>
            <li>
              <strong>Provedor de hospedagem</strong> (servidor virtual), onde ficam a aplicação e o
              banco de dados.
            </li>
            <li>
              <strong>Autoridades públicas</strong>, quando houver ordem judicial, requisição legal
              ou necessidade de proteger direitos da Hydra, de clientes ou de terceiros.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "transferencia",
      titulo: "Transferência internacional",
      conteudo: (
        <p>
          Alguns operadores, como Stripe, Resend e Cloudflare, podem processar dados fora do Brasil,
          inclusive nos Estados Unidos. Essas transferências ocorrem para a execução do contrato com
          você e com base nas garantias previstas no art. 33 da LGPD, como cláusulas contratuais de
          proteção de dados adotadas por esses fornecedores.
        </p>
      ),
    },
    {
      id: "cookies",
      titulo: "Cookies e armazenamento no navegador",
      conteudo: (
        <>
          <p>Usamos poucos cookies, todos próprios e sem rastreadores de publicidade:</p>
          <ul>
            <li>
              <strong>Cookie de sessão</strong> (essencial): mantém você conectado ao painel por até
              14 dias ou até você sair. Sem ele não é possível fazer login.
            </li>
            <li>
              <strong>Cookie de origem</strong> (<code>hydra_utm</code>): na primeira visita ao site,
              guarda por até 30 dias os parâmetros de campanha (utm_source, utm_medium, utm_campaign)
              e o site de origem. Ele não é sobrescrito em visitas seguintes e só é lido se você
              criar uma conta, para registrar como chegou até nós. Não identifica você sozinho e não
              é compartilhado com terceiros.
            </li>
            <li>
              <strong>Verificação antirrobô</strong>: nos formulários de cadastro e login, o
              Cloudflare Turnstile pode tratar dados técnicos do navegador para distinguir pessoas de
              robôs, conforme a política de privacidade da Cloudflare.
            </li>
          </ul>
          <p>
            Não usamos Google Analytics, pixels de redes sociais nem outras ferramentas de
            rastreamento publicitário. Você pode apagar ou bloquear cookies nas configurações do
            navegador; bloquear o cookie de sessão impede o login.
          </p>
        </>
      ),
    },
    {
      id: "retencao",
      titulo: "Por quanto tempo guardamos",
      conteudo: (
        <>
          <ul>
            <li>Dados da conta: enquanto a conta estiver ativa.</li>
            <li>
              Registros de pedidos, pagamentos e movimentações da carteira: pelo prazo exigido pela
              legislação fiscal, contábil e de defesa do consumidor, mesmo após a exclusão da conta,
              mas sem vínculo com seus dados de identificação.
            </li>
            <li>
              Registros de acesso (IP, data e hora): pelo prazo mínimo de 6 meses previsto no art. 15
              do Marco Civil da Internet.
            </li>
            <li>Chamados de suporte: pelo tempo necessário para o atendimento e eventual defesa de direitos.</li>
          </ul>
          <p>
            <strong>Exclusão de conta:</strong> ao excluir sua conta em &quot;Minha conta&quot;, seu
            nome, e-mail, senha, endereços IP e origem de cadastro são apagados ou anonimizados,
            suas chaves de API são revogadas e o acesso é encerrado. Os registros financeiros
            permanecem apenas de forma anonimizada, pelo prazo legal.
          </p>
        </>
      ),
    },
    {
      id: "seguranca",
      titulo: "Segurança",
      conteudo: (
        <p>
          Adotamos medidas técnicas e organizacionais para proteger os dados: conexão criptografada
          (HTTPS), senhas com hash, chaves de API guardadas apenas como hash, sessões que podem
          ser encerradas em todos os dispositivos, controle de acesso restrito à equipe e registros
          de auditoria das ações administrativas. Nenhum sistema é totalmente imune a incidentes; se
          ocorrer um incidente de segurança relevante, comunicaremos os titulares afetados e a
          Autoridade Nacional de Proteção de Dados (ANPD), conforme a lei.
        </p>
      ),
    },
    {
      id: "sms",
      titulo: "Conteúdo dos SMS e números temporários",
      conteudo: (
        <p>
          Os SMS recebidos nos números virtuais ficam disponíveis no seu histórico para que você
          consulte o código. Como os números são temporários e podem ser atribuídos a outras pessoas
          depois de expirados, mensagens enviadas ao número após o fim do seu pedido não são
          entregues a você. Não use números virtuais como canal permanente de recuperação de contas.
        </p>
      ),
    },
    {
      id: "direitos",
      titulo: "Seus direitos",
      conteudo: (
        <>
          <p>Nos termos do art. 18 da LGPD, você pode, a qualquer momento:</p>
          <ul>
            <li>confirmar se tratamos seus dados e <strong>acessá-los</strong>;</li>
            <li><strong>corrigir</strong> dados incompletos, inexatos ou desatualizados;</li>
            <li>
              pedir a <strong>anonimização, bloqueio ou exclusão</strong> de dados desnecessários ou
              tratados em desconformidade com a lei;
            </li>
            <li>solicitar a <strong>portabilidade</strong> dos seus dados a outro fornecedor;</li>
            <li>
              obter informação sobre as entidades com quem compartilhamos dados;
            </li>
            <li>
              <strong>revogar o consentimento</strong>, quando ele for a base do tratamento, e
              opor-se a tratamentos baseados em legítimo interesse;
            </li>
            <li>peticionar à ANPD.</li>
          </ul>
          <p>
            Você pode alterar seu nome e senha e excluir a conta diretamente em &quot;Minha
            conta&quot;. Para os demais pedidos, escreva para {mailto} a partir do e-mail cadastrado.
            Responderemos em até 15 dias. Alguns dados podem ser mantidos quando a lei exigir.
          </p>
        </>
      ),
    },
    {
      id: "encarregado",
      titulo: "Encarregado de dados (DPO)",
      conteudo: (
        <p>
          O canal de comunicação com o encarregado pelo tratamento de dados pessoais é o e-mail{" "}
          {mailto}. Indique no assunto &quot;LGPD&quot; para agilizar o atendimento.
        </p>
      ),
    },
    {
      id: "menores",
      titulo: "Menores de idade",
      conteudo: (
        <p>
          O Serviço é destinado a maiores de 18 anos. Não coletamos intencionalmente dados de
          crianças e adolescentes. Se identificarmos uma conta de menor, ela será encerrada.
        </p>
      ),
    },
    {
      id: "alteracoes",
      titulo: "Alterações desta política",
      conteudo: (
        <p>
          Esta Política pode ser atualizada para refletir mudanças no Serviço ou na legislação. A
          data da versão vigente fica no topo da página e mudanças relevantes serão comunicadas por
          e-mail ou aviso no painel. Veja também os{" "}
          <NextLink href="/termos">Termos de Uso</NextLink>.
        </p>
      ),
    },
  ];

  return (
    <DocumentoLegal
      caminho="/privacidade"
      titulo="Política de Privacidade"
      resumo={
        <p>
          Coletamos apenas o necessário para o Serviço funcionar, não vendemos seus dados e não
          usamos rastreadores de publicidade. Aqui está o que tratamos, por quê e como exercer seus
          direitos.
        </p>
      }
      secoes={secoes}
    />
  );
}
