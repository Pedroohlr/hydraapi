import type { Bloco, Categoria, EmailMontado } from "./layout";

/**
 * Catálogo de todos os e-mails do sistema. Cada modelo é uma função pura dos
 * dados já formatados (strings prontas para exibir) — quem envia (index.ts)
 * busca no banco e formata; a prévia do admin usa `exemplo`.
 *
 * Tom: direto, em português do Brasil, sem jargão. Nunca citar o fornecedor.
 */

export type Ctx = { loja: string; url: (caminho: string) => string };

export type Grupo =
  | "Cadastro e acesso"
  | "Segurança da conta"
  | "Carteira e pagamentos"
  | "Pedidos"
  | "Suporte"
  | "Produtos"
  | "Equipe"
  | "Marketing";

export type Modelo<D> = {
  nome: string;
  grupo: Grupo;
  categoria: Categoria;
  /** Quando dispara — aparece na prévia do admin. */
  gatilho: string;
  exemplo: D;
  montar: (d: D, ctx: Ctx) => EmailMontado;
};

function modelo<D>(m: Modelo<D>): Modelo<D> {
  return m;
}

export function ola(nome: string | null | undefined) {
  const n = (nome ?? "").trim().split(/\s+/)[0];
  return n ? `Olá, ${n}!` : "Olá!";
}

const naoFoiVoce = (ctx: Ctx): Bloco[] => [
  {
    tipo: "aviso",
    tom: "perigo",
    texto: "Não reconhece esta ação? Troque sua senha agora e fale com o suporte — sua conta pode estar em risco.",
  },
  { tipo: "botao", texto: "Proteger minha conta", url: ctx.url("/esqueci-senha") },
];

export const MODELOS = {
  /* ------------------------------------------------------ cadastro e acesso */
  verificacao: modelo<{ nome: string; url: string }>({
    nome: "Confirme seu e-mail",
    grupo: "Cadastro e acesso",
    categoria: "transacional",
    gatilho: "Cadastro e botão “reenviar confirmação” em Minha conta.",
    exemplo: { nome: "Maria Souza", url: "https://hydrapi.store/verificar-email?token=exemplo" },
    montar: (d, ctx) => ({
      assunto: `Confirme seu e-mail no ${ctx.loja}`,
      previa: "Falta um clique para liberar recargas e compras.",
      titulo: "Confirme seu e-mail",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Que bom ter você no ${ctx.loja}! Para liberar recargas e compras, confirme que este e-mail é seu.` },
        { tipo: "botao", texto: "Confirmar meu e-mail", url: d.url },
        { tipo: "nota", texto: "O link vale por 48 horas e só pode ser usado uma vez." },
        { tipo: "nota", texto: "Não criou uma conta? Ignore esta mensagem — nada será feito." },
      ],
    }),
  }),

  boas_vindas: modelo<{ nome: string }>({
    nome: "Boas-vindas",
    grupo: "Cadastro e acesso",
    categoria: "transacional",
    gatilho: "Logo depois que o cliente confirma o e-mail.",
    exemplo: { nome: "Maria Souza" },
    montar: (d, ctx) => ({
      assunto: `Sua conta no ${ctx.loja} está pronta`,
      previa: "Veja como receber seu primeiro SMS em menos de um minuto.",
      titulo: "Bem-vindo(a) ao " + ctx.loja,
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Seu e-mail foi confirmado e a conta está liberada. Receber um código de verificação leva três passos:" },
        {
          tipo: "lista",
          itens: [
            "Adicione saldo na carteira, por Pix ou cartão. O valor entra na hora.",
            "Escolha o serviço (WhatsApp, Telegram, Google…) e compre um número.",
            "O código aparece na tela assim que o SMS chega. Se não chegar, o valor volta para o seu saldo automaticamente.",
          ],
        },
        { tipo: "botao", texto: "Comprar meu primeiro número", url: ctx.url("/app/comprar/numeros") },
        { tipo: "p", texto: "Desenvolvedor? Gere sua chave em Minha API e automatize tudo pela nossa API REST." },
        { tipo: "nota", texto: "Dúvidas? Abra um chamado em Suporte, dentro do painel. Respondemos rápido." },
      ],
    }),
  }),

  lembrete_verificacao: modelo<{ nome: string; url: string }>({
    nome: "Lembrete de confirmação",
    grupo: "Cadastro e acesso",
    categoria: "transacional",
    gatilho: "24 h após o cadastro, se o e-mail ainda não foi confirmado (uma única vez).",
    exemplo: { nome: "Maria Souza", url: "https://hydrapi.store/verificar-email?token=exemplo" },
    montar: (d, ctx) => ({
      assunto: "Falta só confirmar seu e-mail",
      previa: "Sua conta está quase pronta para usar.",
      titulo: "Sua conta está quase pronta",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Você criou sua conta no ${ctx.loja}, mas ainda não confirmou o e-mail. Sem a confirmação não é possível adicionar saldo.` },
        { tipo: "botao", texto: "Confirmar agora", url: d.url },
        { tipo: "nota", texto: "Este é um novo link, válido por 48 horas. Os anteriores deixaram de funcionar." },
      ],
    }),
  }),

  novo_acesso: modelo<{ nome: string; quando: string; ip: string; dispositivo: string }>({
    nome: "Novo acesso detectado",
    grupo: "Cadastro e acesso",
    categoria: "seguranca",
    gatilho: "Login a partir de um IP diferente do último acesso.",
    exemplo: { nome: "Maria Souza", quando: "23/12/2026 às 14:32", ip: "177.92.10.4", dispositivo: "Chrome no Windows" },
    montar: (d, ctx) => ({
      assunto: `Novo acesso à sua conta ${ctx.loja}`,
      previa: `Entraram na sua conta em ${d.quando}. Foi você?`,
      titulo: "Novo acesso à sua conta",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Detectamos uma entrada na sua conta a partir de um local diferente do habitual." },
        { tipo: "detalhes", linhas: [["Quando", d.quando], ["Endereço IP", d.ip], ["Dispositivo", d.dispositivo]] },
        { tipo: "p", texto: "Se foi você, pode ignorar este e-mail." },
        ...naoFoiVoce(ctx),
      ],
    }),
  }),

  /* ----------------------------------------------------- segurança da conta */
  recuperacao_senha: modelo<{ nome: string; url: string }>({
    nome: "Recuperação de senha",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Pedido em “Esqueci minha senha”.",
    exemplo: { nome: "Maria Souza", url: "https://hydrapi.store/redefinir-senha?token=exemplo" },
    montar: (d) => ({
      assunto: "Redefina sua senha",
      previa: "Link para criar uma nova senha — válido por 1 hora.",
      titulo: "Redefinir sua senha",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Recebemos um pedido para redefinir a senha da sua conta. Clique no botão para escolher uma nova." },
        { tipo: "botao", texto: "Criar nova senha", url: d.url },
        { tipo: "nota", texto: "O link vale por 1 hora e só pode ser usado uma vez." },
        { tipo: "nota", texto: "Não pediu? Ignore este e-mail — sua senha atual continua valendo." },
      ],
    }),
  }),

  senha_alterada: modelo<{ nome: string; quando: string }>({
    nome: "Senha alterada",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Troca de senha em Minha conta ou redefinição pelo link.",
    exemplo: { nome: "Maria Souza", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: "Sua senha foi alterada",
      previa: "Por segurança, as outras sessões foram encerradas.",
      titulo: "Sua senha foi alterada",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `A senha da sua conta foi alterada em ${d.quando}. Por segurança, todas as outras sessões abertas foram encerradas.` },
        { tipo: "p", texto: "Se foi você, não precisa fazer nada." },
        ...naoFoiVoce(ctx),
      ],
    }),
  }),

  troca_email_confirmar: modelo<{ nome: string; novoEmail: string; url: string }>({
    nome: "Confirmar novo e-mail",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Pedido de troca de e-mail em Minha conta (enviado ao endereço NOVO).",
    exemplo: { nome: "Maria Souza", novoEmail: "maria.nova@exemplo.com", url: "https://hydrapi.store/confirmar-email?token=exemplo" },
    montar: (d, ctx) => ({
      assunto: `Confirme seu novo e-mail no ${ctx.loja}`,
      previa: "Confirme para concluir a troca do e-mail da sua conta.",
      titulo: "Confirme seu novo e-mail",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Você pediu para usar ${d.novoEmail} como e-mail da sua conta. Confirme para concluir a troca.` },
        { tipo: "botao", texto: "Confirmar novo e-mail", url: d.url },
        { tipo: "nota", texto: "O link vale por 24 horas. Até lá, o e-mail antigo continua valendo para entrar." },
        { tipo: "nota", texto: "Não pediu esta troca? Ignore esta mensagem." },
      ],
    }),
  }),

  email_alterado: modelo<{ nome: string; novoEmail: string; quando: string }>({
    nome: "E-mail da conta alterado",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Troca de e-mail concluída (enviado ao endereço ANTIGO).",
    exemplo: { nome: "Maria Souza", novoEmail: "ma***@exemplo.com", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: "O e-mail da sua conta foi alterado",
      previa: `A partir de agora, sua conta usa ${d.novoEmail}.`,
      titulo: "O e-mail da sua conta mudou",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Em ${d.quando}, o e-mail de acesso da sua conta foi trocado para ${d.novoEmail}. Este endereço não receberá mais nossas mensagens.` },
        ...naoFoiVoce(ctx),
      ],
    }),
  }),

  sessoes_encerradas: modelo<{ nome: string; quando: string }>({
    nome: "Saiu de todos os dispositivos",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Cliente usa “encerrar outras sessões” em Minha conta.",
    exemplo: { nome: "Maria Souza", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: "Outras sessões da sua conta foram encerradas",
      previa: "Só o dispositivo que você está usando continua conectado.",
      titulo: "Sessões encerradas",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Em ${d.quando}, todas as sessões da sua conta foram encerradas, exceto a do dispositivo usado para fazer o pedido.` },
        ...naoFoiVoce(ctx),
      ],
    }),
  }),

  chave_api_criada: modelo<{ nome: string; nomeChave: string; prefixo: string; quando: string }>({
    nome: "Chave de API criada",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Nova chave gerada em Minha API.",
    exemplo: { nome: "Maria Souza", nomeChave: "Servidor de produção", prefixo: "hyd_live_a1b2…", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: "Nova chave de API criada",
      previa: `A chave “${d.nomeChave}” já pode usar seu saldo.`,
      titulo: "Nova chave de API",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Uma nova chave de API foi criada na sua conta. Ela tem acesso ao seu saldo e pode comprar números." },
        { tipo: "detalhes", linhas: [["Nome", d.nomeChave], ["Início da chave", d.prefixo], ["Criada em", d.quando]] },
        { tipo: "aviso", tom: "alerta", texto: "Guarde a chave em local seguro e nunca a publique em código aberto. Se vazar, revogue em Minha API." },
        { tipo: "botao", texto: "Gerenciar chaves", url: ctx.url("/app/api") },
      ],
    }),
  }),

  chave_api_revogada: modelo<{ nome: string; nomeChave: string; prefixo: string; quando: string }>({
    nome: "Chave de API revogada",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Chave revogada em Minha API.",
    exemplo: { nome: "Maria Souza", nomeChave: "Servidor de produção", prefixo: "hyd_live_a1b2…", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: "Chave de API revogada",
      previa: `A chave “${d.nomeChave}” não funciona mais.`,
      titulo: "Chave de API revogada",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "A chave abaixo foi revogada. Integrações que ainda a usam vão receber erro de autenticação." },
        { tipo: "detalhes", linhas: [["Nome", d.nomeChave], ["Início da chave", d.prefixo], ["Revogada em", d.quando]] },
        { tipo: "botao", texto: "Ver minhas chaves", url: ctx.url("/app/api") },
        { tipo: "nota", texto: "Não foi você? Troque sua senha e revise suas chaves imediatamente." },
      ],
    }),
  }),

  conta_excluida: modelo<{ nome: string; quando: string }>({
    nome: "Conta excluída",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Cliente exclui a própria conta em Minha conta.",
    exemplo: { nome: "Maria Souza", quando: "23/12/2026 às 14:32" },
    montar: (d, ctx) => ({
      assunto: `Sua conta no ${ctx.loja} foi excluída`,
      previa: "Seus dados pessoais foram removidos.",
      titulo: "Conta excluída",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Sua conta foi excluída em ${d.quando}. Seus dados pessoais foram removidos e não é mais possível entrar com este e-mail.` },
        { tipo: "p", texto: "Registros financeiros (recargas e compras) são mantidos de forma anonimizada pelo prazo exigido pela legislação fiscal." },
        { tipo: "p", texto: `Obrigado por ter usado o ${ctx.loja}. Se quiser voltar, é só criar uma conta nova.` },
        { tipo: "nota", texto: "Não pediu a exclusão? Responda pelo e-mail de contato abaixo o quanto antes." },
      ],
    }),
  }),

  conta_suspensa: modelo<{ nome: string; motivo: string | null }>({
    nome: "Conta suspensa",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Bloqueio pelo admin ou por contestação de pagamento (chargeback).",
    exemplo: { nome: "Maria Souza", motivo: "Contestação de pagamento em análise." },
    montar: (d, ctx) => ({
      assunto: "Sua conta foi suspensa",
      previa: "Compras e recargas estão temporariamente bloqueadas.",
      titulo: "Sua conta foi suspensa",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Sua conta foi suspensa e, por enquanto, não pode fazer compras nem recargas. Você ainda consegue entrar e consultar seu histórico." },
        ...(d.motivo ? [{ tipo: "detalhes", linhas: [["Motivo", d.motivo]] } as Bloco] : []),
        { tipo: "p", texto: "Se acredita que houve um engano, fale com o suporte pelo painel. Vamos analisar o seu caso." },
        { tipo: "botao", texto: "Falar com o suporte", url: ctx.url("/app/suporte/novo") },
      ],
    }),
  }),

  conta_reativada: modelo<{ nome: string }>({
    nome: "Conta reativada",
    grupo: "Segurança da conta",
    categoria: "seguranca",
    gatilho: "Desbloqueio pelo admin.",
    exemplo: { nome: "Maria Souza" },
    montar: (d, ctx) => ({
      assunto: "Sua conta foi reativada",
      previa: "Compras e recargas estão liberadas novamente.",
      titulo: "Conta reativada",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "aviso", tom: "sucesso", texto: "Tudo certo: sua conta voltou a funcionar normalmente." },
        { tipo: "p", texto: "Compras e recargas estão liberadas de novo. Por segurança, entre novamente no painel." },
        { tipo: "botao", texto: "Entrar no painel", url: ctx.url("/entrar") },
      ],
    }),
  }),

  /* -------------------------------------------------- carteira e pagamentos */
  recibo_recarga: modelo<{ nome: string; valor: string; metodo: string; quando: string; codigo: string; saldo: string }>({
    nome: "Recibo de recarga",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Pagamento confirmado pela Stripe (cartão ou Pix).",
    exemplo: { nome: "Maria Souza", valor: "R$ 50,00", metodo: "Pix", quando: "23/12/2026 às 14:32", codigo: "cmj8x2…", saldo: "R$ 62,40" },
    montar: (d, ctx) => ({
      assunto: `Recarga de ${d.valor} confirmada`,
      previa: `${d.valor} já estão disponíveis no seu saldo.`,
      titulo: "Recarga confirmada",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "destaque", rotulo: "Valor creditado", valor: d.valor },
        { tipo: "detalhes", linhas: [["Forma de pagamento", d.metodo], ["Data", d.quando], ["Saldo atual", d.saldo], ["Código da recarga", d.codigo]] },
        { tipo: "botao", texto: "Comprar um número", url: ctx.url("/app/comprar/numeros") },
        { tipo: "nota", texto: "Guarde este e-mail como comprovante. O recibo também fica disponível em Carteira." },
      ],
    }),
  }),

  pagamento_falhou: modelo<{ nome: string; valor: string; metodo: string }>({
    nome: "Pagamento não concluído",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Pix ou boleto não compensou (pagamento assíncrono falhou).",
    exemplo: { nome: "Maria Souza", valor: "R$ 50,00", metodo: "Pix" },
    montar: (d, ctx) => ({
      assunto: "Sua recarga não foi concluída",
      previa: "O pagamento não foi confirmado e nenhum valor foi cobrado.",
      titulo: "Pagamento não concluído",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Sua recarga de ${d.valor} via ${d.metodo} não foi confirmada pelo banco, então nenhum valor entrou no seu saldo.` },
        { tipo: "p", texto: "Se o valor saiu da sua conta, ele é devolvido automaticamente pelo banco. Você pode tentar de novo agora mesmo." },
        { tipo: "botao", texto: "Tentar novamente", url: ctx.url("/app/carteira") },
      ],
    }),
  }),

  checkout_abandonado: modelo<{ nome: string; valor: string }>({
    nome: "Recarga não finalizada",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Checkout expirou sem pagamento (no máximo 1 aviso por dia).",
    exemplo: { nome: "Maria Souza", valor: "R$ 50,00" },
    montar: (d, ctx) => ({
      assunto: "Sua recarga ficou pela metade",
      previa: "O link de pagamento expirou. Gere um novo em segundos.",
      titulo: "Sua recarga não foi finalizada",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Você começou uma recarga de ${d.valor}, mas o pagamento não foi concluído e o link expirou. Nada foi cobrado.` },
        { tipo: "p", texto: "Teve algum problema? Pix costuma ser confirmado em segundos, e você também pode pagar com cartão." },
        { tipo: "botao", texto: "Fazer a recarga", url: ctx.url("/app/carteira") },
        { tipo: "nota", texto: "Se algo deu errado no pagamento, conte para a gente pelo suporte." },
      ],
    }),
  }),

  reembolso: modelo<{ nome: string; valor: string; debitado: string; total: boolean }>({
    nome: "Reembolso processado",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Recarga reembolsada (total ou parcial) pela Stripe.",
    exemplo: { nome: "Maria Souza", valor: "R$ 50,00", debitado: "R$ 50,00", total: true },
    montar: (d, ctx) => ({
      assunto: `Reembolso de ${d.valor} processado`,
      previa: "O valor volta para o seu meio de pagamento original.",
      titulo: d.total ? "Reembolso processado" : "Reembolso parcial processado",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Processamos o reembolso de ${d.valor} da sua recarga. O valor volta para o meio de pagamento usado (cartão ou conta do Pix).` },
        { tipo: "detalhes", linhas: [["Valor reembolsado", d.valor], ["Descontado do saldo", d.debitado]] },
        { tipo: "nota", texto: "No cartão, o estorno pode levar até 2 faturas para aparecer, conforme o banco emissor. No Pix, costuma ser imediato." },
        { tipo: "botao", texto: "Ver extrato", url: ctx.url("/app/carteira") },
      ],
    }),
  }),

  saldo_baixo: modelo<{ nome: string; saldo: string; limite: string }>({
    nome: "Saldo baixo",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Saldo fica abaixo do limite escolhido pelo cliente em Minha conta (no máximo 1 por dia).",
    exemplo: { nome: "Maria Souza", saldo: "R$ 3,20", limite: "R$ 10,00" },
    montar: (d, ctx) => ({
      assunto: `Seu saldo está em ${d.saldo}`,
      previa: "Recarregue para não ficar sem números quando precisar.",
      titulo: "Seu saldo está acabando",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "destaque", rotulo: "Saldo atual", valor: d.saldo },
        { tipo: "p", texto: `Você pediu para ser avisado quando o saldo ficasse abaixo de ${d.limite}. Recarregue para não ficar sem números na hora em que precisar.` },
        { tipo: "botao", texto: "Recarregar agora", url: ctx.url("/app/carteira") },
        { tipo: "nota", texto: "Você pode mudar ou desligar este aviso em Minha conta → Notificações." },
      ],
    }),
  }),

  credito_bonus: modelo<{ nome: string; valor: string; motivo: string; saldo: string }>({
    nome: "Crédito adicionado",
    grupo: "Carteira e pagamentos",
    categoria: "transacional",
    gatilho: "Admin credita saldo (bônus ou ajuste positivo).",
    exemplo: { nome: "Maria Souza", valor: "R$ 5,00", motivo: "Bônus de boas-vindas", saldo: "R$ 17,40" },
    montar: (d, ctx) => ({
      assunto: `Você recebeu ${d.valor} de crédito`,
      previa: `${d.valor} foram adicionados ao seu saldo.`,
      titulo: "Crédito adicionado ao seu saldo",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "destaque", rotulo: "Crédito", valor: `+ ${d.valor}` },
        { tipo: "detalhes", linhas: [["Motivo", d.motivo], ["Saldo atual", d.saldo]] },
        { tipo: "botao", texto: "Usar meu saldo", url: ctx.url("/app/comprar/numeros") },
      ],
    }),
  }),

  /* ------------------------------------------------------------- pedidos */
  estorno_automatico: modelo<{ nome: string; servico: string; numero: string; valor: string; motivo: string; saldo: string }>({
    nome: "Estorno automático",
    grupo: "Pedidos",
    categoria: "transacional",
    gatilho: "Pedido feito pelo painel expirou sem SMS, foi cancelado ou falhou — o valor voltou ao saldo.",
    exemplo: { nome: "Maria Souza", servico: "WhatsApp", numero: "+55 11 97000-5001", valor: "R$ 1,90", motivo: "O SMS não chegou dentro do prazo", saldo: "R$ 12,40" },
    montar: (d, ctx) => ({
      assunto: `Devolvemos ${d.valor} ao seu saldo`,
      previa: `Pedido de ${d.servico}: ${d.motivo.toLowerCase()}.`,
      titulo: "Valor devolvido ao seu saldo",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Seu pedido de ${d.servico} não recebeu o código, então devolvemos o valor integral para o seu saldo. Você não paga por SMS que não chegou.` },
        { tipo: "detalhes", linhas: [["Serviço", d.servico], ["Número", d.numero], ["Motivo", d.motivo], ["Valor devolvido", d.valor], ["Saldo atual", d.saldo]] },
        { tipo: "p", texto: "Dica: tente outra rota ou outro país. A disponibilidade muda ao longo do dia." },
        { tipo: "botao", texto: "Tentar de novo", url: ctx.url("/app/comprar/numeros") },
      ],
    }),
  }),

  estorno_manual: modelo<{ nome: string; servico: string; valor: string; motivo: string; saldo: string }>({
    nome: "Estorno feito pelo suporte",
    grupo: "Pedidos",
    categoria: "transacional",
    gatilho: "Admin estorna um pedido manualmente.",
    exemplo: { nome: "Maria Souza", servico: "Telegram", valor: "R$ 1,20", motivo: "Código recebido estava inválido", saldo: "R$ 13,60" },
    montar: (d, ctx) => ({
      assunto: `Estorno de ${d.valor} no seu pedido de ${d.servico}`,
      previa: "Nossa equipe devolveu o valor ao seu saldo.",
      titulo: "Estorno realizado pela equipe",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Nossa equipe analisou seu pedido de ${d.servico} e devolveu o valor ao seu saldo.` },
        { tipo: "detalhes", linhas: [["Motivo", d.motivo], ["Valor devolvido", d.valor], ["Saldo atual", d.saldo]] },
        { tipo: "botao", texto: "Ver meus pedidos", url: ctx.url("/app/pedidos") },
      ],
    }),
  }),

  codigo_sms: modelo<{ nome: string; servico: string; numero: string; codigo: string; pedidoId: string }>({
    nome: "Código recebido",
    grupo: "Pedidos",
    categoria: "transacional",
    gatilho: "SMS chegou num pedido do painel — só se o cliente ligou a opção em Minha conta.",
    exemplo: { nome: "Maria Souza", servico: "WhatsApp", numero: "+55 11 97000-5001", codigo: "482913", pedidoId: "exemplo" },
    montar: (d, ctx) => ({
      assunto: `Seu código de ${d.servico}: ${d.codigo}`,
      previa: `Código ${d.codigo} recebido no número ${d.numero}.`,
      titulo: "Seu código chegou",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "destaque", rotulo: `Código de ${d.servico}`, valor: d.codigo, mono: true },
        { tipo: "detalhes", linhas: [["Número", d.numero]] },
        { tipo: "botao", texto: "Abrir pedido", url: ctx.url(`/app/pedidos/${encodeURIComponent(d.pedidoId)}`) },
        { tipo: "nota", texto: "Nunca compartilhe códigos com quem pedir por mensagem. Você pode desligar este aviso em Minha conta → Notificações." },
      ],
    }),
  }),

  /* ------------------------------------------------------------- suporte */
  ticket_aberto: modelo<{ nome: string; ticketId: string; assunto: string; protocolo: string }>({
    nome: "Chamado aberto",
    grupo: "Suporte",
    categoria: "transacional",
    gatilho: "Cliente abre um chamado.",
    exemplo: { nome: "Maria Souza", ticketId: "exemplo", assunto: "Código não chegou", protocolo: "#A1B2C3" },
    montar: (d, ctx) => ({
      assunto: `Recebemos seu chamado ${d.protocolo}`,
      previa: "Nossa equipe vai responder em breve.",
      titulo: "Recebemos seu chamado",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: "Seu chamado foi registrado e já está na fila da nossa equipe. Você recebe um e-mail assim que respondermos." },
        { tipo: "detalhes", linhas: [["Protocolo", d.protocolo], ["Assunto", d.assunto]] },
        { tipo: "botao", texto: "Acompanhar chamado", url: ctx.url(`/app/suporte/${encodeURIComponent(d.ticketId)}`) },
      ],
    }),
  }),

  ticket_respondido: modelo<{ nome: string; ticketId: string; assunto: string; trecho: string | null }>({
    nome: "Resposta no chamado",
    grupo: "Suporte",
    categoria: "transacional",
    gatilho: "Equipe responde um chamado.",
    exemplo: { nome: "Maria Souza", ticketId: "exemplo", assunto: "Código não chegou", trecho: "Olá! Verificamos o pedido e o valor já foi devolvido ao seu saldo…" },
    montar: (d, ctx) => ({
      assunto: `Respondemos seu chamado: ${d.assunto.slice(0, 60)}`,
      previa: d.trecho ?? "Veja a resposta da nossa equipe.",
      titulo: "Seu chamado foi respondido",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Nossa equipe respondeu o chamado “${d.assunto.slice(0, 140)}”.` },
        ...(d.trecho ? [{ tipo: "aviso", tom: "info", texto: d.trecho } as Bloco] : []),
        { tipo: "botao", texto: "Ver resposta completa", url: ctx.url(`/app/suporte/${encodeURIComponent(d.ticketId)}`) },
      ],
    }),
  }),

  ticket_encerrado: modelo<{ nome: string; ticketId: string; assunto: string }>({
    nome: "Chamado encerrado",
    grupo: "Suporte",
    categoria: "transacional",
    gatilho: "Equipe encerra um chamado.",
    exemplo: { nome: "Maria Souza", ticketId: "exemplo", assunto: "Código não chegou" },
    montar: (d, ctx) => ({
      assunto: `Chamado encerrado: ${d.assunto.slice(0, 60)}`,
      previa: "Ainda precisa de ajuda? É só reabrir.",
      titulo: "Chamado encerrado",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Encerramos o chamado “${d.assunto.slice(0, 140)}”. Esperamos ter resolvido!` },
        { tipo: "p", texto: "Se ainda precisar de ajuda com esse assunto, você pode reabrir o chamado pelo painel." },
        { tipo: "botao", texto: "Ver chamado", url: ctx.url(`/app/suporte/${encodeURIComponent(d.ticketId)}`) },
      ],
    }),
  }),

  /* ------------------------------------------------------------- produtos */
  lista_espera: modelo<{ nome: string; produto: string }>({
    nome: "Entrou na lista de espera",
    grupo: "Produtos",
    categoria: "transacional",
    gatilho: "Cliente clica em “Quero ser avisado” num produto em breve.",
    exemplo: { nome: "Maria Souza", produto: "Proxies" },
    montar: (d, ctx) => ({
      assunto: `Você está na lista de espera de ${d.produto}`,
      previa: "Avisaremos por e-mail assim que lançar.",
      titulo: "Você está na lista!",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Anotado: você será um dos primeiros a saber quando ${d.produto} chegar ao ${ctx.loja}. Mandaremos um único e-mail no lançamento.` },
        { tipo: "p", texto: "Enquanto isso, os números virtuais para SMS já estão disponíveis." },
        { tipo: "botao", texto: "Ver números disponíveis", url: ctx.url("/app/comprar/numeros") },
      ],
    }),
  }),

  produto_lancado: modelo<{ nome: string; produto: string; resumo: string; url: string }>({
    nome: "Produto lançado",
    grupo: "Produtos",
    categoria: "transacional",
    gatilho: "Admin muda um produto de “em breve” para ativo — vai para toda a lista de espera dele.",
    exemplo: { nome: "Maria Souza", produto: "Proxies", resumo: "Residencial, mobile, datacenter e IP fixo.", url: "https://hydrapi.store/app/comprar/proxies" },
    montar: (d, ctx) => ({
      assunto: `${d.produto} chegou ao ${ctx.loja}`,
      previa: `Você pediu para ser avisado: ${d.produto} já está disponível.`,
      titulo: `${d.produto} já está disponível`,
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "p", texto: `Você pediu para ser avisado — e chegou a hora. ${d.produto} já pode ser comprado no painel, usando o mesmo saldo da sua carteira.` },
        { tipo: "aviso", tom: "sucesso", texto: d.resumo },
        { tipo: "botao", texto: `Conhecer ${d.produto}`, url: d.url },
      ],
    }),
  }),

  /* ------------------------------------------------------------- equipe */
  admin_ticket: modelo<{ ticketId: string; assunto: string; cliente: string }>({
    nome: "Equipe: chamado aguardando",
    grupo: "Equipe",
    categoria: "equipe",
    gatilho: "Chamado novo ou nova mensagem do cliente (vai para EMAIL_SUPORTE_ADMIN).",
    exemplo: { ticketId: "exemplo", assunto: "Código não chegou", cliente: "ma***@exemplo.com" },
    montar: (d, ctx) => ({
      assunto: `[Suporte] ${d.assunto.slice(0, 80)}`,
      previa: `Chamado de ${d.cliente} aguardando resposta.`,
      titulo: "Chamado aguardando resposta",
      blocos: [
        { tipo: "detalhes", linhas: [["Cliente", d.cliente], ["Assunto", d.assunto.slice(0, 140)]] },
        { tipo: "botao", texto: "Responder", url: ctx.url(`/admin/suporte/${encodeURIComponent(d.ticketId)}`) },
      ],
    }),
  }),

  admin_disputa: modelo<{ valor: string; cliente: string; motivo: string; usuarioId: string }>({
    nome: "Equipe: contestação aberta",
    grupo: "Equipe",
    categoria: "equipe",
    gatilho: "Chargeback/disputa aberta na Stripe (a conta do cliente é suspensa).",
    exemplo: { valor: "R$ 100,00", cliente: "ma***@exemplo.com", motivo: "fraudulent", usuarioId: "exemplo" },
    montar: (d, ctx) => ({
      assunto: `[Disputa] ${d.valor} contestados`,
      previa: "Responda a disputa na Stripe dentro do prazo.",
      titulo: "Contestação de pagamento aberta",
      blocos: [
        { tipo: "aviso", tom: "perigo", texto: "Um cliente contestou um pagamento. A conta foi suspensa e o saldo retido automaticamente." },
        { tipo: "detalhes", linhas: [["Valor", d.valor], ["Cliente", d.cliente], ["Motivo informado", d.motivo]] },
        { tipo: "p", texto: "Envie as evidências pelo painel da Stripe dentro do prazo (pedidos, IP, SMS recebidos estão no detalhe do cliente)." },
        { tipo: "botao", texto: "Ver cliente", url: ctx.url(`/admin/usuarios/${encodeURIComponent(d.usuarioId)}`) },
      ],
    }),
  }),

  admin_alerta: modelo<{ nivel: string; titulo: string; detalhes: [string, string][] }>({
    nome: "Equipe: alerta operacional",
    grupo: "Equipe",
    categoria: "equipe",
    gatilho: "Alertas críticos: saldo baixo no fornecedor, cron parado, divergência no ledger etc.",
    exemplo: { nivel: "crítico", titulo: "Saldo no fornecedor abaixo do mínimo", detalhes: [["Saldo", "R$ 182,40"], ["Mínimo", "R$ 200,00"]] },
    montar: (d, ctx) => ({
      assunto: `[Alerta] ${d.titulo}`,
      previa: d.detalhes.map(([k, v]) => `${k}: ${v}`).join(" · ").slice(0, 120),
      titulo: d.titulo,
      blocos: [
        { tipo: "aviso", tom: d.nivel === "crítico" ? "perigo" : "alerta", texto: `Nível: ${d.nivel}` },
        ...(d.detalhes.length ? [{ tipo: "detalhes", linhas: d.detalhes } as Bloco] : []),
        { tipo: "botao", texto: "Abrir painel", url: ctx.url("/admin") },
      ],
    }),
  }),

  admin_resumo_diario: modelo<{
    dia: string;
    linhas: [string, string][];
    destaques: string[];
  }>({
    nome: "Equipe: resumo diário",
    grupo: "Equipe",
    categoria: "equipe",
    gatilho: "Todo dia às 8h (Brasília), com os números do dia anterior.",
    exemplo: {
      dia: "22/12/2026",
      linhas: [
        ["Vendas", "184 · R$ 412,30"],
        ["Margem", "R$ 168,90 (41%)"],
        ["Recargas", "37 · R$ 1.250,00"],
        ["Novos clientes", "52"],
        ["Estornos", "21"],
        ["Taxa de SMS recebido", "88%"],
        ["Saldo no fornecedor", "R$ 523,40"],
        ["Saldo dos clientes (passivo)", "R$ 980,10"],
      ],
      destaques: ["2 chamados aguardando resposta"],
    },
    montar: (d, ctx) => ({
      assunto: `Resumo de ${d.dia}`,
      previa: d.linhas.slice(0, 3).map(([k, v]) => `${k}: ${v}`).join(" · "),
      titulo: `Resumo do dia ${d.dia}`,
      blocos: [
        { tipo: "detalhes", linhas: d.linhas },
        ...d.destaques.map((t) => ({ tipo: "aviso", tom: "alerta", texto: t }) as Bloco),
        { tipo: "botao", texto: "Abrir métricas", url: ctx.url("/admin") },
      ],
    }),
  }),

  /* ------------------------------------------------------------ marketing */
  reativacao: modelo<{ nome: string; saldo: string }>({
    nome: "Saldo parado",
    grupo: "Marketing",
    categoria: "marketing",
    gatilho: "Cliente com opt-in, saldo positivo e 30 dias sem comprar (no máximo 1 a cada 30 dias).",
    exemplo: { nome: "Maria Souza", saldo: "R$ 12,40" },
    montar: (d, ctx) => ({
      assunto: `Você ainda tem ${d.saldo} no ${ctx.loja}`,
      previa: "Seu saldo continua disponível para usar quando quiser.",
      titulo: "Seu saldo está esperando por você",
      saudacao: ola(d.nome),
      blocos: [
        { tipo: "destaque", rotulo: "Saldo disponível", valor: d.saldo },
        { tipo: "p", texto: "Faz um tempo que você não aparece. Seu saldo continua aí — dá para receber vários códigos de verificação com ele." },
        { tipo: "botao", texto: "Usar meu saldo", url: ctx.url("/app/comprar/numeros") },
      ],
    }),
  }),

  campanha: modelo<{ nome: string; titulo: string; paragrafos: string[]; botao: { texto: string; url: string } | null }>({
    nome: "Novidades e promoções",
    grupo: "Marketing",
    categoria: "marketing",
    gatilho: "Enviado manualmente pelo admin em /admin/emails, só para quem aceitou receber.",
    exemplo: {
      nome: "Maria Souza",
      titulo: "Novos países disponíveis",
      paragrafos: ["Agora você pode receber SMS com números de Portugal, México e Colômbia.", "Os preços já estão na loja."],
      botao: { texto: "Ver a loja", url: "https://hydrapi.store/app/comprar/numeros" },
    },
    montar: (d) => ({
      assunto: d.titulo,
      previa: d.paragrafos[0]?.slice(0, 120) ?? d.titulo,
      titulo: d.titulo,
      saudacao: ola(d.nome),
      blocos: [
        ...d.paragrafos.map((t) => ({ tipo: "p", texto: t }) as Bloco),
        ...(d.botao ? [{ tipo: "botao", texto: d.botao.texto, url: d.botao.url } as Bloco] : []),
      ],
    }),
  }),
} as const;

export type IdModelo = keyof typeof MODELOS;
export type DadosDe<K extends IdModelo> = (typeof MODELOS)[K] extends Modelo<infer D> ? D : never;
export const IDS_MODELOS = Object.keys(MODELOS) as IdModelo[];
