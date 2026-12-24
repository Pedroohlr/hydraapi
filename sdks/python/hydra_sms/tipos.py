"""Tipos (TypedDict) das respostas da API v1. Em tempo de execução são dicts comuns."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, TypedDict

StatusNumero = Literal[
    "CRIANDO", "AGUARDANDO", "RECEBIDO", "CONCLUIDO", "CANCELADO", "EXPIRADO", "REPORTADO", "FALHOU"
]
AcaoNumero = Literal["finish", "cancel", "ban", "resend"]
TipoLancamento = Literal["recarga", "compra", "estorno", "ajuste", "bonus"]
TipoEvento = Literal[
    "numero.sms_recebido",
    "numero.estornado",
    "numero.encerrado",
    "carteira.recarga_confirmada",
    "webhook.teste",
]


class Mensagem(TypedDict):
    codigo: Optional[str]
    texto: Optional[str]
    remetente: Optional[str]
    recebida_em: Optional[str]


class _NumeroBase(TypedDict):
    id: str
    produto: str
    produto_nome: str
    servidor: Optional[int]
    servidor_nome: Optional[str]
    pais: str
    operadora: Optional[str]
    ddd: Optional[int]
    telefone: Optional[str]
    status: StatusNumero
    ativo: bool
    encerrado: bool
    recebeu_sms: bool
    mensagens: List[Mensagem]
    valor_centavos: int
    moeda: str
    estornado: bool
    estornado_em: Optional[str]
    motivo_estorno: Optional[str]
    origem: str
    criado_em: str
    expira_em: Optional[str]
    cancelavel_em: Optional[str]
    cancelamento_automatico_em: Optional[str]
    sms_recebido_em: Optional[str]
    atualizado_em: str


class Numero(_NumeroBase, total=False):
    """Um número virtual comprado. Mesmo objeto de ``GET /numeros/:id``."""

    modo: str  # "teste" só no sandbox


class Saldo(TypedDict, total=False):
    saldo_centavos: int
    moeda: str
    modo: str


class ItemCatalogo(TypedDict):
    produto: str
    nome: str
    preco_centavos: int
    moeda: str
    estoque: int
    aceita_operadora: bool
    paises: List[str]


class Catalogo(TypedDict):
    servidor: int
    servidor_nome: str
    pais: str
    moeda: str
    opcoes: Dict[str, Any]
    itens: List[ItemCatalogo]


class Lancamento(TypedDict):
    id: str
    tipo: TipoLancamento
    valor_centavos: int
    saldo_depois_centavos: int
    moeda: str
    descricao: Optional[str]
    numero_id: Optional[str]
    criado_em: str


class Paginacao(TypedDict):
    limite: int
    tem_mais: bool
    proximo_cursor: Optional[str]


class Pagina(TypedDict):
    data: List[Any]
    paginacao: Paginacao


class EventoWebhook(TypedDict):
    """Corpo de um webhook. ``data`` depende de ``tipo``:

    - ``numero.*``: ``{"numero": Numero}``
    - ``carteira.recarga_confirmada``: ``{"valor_centavos", "saldo_centavos", "moeda"}``
    - ``webhook.teste``: livre
    """

    id: str
    tipo: TipoEvento
    criado_em: str
    modo: str  # "live" | "teste"
    data: Dict[str, Any]
