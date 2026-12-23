import type { CodigoErroCompra } from "./pedidos";

/**
 * Catálogo único de erros da API pública v1. É a fonte das respostas, da
 * tabela da documentação (`/docs`) e do OpenAPI — mudou aqui, muda nos três.
 *
 * Envelope de erro (sempre o mesmo):
 *   { "ok": false, "erro": { "codigo", "mensagem", "campo"?, "request_id" } }
 *
 * `codigo` é estável (integrações devem ramificar por ele); `mensagem` é
 * texto em português pronto para exibir e pode mudar.
 */

type DefinicaoErro = {
  status: number;
  /** Mensagem padrão, usada quando a rota não passa uma mais específica. */
  mensagem: string;
  /** Quando acontece e o que fazer — vai para a tabela da documentação. */
  descricao: string;
};

export const ERROS_API = {
  corpo_invalido: {
    status: 400,
    mensagem: "O corpo da requisição não é um JSON válido.",
    descricao: "Corpo ausente ou JSON malformado. Envie Content-Type: application/json.",
  },
  chave_idempotencia_invalida: {
    status: 400,
    mensagem: "O header Idempotency-Key deve ter de 1 a 255 caracteres visíveis (sem espaços).",
    descricao: "Idempotency-Key fora do formato aceito.",
  },
  nao_autenticado: {
    status: 401,
    mensagem: "Chave de API ausente, inválida ou revogada. Envie-a no header X-Api-Key.",
    descricao: "Header X-Api-Key ausente, chave revogada ou inexistente.",
  },
  saldo_insuficiente: {
    status: 402,
    mensagem: "Saldo insuficiente. Recarregue a carteira para continuar.",
    descricao: "A carteira não cobre o valor do número. Nada foi cobrado.",
  },
  conta_suspensa: {
    status: 403,
    mensagem: "Sua conta está suspensa para novas compras. Fale com o suporte.",
    descricao:
      "Conta suspensa: compras são recusadas, mas consultas e ações em pedidos existentes continuam liberadas.",
  },
  permissao_negada: {
    status: 403,
    mensagem: "Esta chave de API não tem permissão para esta operação.",
    descricao:
      "A chave não tem o escopo exigido (ex.: chave só de leitura tentando comprar). Crie uma chave com o escopo certo em Minha API.",
  },
  ip_nao_permitido: {
    status: 403,
    mensagem: "Esta chave de API não aceita requisições a partir deste endereço IP.",
    descricao: "A chave tem lista de IPs permitidos e o IP de origem não está nela.",
  },
  nao_encontrado: {
    status: 404,
    mensagem: "Recurso não encontrado.",
    descricao: "O pedido não existe ou pertence a outra conta, ou a rota não existe.",
  },
  acao_nao_permitida: {
    status: 409,
    mensagem: "Esta ação não é permitida no estado atual do pedido.",
    descricao:
      "A ação não cabe no status atual (ex.: cancelar um pedido já concluído, ou cancelar antes do tempo mínimo da rota).",
  },
  sem_estoque: {
    status: 409,
    mensagem: "Sem números disponíveis agora. Tente outro servidor ou aguarde alguns minutos.",
    descricao: "Não há números disponíveis para essa combinação no momento. Nada foi cobrado.",
  },
  preco_alterado: {
    status: 409,
    mensagem: "O preço subiu acima do valor máximo informado. Consulte o catálogo e tente de novo.",
    descricao:
      "O preço atual é maior que preco_maximo_centavos. Nada foi cobrado; consulte o catálogo e repita a compra.",
  },
  requisicao_em_andamento: {
    status: 409,
    mensagem:
      "Já existe uma requisição com esta Idempotency-Key em andamento. Aguarde e repita para obter o resultado.",
    descricao: "Outra requisição com a mesma Idempotency-Key ainda está sendo processada.",
  },
  parametro_invalido: {
    status: 422,
    mensagem: "Parâmetro inválido.",
    descricao: "Algum parâmetro não passou na validação. O campo `campo` indica qual.",
  },
  produto_indisponivel: {
    status: 422,
    mensagem: "Este serviço não está disponível para compra agora.",
    descricao: "O serviço não é vendido nesse servidor/país, ou foi pausado.",
  },
  idempotencia_conflito: {
    status: 422,
    mensagem:
      "Esta Idempotency-Key já foi usada com outros parâmetros. Gere uma chave nova para cada compra.",
    descricao: "A mesma Idempotency-Key foi reaproveitada com um corpo diferente.",
  },
  limite_requisicoes: {
    status: 429,
    mensagem: "Limite de requisições excedido. Aguarde e tente de novo.",
    descricao: "Excedeu o limite por minuto da rota. Respeite o header Retry-After.",
  },
  limite_conta: {
    status: 429,
    mensagem: "Limite da conta atingido (números simultâneos ou compras por dia).",
    descricao:
      "Limite antifraude da conta: números ativos ao mesmo tempo ou compras no dia. Conclua/cancele pedidos ou aguarde.",
  },
  limite_diario_atingido: {
    status: 429,
    mensagem: "O limite de gasto diário desta chave foi atingido. Ele renova à meia-noite (Brasília).",
    descricao:
      "As compras feitas hoje com esta chave chegaram ao teto definido nela. Nada foi cobrado. Ajuste o limite em Minha API ou aguarde o dia seguinte.",
  },
  erro_interno: {
    status: 500,
    mensagem: "Erro interno. Tente de novo; se persistir, informe o request_id ao suporte.",
    descricao: "Falha inesperada do nosso lado. Informe o request_id ao suporte.",
  },
  indisponivel_temporariamente: {
    status: 503,
    mensagem: "Serviço temporariamente indisponível. Tente de novo em instantes.",
    descricao:
      "Instabilidade momentânea na rede de números. Em compras, qualquer valor debitado já foi devolvido.",
  },
} as const satisfies Record<string, DefinicaoErro>;

export type CodigoErroApi = keyof typeof ERROS_API;

export type CorpoErroApi = {
  ok: false;
  erro: { codigo: CodigoErroApi; mensagem: string; campo?: string; request_id: string };
};

/** Erro "esperado" de uma rota: vira o envelope com o status do catálogo. */
export class ErroApi extends Error {
  readonly codigo: CodigoErroApi;
  readonly status: number;
  readonly campo?: string;
  readonly cabecalhos?: Record<string, string>;

  constructor(
    codigo: CodigoErroApi,
    mensagem?: string,
    extra?: { campo?: string; cabecalhos?: Record<string, string> },
  ) {
    super(mensagem ?? ERROS_API[codigo].mensagem);
    this.name = "ErroApi";
    this.codigo = codigo;
    this.status = ERROS_API[codigo].status;
    this.campo = extra?.campo;
    this.cabecalhos = extra?.cabecalhos;
  }
}

export function corpoErro(
  codigo: CodigoErroApi,
  mensagem: string,
  requestId: string,
  campo?: string,
): CorpoErroApi {
  return {
    ok: false,
    erro: { codigo, mensagem, ...(campo ? { campo } : {}), request_id: requestId },
  };
}

/** Código de erro de compra do núcleo → código público + status HTTP. */
const MAPA_COMPRA: Record<CodigoErroCompra, CodigoErroApi> = {
  saldo: "saldo_insuficiente",
  regra: "parametro_invalido",
  indisponivel: "produto_indisponivel",
  sem_estoque: "sem_estoque",
  preco_alterado: "preco_alterado",
  limite: "limite_conta",
  bloqueado: "conta_suspensa",
  fornecedor: "indisponivel_temporariamente",
};

export function erroDaCompra(codigo: CodigoErroCompra, mensagem: string): ErroApi {
  return new ErroApi(MAPA_COMPRA[codigo] ?? "erro_interno", mensagem || undefined);
}
