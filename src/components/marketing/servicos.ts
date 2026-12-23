/**
 * Páginas públicas "número virtual para X". Conteúdo escrito à mão por
 * serviço (nada de template com o nome trocado — o Google trata isso como
 * conteúdo duplicado). `produto` é o identificador interno do catálogo
 * (ver SERVICOS_CONHECIDOS em `lib/dominio.ts`); `slug` é a URL pública.
 */

export type PerguntaFaq = { pergunta: string; resposta: string };

export type PaginaServico = {
  slug: string;
  produto: string;
  nome: string;
  /** Gênero do nome, para "do/da", "no/na" (a Shopee, a Microsoft). */
  feminino?: boolean;
  /** Usado no <title> e no H1. */
  titulo: string;
  descricao: string;
  /** Parágrafos de abertura. */
  intro: string[];
  /** Passo a passo específico do serviço. */
  passos: string[];
  /** Dicas práticas para o código chegar de primeira. */
  dicas: string[];
  faq: PerguntaFaq[];
};

export const PAGINAS_SERVICO: PaginaServico[] = [
  {
    slug: "whatsapp",
    produto: "whatsapp",
    nome: "WhatsApp",
    titulo: "Número virtual para WhatsApp",
    descricao:
      "Receba o código de verificação do WhatsApp num número virtual, sem usar seu chip pessoal. Pague só se o SMS chegar.",
    intro: [
      "O WhatsApp confirma o número de telefone com um código de 6 dígitos enviado por SMS. Com um número virtual da Hydra você recebe esse código no painel, sem precisar de um segundo chip.",
      "É uma boa opção para separar o WhatsApp do trabalho do pessoal, testar a integração de um atendimento ou ativar o app num aparelho que não tem linha própria.",
    ],
    passos: [
      "Crie sua conta na Hydra e adicione saldo por Pix ou cartão.",
      "Na loja, escolha WhatsApp e confirme o preço mostrado antes da compra.",
      "Abra o WhatsApp, informe o número recebido e peça o código por SMS (não por ligação).",
      "O código aparece no painel em tempo real. Copie e conclua a verificação.",
    ],
    dicas: [
      "Escolha \"Receber SMS\" na tela de verificação; a opção de ligação não chega ao número virtual.",
      "Se o app pedir para aguardar antes de reenviar, espere o contador zerar — pedir de novo antes disso não acelera.",
      "Ative a verificação em duas etapas do WhatsApp logo depois de entrar, para proteger o acesso.",
    ],
    faq: [
      {
        pergunta: "O número virtual funciona no WhatsApp Business?",
        resposta:
          "Sim. O processo de verificação do WhatsApp Business também usa SMS, então o código chega no painel do mesmo jeito.",
      },
      {
        pergunta: "Por quanto tempo o número fica comigo?",
        resposta:
          "O número fica reservado para você por cerca de 20 minutos, tempo de sobra para receber o código. Ele serve para a verificação, não como linha permanente.",
      },
      {
        pergunta: "E se o WhatsApp não enviar o código?",
        resposta:
          "Se nenhum SMS chegar dentro do prazo, o pedido é cancelado e o valor volta automaticamente para o seu saldo.",
      },
    ],
  },
  {
    slug: "telegram",
    produto: "telegram",
    nome: "Telegram",
    titulo: "Número virtual para Telegram",
    descricao:
      "Verifique o Telegram com um número virtual e receba o código por SMS no painel. Reembolso automático se o código não chegar.",
    intro: [
      "O Telegram usa o número de telefone como login e envia um código para confirmar que ele é seu. Um número virtual permite criar ou recuperar o acesso sem expor seu número pessoal para contatos e grupos.",
      "Desenvolvedores que mantêm bots e canais também usam números virtuais para separar o perfil de testes do perfil pessoal.",
    ],
    passos: [
      "Entre na Hydra e recarregue o saldo.",
      "Selecione Telegram na loja e confirme a compra.",
      "No app do Telegram, digite o número recebido com o código do país.",
      "Quando o Telegram oferecer o envio por SMS, o código aparece no seu painel em segundos.",
    ],
    dicas: [
      "Se o Telegram já estiver aberto em outro aparelho com esse número, o código pode ser enviado dentro do app em vez de SMS.",
      "Depois de entrar, configure uma senha de verificação em duas etapas nas configurações de privacidade.",
      "Em Privacidade, defina quem pode ver seu número para manter o perfil discreto.",
    ],
    faq: [
      {
        pergunta: "Posso usar o número virtual para criar um bot no Telegram?",
        resposta:
          "Bots são criados a partir de uma conta comum pelo @BotFather. Você pode verificar essa conta com um número virtual e depois criar os bots normalmente.",
      },
      {
        pergunta: "O código do Telegram demora para chegar?",
        resposta:
          "Normalmente chega em poucos segundos depois que o app envia o SMS. O painel atualiza sozinho, sem precisar recarregar a página.",
      },
      {
        pergunta: "Consigo receber mais de um código no mesmo número?",
        resposta:
          "Enquanto o número estiver ativo você pode pedir o reenvio do SMS pelo painel, caso o primeiro não tenha chegado.",
      },
    ],
  },
  {
    slug: "gmail",
    produto: "google",
    nome: "Google / Gmail",
    titulo: "Número virtual para Google e Gmail",
    descricao:
      "Receba o SMS de verificação do Google (Gmail, YouTube, Google Cloud) num número virtual. Só paga se o código chegar.",
    intro: [
      "O Google pode pedir a confirmação de um número de telefone ao criar uma conta do Gmail, ativar o YouTube ou configurar serviços como o Google Cloud. O código chega por SMS — e um número virtual resolve isso sem usar seu celular pessoal.",
      "Útil para quem cria contas de trabalho separadas, testa fluxos de cadastro de um aplicativo ou mantém ambientes de desenvolvimento isolados.",
    ],
    passos: [
      "Recarregue seu saldo na Hydra.",
      "Na loja, escolha \"Google / Gmail / YouTube\" e confirme a compra.",
      "Na tela do Google, informe o número recebido e peça o código por SMS.",
      "Copie o código do painel (formato G-123456) e conclua a verificação.",
    ],
    dicas: [
      "Digite o número no formato internacional, com o código do país.",
      "Depois de entrar, cadastre um e-mail de recuperação e ative uma chave de acesso ou app autenticador.",
      "O Google às vezes pula a verificação por telefone — nesse caso cancele o pedido e o valor volta para o saldo.",
    ],
    faq: [
      {
        pergunta: "Serve para Gmail e YouTube?",
        resposta:
          "Sim. Gmail, YouTube e os demais produtos usam a mesma Conta Google, então o código de verificação é o mesmo serviço na loja.",
      },
      {
        pergunta: "O Google disse que o número não pode ser usado. E agora?",
        resposta:
          "Se o Google recusar o número antes de enviar o SMS, cancele o pedido no painel e compre outro. Sem código recebido, não há cobrança.",
      },
      {
        pergunta: "O número fica vinculado à minha Conta Google para sempre?",
        resposta:
          "O número é temporário. Por isso recomendamos trocar a recuperação da conta para um e-mail ou autenticador seu logo depois de verificar.",
      },
    ],
  },
  {
    slug: "instagram",
    produto: "instagram",
    nome: "Instagram",
    titulo: "Número virtual para Instagram",
    descricao:
      "Verifique o Instagram com um número virtual e receba o código por SMS na hora. Reembolso automático se não chegar.",
    intro: [
      "Ao criar um perfil, o Instagram pode pedir um número de celular para enviar o código de confirmação. Com um número virtual você mantém seu número pessoal fora do perfil — útil para perfis de marca, portfólios e projetos.",
      "O código chega no painel da Hydra em tempo real, e você só paga se ele de fato chegar.",
    ],
    passos: [
      "Crie sua conta na Hydra e adicione saldo.",
      "Escolha Instagram na loja e confirme o preço.",
      "No cadastro do Instagram, selecione \"Celular\" e informe o número recebido.",
      "Copie o código de 6 dígitos que aparece no painel e finalize.",
    ],
    dicas: [
      "Faça o cadastro pelo app oficial; ele costuma enviar o SMS mais rápido que o navegador.",
      "Depois de entrar, adicione um e-mail seu ao perfil para não depender do número temporário.",
      "Ative a autenticação de dois fatores por app autenticador nas configurações de segurança.",
    ],
    faq: [
      {
        pergunta: "Posso usar para um perfil comercial?",
        resposta:
          "Sim, desde que o perfil seja seu ou da sua empresa. Recomendamos cadastrar um e-mail de recuperação logo depois.",
      },
      {
        pergunta: "O Instagram pediu o código de novo depois de uns dias. O que fazer?",
        resposta:
          "Números virtuais são temporários. Para não perder o acesso, troque o contato de recuperação para um e-mail seu assim que entrar.",
      },
      {
        pergunta: "Quanto tempo leva para o código chegar?",
        resposta:
          "Normalmente poucos segundos. Se não chegar dentro do prazo do pedido, o valor volta para o seu saldo automaticamente.",
      },
    ],
  },
  {
    slug: "facebook",
    produto: "facebook",
    nome: "Facebook",
    titulo: "Número virtual para Facebook",
    descricao:
      "Receba o código de confirmação do Facebook num número virtual, sem expor seu celular. Pague só se o SMS chegar.",
    intro: [
      "O Facebook envia um código por SMS para confirmar o cadastro ou um novo dispositivo. Com um número virtual você completa essa etapa sem vincular o seu número pessoal à conta.",
      "Agências e desenvolvedores usam esse recurso para configurar páginas e ambientes de teste do Meta for Developers em contas próprias.",
    ],
    passos: [
      "Adicione saldo na sua conta Hydra.",
      "Escolha Facebook na loja e confirme a compra.",
      "No Facebook, informe o número recebido como celular de contato.",
      "O código de confirmação aparece no painel; copie e confirme.",
    ],
    dicas: [
      "Informe o número com o código do país (+55 para números do Brasil).",
      "Após confirmar, cadastre também um e-mail na Central de Contas.",
      "Prefira um app autenticador para a autenticação de dois fatores.",
    ],
    faq: [
      {
        pergunta: "O mesmo número serve para Facebook e Instagram?",
        resposta:
          "Cada pedido é de um serviço específico. Para Instagram, compre o número no serviço Instagram — assim o preço e a disponibilidade ficam corretos.",
      },
      {
        pergunta: "O código não chegou. Perco o valor?",
        resposta:
          "Não. Se o SMS não chegar dentro do prazo, o pedido é cancelado e o valor volta automaticamente para o seu saldo.",
      },
      {
        pergunta: "Funciona para o Meta Business?",
        resposta:
          "A verificação por SMS do Meta Business usa o mesmo serviço do Facebook, desde que a conta seja sua ou da sua empresa.",
      },
    ],
  },
  {
    slug: "tiktok",
    produto: "tiktok",
    nome: "TikTok",
    titulo: "Número virtual para TikTok",
    descricao:
      "Verifique o TikTok com um número virtual e receba o código por SMS no painel. Reembolso automático se não chegar.",
    intro: [
      "No cadastro por telefone, o TikTok envia um código de 4 a 6 dígitos por SMS. Um número virtual permite criar o perfil sem informar seu número pessoal.",
      "Criadores que separam o perfil de conteúdo do perfil pessoal e equipes que testam campanhas em perfis próprios costumam usar essa opção.",
    ],
    passos: [
      "Recarregue o saldo na Hydra.",
      "Escolha TikTok na loja e confirme.",
      "No app, selecione cadastro por telefone e digite o número recebido.",
      "Copie o código que aparece no painel e finalize o cadastro.",
    ],
    dicas: [
      "Use o app oficial atualizado; versões antigas às vezes não disparam o SMS.",
      "Depois de entrar, vincule um e-mail ao perfil em Configurações > Conta.",
      "Se o TikTok pedir um captcha, resolva antes de solicitar o código.",
    ],
    faq: [
      {
        pergunta: "Posso usar o número para recuperar meu TikTok depois?",
        resposta:
          "O número é temporário. Para recuperar o acesso no futuro, vincule um e-mail seu ao perfil logo após o cadastro.",
      },
      {
        pergunta: "O código chega rápido?",
        resposta:
          "Na maioria dos casos, em segundos. O painel mostra o código assim que ele chega, sem recarregar a página.",
      },
      {
        pergunta: "E se o TikTok não aceitar o número?",
        resposta:
          "Cancele o pedido no painel antes de o código chegar: sem SMS recebido, o valor volta para o saldo.",
      },
    ],
  },
  {
    slug: "ifood",
    produto: "ifood",
    nome: "iFood",
    titulo: "Número virtual para iFood",
    descricao:
      "Receba o código do iFood num número virtual brasileiro, sem usar seu chip. Só paga se o SMS chegar.",
    intro: [
      "O iFood confirma o celular com um código por SMS no cadastro e ao entrar em um novo aparelho. Com um número virtual brasileiro você recebe esse código no painel da Hydra.",
      "Restaurantes e equipes que testam o fluxo de pedidos com um perfil próprio usam o número virtual para não misturar com o celular pessoal.",
    ],
    passos: [
      "Adicione saldo na Hydra.",
      "Escolha iFood na loja e confirme a compra.",
      "No app do iFood, informe o número recebido (DDD + número).",
      "Copie o código do painel e conclua o acesso.",
    ],
    dicas: [
      "O iFood pede o número no formato nacional: DDD e número, sem o +55.",
      "Peça o código por SMS; a opção por WhatsApp não chega a números virtuais.",
      "Cadastre um e-mail na conta para facilitar o acesso depois.",
    ],
    faq: [
      {
        pergunta: "O número é brasileiro?",
        resposta:
          "Sim. Para o iFood a loja oferece números do Brasil, que é o que o app aceita.",
      },
      {
        pergunta: "Posso usar o mesmo número para fazer pedidos depois?",
        resposta:
          "O número fica ativo por cerca de 20 minutos, só para a verificação. Depois disso, use o e-mail cadastrado para entrar.",
      },
      {
        pergunta: "O que acontece se o código não chegar?",
        resposta:
          "Sem SMS dentro do prazo, o pedido é cancelado e o valor volta automaticamente para o seu saldo.",
      },
    ],
  },
  {
    slug: "uber",
    produto: "uber",
    nome: "Uber",
    titulo: "Número virtual para Uber",
    descricao:
      "Verifique o Uber com um número virtual e receba o código por SMS no painel. Reembolso automático se não chegar.",
    intro: [
      "O Uber envia um código de 4 dígitos por SMS para confirmar o número no cadastro ou ao trocar de aparelho. Com um número virtual você completa a verificação pelo painel da Hydra.",
      "É uma forma prática de manter um perfil de trabalho separado do pessoal ou de testar integrações com o Uber em uma conta própria.",
    ],
    passos: [
      "Recarregue o saldo na Hydra.",
      "Escolha Uber na loja e confirme.",
      "No app do Uber, digite o número recebido.",
      "Copie o código de 4 dígitos do painel e confirme.",
    ],
    dicas: [
      "Mantenha o app aberto na tela do código enquanto ele chega.",
      "Cadastre um e-mail e um meio de pagamento seus antes de usar o perfil.",
      "Se o app oferecer o código por ligação, escolha SMS.",
    ],
    faq: [
      {
        pergunta: "Serve para o Uber Eats?",
        resposta:
          "O Uber Eats usa a mesma conta Uber, então a verificação é feita pelo serviço Uber na loja.",
      },
      {
        pergunta: "Motoristas podem usar?",
        resposta:
          "O cadastro de motorista exige dados e documentos pessoais verificados pelo Uber. O número virtual serve só para receber o código de confirmação de uma conta sua.",
      },
      {
        pergunta: "Quanto custa?",
        resposta:
          "O preço aparece nesta página e no painel antes da compra. Você só é cobrado se o código chegar.",
      },
    ],
  },
  {
    slug: "mercado-livre",
    produto: "mercado",
    nome: "Mercado Livre / Mercado Pago",
    titulo: "Número virtual para Mercado Livre e Mercado Pago",
    descricao:
      "Receba o código de verificação do Mercado Livre e do Mercado Pago num número virtual. Só paga se o SMS chegar.",
    intro: [
      "O Mercado Livre e o Mercado Pago confirmam o celular por SMS no cadastro e em acessos de novos aparelhos. Um número virtual permite receber esse código no painel sem usar seu chip pessoal.",
      "Vendedores que separam a conta da loja da conta pessoal e desenvolvedores que testam integrações em contas próprias usam essa opção.",
    ],
    passos: [
      "Adicione saldo na Hydra.",
      "Escolha \"Mercado Livre / Pago\" na loja e confirme.",
      "Informe o número recebido na tela de verificação do Mercado Livre ou Mercado Pago.",
      "Copie o código do painel e confirme.",
    ],
    dicas: [
      "As duas plataformas usam a mesma conta: verificar uma vale para a outra.",
      "O Mercado Pago pode pedir validação de identidade com documento — isso é separado do SMS.",
      "Mantenha um e-mail seu atualizado na conta para recuperar o acesso.",
    ],
    faq: [
      {
        pergunta: "Um número serve para Mercado Livre e Mercado Pago?",
        resposta:
          "Sim, as duas plataformas compartilham a mesma conta, e o serviço na loja cobre os dois.",
      },
      {
        pergunta: "Posso usar para abrir conta em nome de outra pessoa?",
        resposta:
          "Não. O número virtual deve ser usado apenas para verificar contas que são suas, com os seus dados.",
      },
      {
        pergunta: "E se o código não chegar?",
        resposta:
          "O valor volta automaticamente para o seu saldo se nenhum SMS chegar dentro do prazo.",
      },
    ],
  },
  {
    slug: "shopee",
    produto: "shopee",
    nome: "Shopee",
    feminino: true,
    titulo: "Número virtual para Shopee",
    descricao:
      "Verifique a Shopee com um número virtual e receba o código por SMS na hora. Reembolso automático se não chegar.",
    intro: [
      "A Shopee pede um número de celular para enviar o código de verificação no cadastro e em alguns acessos. Com um número virtual da Hydra você recebe esse código no painel.",
      "Lojistas que mantêm a conta de vendedor separada da conta de compras pessoal usam esse recurso com frequência.",
    ],
    passos: [
      "Recarregue o saldo na Hydra.",
      "Escolha Shopee na loja e confirme a compra.",
      "No app ou site da Shopee, informe o número recebido.",
      "Copie o código do painel e finalize a verificação.",
    ],
    dicas: [
      "Se aparecer um quebra-cabeça de segurança, complete antes de pedir o código.",
      "Peça o código por SMS; a opção por WhatsApp não chega a números virtuais.",
      "Depois de entrar, cadastre seu e-mail para recuperar a conta.",
    ],
    faq: [
      {
        pergunta: "Serve para a conta de vendedor?",
        resposta:
          "Sim, para receber o código de verificação de uma conta de vendedor sua. Documentos e dados fiscais continuam sendo os seus.",
      },
      {
        pergunta: "O número fica disponível depois?",
        resposta:
          "Não, ele é temporário (cerca de 20 minutos). Para acessos futuros, use o e-mail cadastrado na Shopee.",
      },
      {
        pergunta: "Quando sou cobrado?",
        resposta:
          "O valor fica reservado quando você compra e só é cobrado se o código chegar. Sem SMS, volta para o saldo.",
      },
    ],
  },
  {
    slug: "discord",
    produto: "discord",
    nome: "Discord",
    titulo: "Número virtual para Discord",
    descricao:
      "Receba o código de verificação do Discord num número virtual. Ideal para quem não quer expor o celular. Só paga se chegar.",
    intro: [
      "Alguns servidores do Discord exigem um número de telefone verificado para participar, e o Discord pode pedir a confirmação ao detectar um novo acesso. Com um número virtual você recebe o código sem vincular seu número pessoal.",
      "Também é comum entre desenvolvedores que mantêm uma conta separada para testar bots.",
    ],
    passos: [
      "Adicione saldo na Hydra.",
      "Escolha Discord na loja e confirme.",
      "No Discord, vá em Configurações > Minha conta > Telefone e informe o número recebido.",
      "Copie o código do painel e confirme.",
    ],
    dicas: [
      "Selecione o código do país correto no campo de telefone do Discord.",
      "Ative a autenticação em duas etapas com app autenticador, não por SMS.",
      "Se o Discord exibir um captcha, resolva antes de pedir o código.",
    ],
    faq: [
      {
        pergunta: "Posso usar para verificar uma conta de bot?",
        resposta:
          "Bots usam token, não telefone. O número verifica a sua conta de usuário, de onde você gerencia os bots no portal de desenvolvedores.",
      },
      {
        pergunta: "O número fica salvo na minha conta?",
        resposta:
          "Fica como telefone verificado, mas é temporário. Mantenha um e-mail seu e a autenticação em duas etapas para não depender dele.",
      },
      {
        pergunta: "Se o código não chegar, perco o valor?",
        resposta:
          "Não. Sem SMS dentro do prazo, o valor volta automaticamente para o seu saldo.",
      },
    ],
  },
  {
    slug: "microsoft",
    produto: "microsoft",
    nome: "Microsoft",
    feminino: true,
    titulo: "Número virtual para Microsoft (Outlook, Teams, Azure)",
    descricao:
      "Receba o SMS de verificação da Microsoft (Outlook, Teams, Azure, Xbox) num número virtual. Reembolso automático se não chegar.",
    intro: [
      "A conta Microsoft pode pedir a confirmação por SMS ao criar um e-mail no Outlook, ativar o Teams ou abrir uma assinatura de testes no Azure. Um número virtual permite completar essa etapa sem usar seu celular.",
      "Desenvolvedores costumam usar contas separadas para ambientes de teste no Azure, e o número virtual facilita essa separação.",
    ],
    passos: [
      "Recarregue o saldo na Hydra.",
      "Escolha Microsoft na loja e confirme a compra.",
      "Na tela da Microsoft, selecione o país e informe o número recebido.",
      "Copie o código do painel e conclua a verificação.",
    ],
    dicas: [
      "Selecione o país correto na lista antes de digitar o número.",
      "Depois de entrar, adicione o app Microsoft Authenticator como método principal.",
      "Para o Azure, o cartão de crédito usado na verificação de identidade precisa ser seu.",
    ],
    faq: [
      {
        pergunta: "Serve para Outlook, Teams e Xbox?",
        resposta:
          "Sim. Todos usam a mesma conta Microsoft, então a verificação é a mesma.",
      },
      {
        pergunta: "A Microsoft pediu outro método de verificação. E agora?",
        resposta:
          "Se a Microsoft não enviar o SMS, cancele o pedido no painel: sem código recebido, o valor volta para o saldo.",
      },
      {
        pergunta: "Posso manter esse número como método de recuperação?",
        resposta:
          "Não recomendamos, porque o número é temporário. Use um e-mail seu ou o app autenticador para recuperação.",
      },
    ],
  },
];

const POR_SLUG = new Map(PAGINAS_SERVICO.map((p) => [p.slug, p]));

export function paginaServico(slug: string): PaginaServico | undefined {
  return POR_SLUG.get(slug);
}

/** "do WhatsApp" / "da Shopee". */
export function doServico(p: PaginaServico): string {
  return `${p.feminino ? "da" : "do"} ${p.nome}`;
}

/** "no WhatsApp" / "na Shopee". */
export function noServico(p: PaginaServico): string {
  return `${p.feminino ? "na" : "no"} ${p.nome}`;
}
