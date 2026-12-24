/** Tipos públicos da API v1 da Hydra (espelham as respostas JSON). */

export type Moeda = "BRL";
export type Servidor = 1 | 2 | 3;
export type ModoChave = "live" | "teste";

export type StatusNumero =
  | "CRIANDO"
  | "AGUARDANDO"
  | "RECEBIDO"
  | "CONCLUIDO"
  | "CANCELADO"
  | "EXPIRADO"
  | "REPORTADO"
  | "FALHOU";

export type MotivoEstorno =
  | "falha_na_compra"
  | "sem_sms"
  | "cancelado"
  | "expirado"
  | "reportado"
  | "numero_indisponivel"
  | "manual"
  | "outro";

export type AcaoNumero = "finish" | "cancel" | "ban" | "resend";

export interface Mensagem {
  codigo: string | null;
  texto: string | null;
  remetente: string | null;
  recebida_em: string | null;
}

/** Um número virtual comprado (pedido). Mesmo objeto de `GET /numeros/:id`. */
export interface Numero {
  id: string;
  produto: string;
  produto_nome: string;
  servidor: number | null;
  servidor_nome: string | null;
  pais: string;
  operadora: string | null;
  ddd: number | null;
  telefone: string | null;
  status: StatusNumero;
  ativo: boolean;
  encerrado: boolean;
  recebeu_sms: boolean;
  mensagens: Mensagem[];
  valor_centavos: number;
  moeda: Moeda;
  estornado: boolean;
  estornado_em: string | null;
  motivo_estorno: MotivoEstorno | null;
  origem: "api" | "web";
  criado_em: string;
  expira_em: string | null;
  /** A partir de quando `cancel` (e `ban` sem SMS) é aceito. */
  cancelavel_em: string | null;
  /** Cancelamento automático agendado pela preferência da conta. */
  cancelamento_automatico_em: string | null;
  sms_recebido_em: string | null;
  atualizado_em: string;
  /** Presente (e igual a "teste") só em pedidos do sandbox. */
  modo?: "teste";
}

export interface Saldo {
  saldo_centavos: number;
  moeda: Moeda;
  modo?: "teste";
}

export interface ItemCatalogo {
  produto: string;
  nome: string;
  preco_centavos: number;
  moeda: Moeda;
  estoque: number;
  aceita_operadora: boolean;
  paises: string[];
}

export interface Catalogo {
  servidor: Servidor;
  servidor_nome: string;
  pais: string;
  moeda: Moeda;
  opcoes: {
    operadoras: string[];
    aceita_ddd: boolean;
    acrescimo_ddd_pct: number | null;
  };
  itens: ItemCatalogo[];
}

export type TipoLancamento = "recarga" | "compra" | "estorno" | "ajuste" | "bonus";

export interface Lancamento {
  id: string;
  tipo: TipoLancamento;
  /** Positivo entra, negativo sai. */
  valor_centavos: number;
  saldo_depois_centavos: number;
  moeda: Moeda;
  descricao: string | null;
  numero_id: string | null;
  criado_em: string;
}

export interface Paginacao {
  limite: number;
  tem_mais: boolean;
  proximo_cursor: string | null;
}

export interface Pagina<T> {
  data: T[];
  paginacao: Paginacao;
}

/* ---------------------------------------------------------------- parâmetros */

export interface ParamsCatalogo {
  servidor?: Servidor;
  produto?: string;
  pais?: string;
}

/** Datas ISO 8601: `2026-12-01` (dia de Brasília) ou `2026-12-01T10:00:00-03:00`. */
export interface ParamsListarNumeros {
  limite?: number;
  cursor?: string;
  status?: StatusNumero | StatusNumero[];
  produto?: string;
  desde?: string;
  ate?: string;
}

export interface ParamsExtrato {
  limite?: number;
  cursor?: string;
  tipo?: TipoLancamento | TipoLancamento[];
  desde?: string;
  ate?: string;
}

export interface ParamsComprar {
  produto: string;
  servidor: Servidor;
  pais?: string;
  operadora?: string;
  ddd?: number;
  /** Recusa a compra (409 preco_alterado) se o preço atual passar disso. */
  preco_maximo_centavos?: number;
}

export interface OpcoesCompra {
  /** Repetir a mesma chave nunca compra duas vezes. Gerada automaticamente se omitida. */
  idempotencyKey?: string;
}

export interface OpcoesAguardar {
  /** Tempo máximo de espera (padrão: 20 min). */
  timeoutMs?: number;
  /** Intervalo entre consultas (padrão: 5 s; mínimo 1 s). */
  intervaloMs?: number;
  /** Cancela a espera. */
  signal?: AbortSignal;
}

/* ------------------------------------------------------------------ webhooks */

export type TipoEvento =
  | "numero.sms_recebido"
  | "numero.estornado"
  | "numero.encerrado"
  | "carteira.recarga_confirmada"
  | "webhook.teste";

interface EventoBase<T extends TipoEvento, D> {
  id: string;
  tipo: T;
  criado_em: string;
  modo: ModoChave;
  data: D;
}

export type EventoNumero = EventoBase<
  "numero.sms_recebido" | "numero.estornado" | "numero.encerrado",
  { numero: Numero }
>;

export type EventoRecarga = EventoBase<
  "carteira.recarga_confirmada",
  { valor_centavos: number; saldo_centavos: number | null; moeda: Moeda }
>;

export type EventoTeste = EventoBase<"webhook.teste", Record<string, unknown>>;

export type EventoWebhook = EventoNumero | EventoRecarga | EventoTeste;
