/**
 * Constantes do admin compartilhadas entre server actions, páginas e
 * componentes client (arquivo "use server" só pode exportar funções async).
 */

/** Teto de um único ajuste manual de saldo. Acima disso, vários ajustes com motivo. */
export const TETO_AJUSTE_CENTAVOS = 100_000;

/** Chaves de antifraude/limites lidas pelo núcleo (`src/lib/pedidos.ts` / recarga). */
export const CHAVES_LIMITES = {
  limiteNumerosAtivos: "limite_numeros_ativos",
  limiteComprasDia: "limite_compras_dia",
  limiteRecargaDiaCentavos: "limite_recarga_dia_centavos",
  limiteRecargaDiaContaNovaCentavos: "limite_recarga_dia_conta_nova_centavos",
  diasContaNova: "dias_conta_nova",
} as const;

export const PADROES_LIMITES: Record<string, string> = {
  [CHAVES_LIMITES.limiteNumerosAtivos]: "5",
  [CHAVES_LIMITES.limiteComprasDia]: "50",
  [CHAVES_LIMITES.limiteRecargaDiaCentavos]: "200000",
  [CHAVES_LIMITES.limiteRecargaDiaContaNovaCentavos]: "30000",
  [CHAVES_LIMITES.diasContaNova]: "7",
};

/** Respostas prontas do suporte. Texto revisado, sem citar fornecedor. */
export const MACROS_SUPORTE: { id: string; rotulo: string; texto: string }[] = [
  {
    id: "sms-nao-chegou",
    rotulo: "SMS não chegou",
    texto:
      "Olá! Sentimos muito que o código não tenha chegado. Quando o SMS não chega dentro do prazo do número, o valor é devolvido automaticamente para a sua carteira — você pode conferir no extrato, em Carteira. Recomendamos tentar novamente com outra rota ou alguns minutos depois. Se o valor não aparecer no extrato, responda este chamado com o número do pedido que verificamos na hora.",
  },
  {
    id: "estorno-feito",
    rotulo: "Estorno realizado",
    texto:
      "Olá! Conferimos o seu pedido e devolvemos o valor integral para a sua carteira. O crédito já aparece no extrato e pode ser usado em uma nova compra. Qualquer dúvida, é só responder por aqui.",
  },
  {
    id: "pix-nao-creditou",
    rotulo: "Pix não creditou",
    texto:
      "Olá! Pagamentos via Pix costumam ser confirmados em poucos segundos, mas em alguns casos o banco leva alguns minutos para nos avisar. Verificamos aqui e o seu pagamento [está confirmado / ainda não foi confirmado pelo banco]. Se já se passaram mais de 30 minutos, envie por favor o comprovante (data, hora e valor) para conferirmos.",
  },
  {
    id: "reembolso",
    rotulo: "Reembolso",
    texto:
      "Olá! Recebemos o seu pedido de reembolso. O saldo não utilizado pode ser reembolsado para o mesmo meio de pagamento da recarga. O prazo para aparecer depende do banco ou da operadora do cartão (geralmente de 5 a 10 dias úteis). Confirma, por favor, que deseja seguir com o reembolso do valor de R$ [valor]?",
  },
];
