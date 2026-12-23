"""Erros do SDK."""

from __future__ import annotations

import json
import time
from email.utils import parsedate_to_datetime
from typing import Any, Mapping, Optional


class HydraError(Exception):
    """Erro de uma chamada à API (envelope ``{"ok": false, "erro": {...}}``) ou de transporte.

    Atributos:
        codigo: código estável (ex.: ``saldo_insuficiente``). Do próprio SDK:
            ``erro_rede``, ``tempo_esgotado`` e ``resposta_invalida``.
        status: status HTTP (0 quando não houve resposta).
        mensagem: texto em português, pronto para exibir.
        request_id: identificador da requisição — informe ao suporte.
        campo: campo inválido (erros 422).
        retry_after: segundos sugeridos pelo header ``Retry-After`` (429/503).
    """

    def __init__(
        self,
        codigo: str,
        mensagem: str,
        status: int = 0,
        request_id: Optional[str] = None,
        campo: Optional[str] = None,
        retry_after: Optional[float] = None,
    ) -> None:
        super().__init__(mensagem)
        self.codigo = codigo
        self.mensagem = mensagem
        self.status = status
        self.request_id = request_id
        self.campo = campo
        self.retry_after = retry_after

    def __repr__(self) -> str:
        return (
            f"HydraError(codigo={self.codigo!r}, status={self.status}, "
            f"mensagem={self.mensagem!r}, request_id={self.request_id!r})"
        )


class HydraWebhookError(Exception):
    """Assinatura de webhook ausente, inválida, expirada, ou corpo inválido.

    ``codigo``: ``assinatura_ausente``, ``assinatura_invalida``,
    ``timestamp_expirado`` ou ``corpo_invalido``.
    """

    def __init__(self, codigo: str, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo
        self.mensagem = mensagem


def ler_retry_after(valor: Optional[str]) -> Optional[float]:
    """Lê ``Retry-After`` em segundos ou como data HTTP."""
    if not valor:
        return None
    try:
        s = float(valor)
        return s if s >= 0 else None
    except ValueError:
        pass
    try:
        data = parsedate_to_datetime(valor)
        return max(0.0, data.timestamp() - time.time())
    except (TypeError, ValueError):
        return None


def erro_da_resposta(status: int, corpo: bytes, cabecalhos: Mapping[str, str]) -> HydraError:
    """Monta o ``HydraError`` a partir de uma resposta não-2xx."""
    retry_after = ler_retry_after(_cabecalho(cabecalhos, "Retry-After"))
    request_id_header = _cabecalho(cabecalhos, "X-Request-Id")
    dados: Any = None
    try:
        dados = json.loads(corpo.decode("utf-8")) if corpo else None
    except (ValueError, UnicodeDecodeError):
        dados = None
    erro = dados.get("erro") if isinstance(dados, dict) else None
    if isinstance(erro, dict) and isinstance(erro.get("codigo"), str):
        return HydraError(
            codigo=erro["codigo"],
            mensagem=erro.get("mensagem") if isinstance(erro.get("mensagem"), str) else f"Erro {status}",
            status=status,
            request_id=erro.get("request_id") if isinstance(erro.get("request_id"), str) else request_id_header,
            campo=erro.get("campo") if isinstance(erro.get("campo"), str) else None,
            retry_after=retry_after,
        )
    return HydraError(
        codigo="erro_interno" if status >= 500 else "resposta_invalida",
        mensagem=f"Resposta inesperada da API (HTTP {status}).",
        status=status,
        request_id=request_id_header,
        retry_after=retry_after,
    )


def _cabecalho(cabecalhos: Mapping[str, str], nome: str) -> Optional[str]:
    getter = getattr(cabecalhos, "get", None)
    if getter is None:
        return None
    valor = getter(nome)
    if valor is None:
        # Mapping comum (dict) não ignora maiúsculas/minúsculas.
        alvo = nome.lower()
        for k, v in dict(cabecalhos).items():
            if str(k).lower() == alvo:
                return str(v)
    return valor
