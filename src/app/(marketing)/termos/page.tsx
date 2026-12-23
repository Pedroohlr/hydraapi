import type { Metadata } from "next";
import NextLink from "next/link";
import { connection } from "next/server";
import { DocumentoLegal, type SecaoLegal } from "@/components/marketing/documento-legal";
import { emailContato } from "@/lib/empresa";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description:
    "Termos de Uso da Hydra: regras para usar números virtuais de recebimento de SMS, carteira pré-paga, API, usos proibidos, responsabilidades e encerramento de conta.",
  alternates: { canonical: "/termos" },
  openGraph: { url: "/termos" },
};

export default async function Termos() {
  // Dados da empresa e e-mail vêm do ambiente de execução, não do build.
  await connection();
  const email = emailContato();
  const mailto = <a href={`mailto:${email}`}>{email}</a>;

  const secoes: SecaoLegal[] = [
    {
      id: "aceitacao",
      titulo: "Aceitação dos termos",
      conteudo: (
        <>
          <p>
            Estes Termos de Uso regulam o acesso e o uso do site, do painel do cliente e da API da
            Hydra (em conjunto, o &quot;Serviço&quot;). Ao criar uma conta, recarregar saldo ou usar o
            Serviço, você declara que leu, entendeu e aceita estes Termos, a{" "}
            <NextLink href="/privacidade">Política de Privacidade</NextLink> e a{" "}
            <NextLink href="/reembolso">Política de Reembolso e Cancelamento</NextLink>, que fazem
            parte deles.
          </p>
          <p>Se não concordar com qualquer condição, não utilize o Serviço.</p>
        </>
      ),
    },
    {
      id: "servico",
      titulo: "O que é o Serviço",
      conteudo: (
        <>
          <p>
            A Hydra disponibiliza <strong>números de telefone virtuais e temporários</strong> para
            receber mensagens SMS de verificação (por exemplo, códigos de confirmação de WhatsApp,
            Telegram, Google e outros aplicativos). Cada número é contratado para um serviço
            específico e fica ativo por um período limitado, em geral cerca de 20 minutos, informado
            no momento da compra.
          </p>
          <ul>
            <li>Os números recebem apenas SMS. Não recebem ligações nem permitem enviar mensagens.</li>
            <li>
              O número não é uma linha permanente: depois de expirado, ele volta para o operador e
              pode ser atribuído a outras pessoas no futuro.
            </li>
            <li>
              O código recebido é exibido no painel e, para quem usa a API, retornado pelos
              endpoints documentados em <NextLink href="/docs">/docs</NextLink>.
            </li>
            <li>
              Os números são fornecidos por meio de parceiros de telecomunicação. A disponibilidade
              de países, serviços e quantidades varia ao longo do tempo.
            </li>
          </ul>
          <p>
            Outros produtos anunciados como &quot;em breve&quot; (como proxies, contas e e-mail
            temporário) ainda não estão disponíveis e não podem ser contratados. Quando forem
            lançados, poderão ter regras próprias, que serão informadas antes da contratação.
          </p>
        </>
      ),
    },
    {
      id: "conta",
      titulo: "Cadastro e conta",
      conteudo: (
        <>
          <ul>
            <li>
              Para usar o Serviço é preciso criar uma conta com nome, e-mail válido e senha. Você
              deve ter pelo menos 18 anos e capacidade civil para contratar.
            </li>
            <li>
              As informações fornecidas devem ser verdadeiras e mantidas atualizadas. A confirmação
              do e-mail é exigida antes da primeira recarga.
            </li>
            <li>
              Você é responsável por manter sua senha e suas chaves de API em sigilo e por toda
              atividade realizada na sua conta. Avise-nos imediatamente em caso de uso não
              autorizado.
            </li>
            <li>
              Cada pessoa deve manter uma única conta. Não é permitido criar contas para contornar
              bloqueios, limites ou suspensões.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "carteira",
      titulo: "Carteira, preços e pagamentos",
      conteudo: (
        <>
          <ul>
            <li>
              O Serviço funciona com <strong>saldo pré-pago em reais (BRL)</strong>. Você recarrega a
              carteira por Pix ou cartão e usa o saldo para comprar números.
            </li>
            <li>
              Os pagamentos são processados pela Stripe. O saldo é creditado somente depois que o
              pagamento é confirmado pelo processador; pagamentos pendentes, recusados ou
              cancelados não geram crédito.
            </li>
            <li>
              O preço de cada número é exibido antes da compra e pode variar conforme o serviço, o
              país e a disponibilidade. O valor é debitado do saldo no momento da compra. Não há
              mensalidade nem cobrança recorrente.
            </li>
            <li>
              Podem existir valores mínimos e máximos de recarga, além de limites diários, inclusive
              mais baixos para contas novas, por segurança.
            </li>
            <li>
              O saldo não rende juros, não é transferível entre contas e{" "}
              <strong>não pode ser sacado em dinheiro</strong>, salvo nos casos previstos em lei e
              descritos na <NextLink href="/reembolso">Política de Reembolso</NextLink>.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "pedidos",
      titulo: "Pedidos, cancelamento e reembolso automático",
      conteudo: (
        <>
          <ul>
            <li>
              Se nenhum SMS chegar antes de o número expirar, ou se você cancelar o pedido antes de
              receber um SMS, o valor é <strong>devolvido automaticamente ao saldo da carteira</strong>.
            </li>
            <li>
              Quando um código SMS é recebido, o pedido é considerado utilizado e{" "}
              <strong>não é reembolsável</strong>, mesmo que você não chegue a usar o código ou que a
              plataforma de destino recuse o cadastro depois.
            </li>
            <li>
              Os reembolsos automáticos voltam para o saldo, não para o cartão ou a conta usada na
              recarga. As regras completas estão na{" "}
              <NextLink href="/reembolso">Política de Reembolso e Cancelamento</NextLink>.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "uso-permitido",
      titulo: "Uso permitido e usos proibidos",
      conteudo: (
        <>
          <p>
            O Serviço deve ser usado apenas para fins lícitos, como verificar contas que pertencem a
            você, proteger seu número pessoal ou testar aplicações. É proibido usar o Serviço para:
          </p>
          <ul>
            <li>fraude, estelionato, golpes, roubo de identidade ou falsidade ideológica;</li>
            <li>envio de spam, phishing ou qualquer comunicação não solicitada em massa;</li>
            <li>
              criar contas para burlar banimentos, suspensões, limites de uso ou sistemas antifraude
              de terceiros;
            </li>
            <li>
              acessar ou tentar acessar contas de outras pessoas, inclusive pela recuperação de
              contas vinculadas a números que já não são seus;
            </li>
            <li>violar os termos de uso das plataformas onde o número for utilizado;</li>
            <li>
              qualquer atividade ilegal, incluindo lavagem de dinheiro, comércio de produtos ou
              serviços proibidos e crimes contra crianças e adolescentes;
            </li>
            <li>
              revender o Serviço de forma enganosa, sobrecarregar, explorar falhas ou interferir no
              funcionamento do Serviço, da API ou dos sistemas dos nossos parceiros.
            </li>
          </ul>
          <p>
            Podemos cooperar com autoridades competentes quando houver ordem judicial ou obrigação
            legal, nos termos da <NextLink href="/privacidade">Política de Privacidade</NextLink>.
          </p>
        </>
      ),
    },
    {
      id: "limitacoes",
      titulo: "Limitações do Serviço",
      conteudo: (
        <>
          <ul>
            <li>
              <strong>Não garantimos que uma plataforma específica aceite o número.</strong> Cada
              aplicativo decide, por critérios próprios, quais números aceita, e pode mudar essas
              regras a qualquer momento.
            </li>
            <li>
              Os números são temporários e podem ser reutilizados por terceiros depois de expirados.
              Por isso, não os use como forma permanente de acesso ou de recuperação de contas
              importantes: cadastre um e-mail ou outro método próprio de recuperação na plataforma.
            </li>
            <li>
              Não garantimos o recebimento de qualquer SMS em um prazo determinado. Quando o SMS não
              chega, a proteção é o reembolso automático ao saldo.
            </li>
            <li>
              O Serviço pode passar por manutenções, instabilidades ou indisponibilidade de parceiros
              de telecomunicação. Faremos o possível para restabelecê-lo rapidamente.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "api",
      titulo: "API",
      conteudo: (
        <>
          <p>
            O uso da API pública está sujeito a estes Termos e à documentação técnica. As chaves de
            API são pessoais e equivalem à sua senha: quem possuir a chave pode comprar números com o
            seu saldo. Aplicamos limites de requisição para proteger o Serviço e podemos revogar
            chaves usadas de forma abusiva ou contrária a estes Termos.
          </p>
        </>
      ),
    },
    {
      id: "suspensao",
      titulo: "Suspensão e encerramento",
      conteudo: (
        <>
          <ul>
            <li>
              Podemos suspender ou encerrar contas que violem estes Termos, apresentem indícios de
              fraude ou causem risco ao Serviço, a outros clientes ou a terceiros.
            </li>
            <li>
              Ao abrir uma <strong>contestação ou chargeback</strong> de um pagamento, a conta é
              suspensa e o saldo correspondente fica retido enquanto o caso é analisado. Se a
              contestação for indevida, a conta pode ser restabelecida; se for procedente ou
              fraudulenta, o saldo relativo ao pagamento contestado é estornado e a conta pode ser
              encerrada.
            </li>
            <li>
              Saldo vinculado a uso fraudulento ou ilícito pode ser retido, sem prejuízo das medidas
              legais cabíveis.
            </li>
            <li>
              Você pode excluir sua conta a qualquer momento pela página &quot;Minha conta&quot;. Na
              exclusão, seus dados pessoais são anonimizados e o saldo restante deixa de estar
              disponível. Se quiser usar o saldo ou pedir reembolso nos casos previstos, faça isso
              antes de excluir a conta.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "responsabilidade",
      titulo: "Responsabilidades",
      conteudo: (
        <>
          <p>
            Você é o único responsável pelo uso que faz dos números e dos códigos recebidos, pelas
            contas que cria ou verifica e pelo cumprimento das regras das plataformas de terceiros.
            Você concorda em nos isentar de prejuízos decorrentes de uso contrário a estes Termos ou à
            lei.
          </p>
          <p>
            Na máxima extensão permitida pela legislação, a responsabilidade da Hydra por danos
            relacionados a um pedido fica limitada ao valor pago por esse pedido. Não respondemos por
            decisões de plataformas de terceiros (como bloqueio ou recusa de contas), por perda de
            acesso a contas vinculadas a números temporários ou por lucros cessantes. Nada nestes
            Termos limita direitos garantidos pelo Código de Defesa do Consumidor.
          </p>
        </>
      ),
    },
    {
      id: "propriedade",
      titulo: "Propriedade intelectual",
      conteudo: (
        <p>
          A marca Hydra, o site, o painel, a API e seus conteúdos pertencem aos seus titulares e são
          protegidos por lei. Nomes e marcas de serviços de terceiros citados no site pertencem aos
          seus respectivos donos e são usados apenas para identificar os serviços; não há afiliação
          com a Hydra.
        </p>
      ),
    },
    {
      id: "alteracoes",
      titulo: "Alterações destes termos",
      conteudo: (
        <p>
          Podemos atualizar estes Termos para refletir mudanças no Serviço ou na legislação. A data
          da versão vigente fica no topo desta página. Mudanças relevantes serão comunicadas por
          e-mail ou aviso no painel antes de entrarem em vigor. Continuar usando o Serviço depois
          disso significa concordar com a nova versão.
        </p>
      ),
    },
    {
      id: "lei-foro",
      titulo: "Lei aplicável e foro",
      conteudo: (
        <p>
          Estes Termos são regidos pelas leis da República Federativa do Brasil. Fica eleito o foro
          do domicílio do consumidor para resolver eventuais controvérsias, sem prejuízo de tentarmos
          primeiro uma solução amigável pelo suporte.
        </p>
      ),
    },
    {
      id: "contato",
      titulo: "Contato",
      conteudo: (
        <p>
          Dúvidas, reclamações ou solicitações sobre estes Termos podem ser enviadas para {mailto} ou
          pela área de suporte do painel, para clientes logados.
        </p>
      ),
    },
  ];

  return (
    <DocumentoLegal
      caminho="/termos"
      titulo="Termos de Uso"
      resumo={
        <p>
          As regras para usar a Hydra: o que o Serviço oferece, como funcionam a carteira e os
          pedidos, o que é proibido e as responsabilidades de cada parte.
        </p>
      }
      secoes={secoes}
    />
  );
}
