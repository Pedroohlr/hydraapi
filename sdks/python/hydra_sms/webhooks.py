"""Verificação de assinatura dos webhooks da Hydra."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import List, Optional, Tuple, Union, cast

from .erros import HydraWebhookError
from .tipos import EventoWebhook

TOLERANCIA_PADRAO = 300


def _ler_cabecalho(cabecalho: str) -> Optional[Tuple[int, List[str]]]:
    t: Optional[int] = None
    assinaturas: List[str] = []
    for parte in cabecalho.split(","):
        if "=" not in parte:
            continue
        k, v = parte.split("=", 1)
        k, v = k.strip(), v.strip()
        if k == "t" and v.isdigit():
            t = int(v)
        elif k == "v1" and v and all(c in "0123456789abcdefABCDEF" for c in v):
            assinaturas.append(v.lower())
    if t is None or not assinaturas:
        return None
    return t, assinaturas


def verificar_webhook(
    corpo_bruto: Union[bytes, bytearray, str],
    assinatura: Optional[str],
    segredo: str,
    tolerancia: int = TOLERANCIA_PADRAO,
    agora: Optional[int] = None,
) -> EventoWebhook:
    """Confere o header ``Hydra-Signature`` e devolve o evento (dict) já parseado.

    Use SEMPRE o corpo bruto, exatamente como chegou (``request.get_data()`` no
    Flask, ``await request.body()`` no FastAPI): reserializar o JSON muda bytes
    e invalida a assinatura.

    Args:
        corpo_bruto: corpo da requisição, em bytes (ou str UTF-8).
        assinatura: valor do header ``Hydra-Signature`` (``t=...,v1=...``).
        segredo: segredo do endpoint (``whsec_...``).
        tolerancia: diferença máxima, em segundos, entre ``t`` e agora (0 desliga).
        agora: relógio atual em segundos Unix (para testes).

    Raises:
        HydraWebhookError: assinatura ausente, inválida, expirada ou corpo inválido.
    """
    if not segredo:
        raise HydraWebhookError("assinatura_invalida", "Segredo do webhook (whsec_...) não informado.")
    if not assinatura:
        raise HydraWebhookError("assinatura_ausente", "Header Hydra-Signature ausente.")
    lido = _ler_cabecalho(assinatura)
    if lido is None:
        raise HydraWebhookError("assinatura_invalida", "Header Hydra-Signature malformado.")
    t, recebidas = lido

    relogio = int(time.time()) if agora is None else agora
    if tolerancia > 0 and abs(relogio - t) > tolerancia:
        raise HydraWebhookError("timestamp_expirado", "Assinatura fora da janela de tempo permitida.")

    if isinstance(corpo_bruto, str):
        corpo = corpo_bruto.encode("utf-8")
    elif isinstance(corpo_bruto, (bytes, bytearray)):
        corpo = bytes(corpo_bruto)
    else:
        raise HydraWebhookError("corpo_invalido", "Passe o corpo BRUTO da requisição (bytes ou str).")

    esperado = hmac.new(segredo.encode("utf-8"), f"{t}.".encode("ascii") + corpo, hashlib.sha256).hexdigest()
    ok = False
    for v in recebidas:
        # compare_digest: tempo constante.
        ok = hmac.compare_digest(esperado, v) or ok
    if not ok:
        raise HydraWebhookError("assinatura_invalida", "Assinatura do webhook não confere.")

    try:
        return cast(EventoWebhook, json.loads(corpo.decode("utf-8")))
    except (ValueError, UnicodeDecodeError):
        raise HydraWebhookError("corpo_invalido", "Corpo do webhook não é um JSON válido.") from None
