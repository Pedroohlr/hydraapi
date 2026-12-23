"""Testes do SDK. Rode em sdks/python com: python -m unittest discover -s tests"""

from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
import sys
import time
import unittest
import urllib.error
from email.message import Message
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from hydra_sms import Hydra, HydraError, HydraWebhookError, verificar_webhook  # noqa: E402

SEGREDO = "whsec_teste_123"

NUMERO: Dict[str, Any] = {
    "id": "cmabc1234567890",
    "produto": "whatsapp",
    "produto_nome": "WhatsApp",
    "servidor": 1,
    "servidor_nome": "Rota Brasil",
    "pais": "brazil",
    "operadora": None,
    "ddd": None,
    "telefone": "5511999990000",
    "status": "AGUARDANDO",
    "ativo": True,
    "encerrado": False,
    "recebeu_sms": False,
    "mensagens": [],
    "valor_centavos": 350,
    "moeda": "BRL",
    "estornado": False,
    "estornado_em": None,
    "motivo_estorno": None,
    "origem": "api",
    "criado_em": "2026-12-23T12:00:00.000Z",
    "expira_em": "2026-12-23T12:20:00.000Z",
    "sms_recebido_em": None,
    "atualizado_em": "2026-12-23T12:00:00.000Z",
}


def assinar(corpo: bytes, t: Optional[int] = None, segredo: str = SEGREDO) -> str:
    t = int(time.time()) if t is None else t
    v1 = hmac.new(segredo.encode(), f"{t}.".encode() + corpo, hashlib.sha256).hexdigest()
    return f"t={t},v1={v1}"


def _headers(extra: Optional[Dict[str, str]] = None) -> Message:
    m = Message()
    m["Content-Type"] = "application/json"
    for k, v in (extra or {}).items():
        m[k] = v
    return m


class RespostaFalsa:
    def __init__(self, status: int, corpo: bytes, headers: Message) -> None:
        self.status = status
        self._corpo = corpo
        self.headers = headers

    def getcode(self) -> int:
        return self.status

    def read(self) -> bytes:
        return self._corpo

    def __enter__(self) -> "RespostaFalsa":
        return self

    def __exit__(self, *a: Any) -> None:
        return None


class OpenerFalso:
    """Imita urllib: 2xx devolve resposta; não-2xx levanta HTTPError (como o opener padrão)."""

    def __init__(self, respostas: List[Any]) -> None:
        self.respostas = list(respostas)
        self.chamadas: List[Any] = []

    def open(self, req: Any, timeout: Optional[float] = None) -> RespostaFalsa:
        self.chamadas.append(req)
        r = self.respostas.pop(0)
        if isinstance(r, BaseException):
            raise r
        status = r.get("status", 200)
        corpo = r["corpo"] if isinstance(r["corpo"], bytes) else json.dumps(r["corpo"]).encode()
        headers = _headers(r.get("headers"))
        if status >= 400:
            raise urllib.error.HTTPError(req.full_url, status, "erro", headers, io.BytesIO(corpo))
        return RespostaFalsa(status, corpo, headers)


def cliente(respostas: List[Any], **kw: Any) -> "tuple[Hydra, OpenerFalso]":
    opener = OpenerFalso(respostas)
    h = Hydra(kw.pop("api_key", "hyd_live_x"), opener=opener, **kw)
    h._dormir = lambda s: None  # sem esperas reais nos testes
    return h, opener


def erro(codigo: str, status: int, **extra: Any) -> Dict[str, Any]:
    e = {"codigo": codigo, "mensagem": f"msg {codigo}", "request_id": "req_1", **extra}
    return {"status": status, "corpo": {"ok": False, "erro": e}}


class TestWebhook(unittest.TestCase):
    def test_assinatura_valida(self) -> None:
        corpo = json.dumps(
            {"id": "evt_1", "tipo": "numero.sms_recebido", "criado_em": "x", "modo": "live", "data": {"numero": NUMERO}}
        ).encode()
        ev = verificar_webhook(corpo, assinar(corpo), SEGREDO)
        self.assertEqual(ev["tipo"], "numero.sms_recebido")
        self.assertEqual(ev["data"]["numero"]["id"], NUMERO["id"])

    def test_corpo_str_com_acentos(self) -> None:
        texto = json.dumps({"data": {"mensagem": "Olá, ação!"}}, ensure_ascii=False)
        ev = verificar_webhook(texto, assinar(texto.encode("utf-8")), SEGREDO)
        self.assertEqual(ev["data"]["mensagem"], "Olá, ação!")

    def test_corpo_adulterado(self) -> None:
        corpo = b'{"id":"evt_3"}'
        with self.assertRaises(HydraWebhookError) as ctx:
            verificar_webhook(b'{"id":"evt_4"}', assinar(corpo), SEGREDO)
        self.assertEqual(ctx.exception.codigo, "assinatura_invalida")

    def test_segredo_errado(self) -> None:
        with self.assertRaises(HydraWebhookError) as ctx:
            verificar_webhook(b"{}", assinar(b"{}", segredo="whsec_outro"), SEGREDO)
        self.assertEqual(ctx.exception.codigo, "assinatura_invalida")

    def test_timestamp_expirado(self) -> None:
        t = int(time.time()) - 301
        with self.assertRaises(HydraWebhookError) as ctx:
            verificar_webhook(b"{}", assinar(b"{}", t), SEGREDO)
        self.assertEqual(ctx.exception.codigo, "timestamp_expirado")
        self.assertEqual(verificar_webhook(b"{}", assinar(b"{}", t), SEGREDO, tolerancia=600), {})

    def test_cabecalho_ausente_ou_malformado(self) -> None:
        with self.assertRaises(HydraWebhookError) as ctx:
            verificar_webhook(b"{}", None, SEGREDO)
        self.assertEqual(ctx.exception.codigo, "assinatura_ausente")
        with self.assertRaises(HydraWebhookError) as ctx:
            verificar_webhook(b"{}", "lixo", SEGREDO)
        self.assertEqual(ctx.exception.codigo, "assinatura_invalida")

    def test_varios_v1(self) -> None:
        t = int(time.time())
        bom = assinar(b"{}", t).split("v1=")[1]
        self.assertEqual(verificar_webhook(b"{}", f"t={t},v1={'0' * 64},v1={bom}", SEGREDO), {})


class TestErros(unittest.TestCase):
    def test_envelope_vira_hydra_error(self) -> None:
        h, op = cliente([erro("parametro_invalido", 422, campo="ddd")])
        with self.assertRaises(HydraError) as ctx:
            h.numeros.comprar(produto="whatsapp", servidor=1, ddd=5)
        e = ctx.exception
        self.assertEqual((e.codigo, e.status, e.request_id, e.campo), ("parametro_invalido", 422, "req_1", "ddd"))
        self.assertEqual(str(e), "msg parametro_invalido")
        self.assertEqual(len(op.chamadas), 1)

    def test_resposta_nao_json(self) -> None:
        h, _ = cliente([{"status": 502, "corpo": b"<html>", "headers": {"X-Request-Id": "req_h"}}], max_retries=0)
        with self.assertRaises(HydraError) as ctx:
            h.saldo()
        self.assertEqual((ctx.exception.codigo, ctx.exception.status, ctx.exception.request_id), ("erro_interno", 502, "req_h"))

    def test_429_limite_requisicoes_repete(self) -> None:
        r429 = erro("limite_requisicoes", 429)
        r429["headers"] = {"Retry-After": "1"}
        h, op = cliente([r429, {"corpo": {"ok": True, "data": {"saldo_centavos": 1000, "moeda": "BRL"}}}])
        esperas: List[float] = []
        h._dormir = esperas.append
        self.assertEqual(h.saldo()["saldo_centavos"], 1000)
        self.assertEqual(len(op.chamadas), 2)
        self.assertEqual(esperas, [1.0])
        self.assertEqual(op.chamadas[0].get_header("X-api-key"), "hyd_live_x")
        self.assertTrue(op.chamadas[0].get_header("User-agent").startswith("hydra-sms-python/"))

    def test_limite_diario_nao_repete(self) -> None:
        r = erro("limite_diario_atingido", 429)
        r["headers"] = {"Retry-After": "120"}
        h, op = cliente([r])
        with self.assertRaises(HydraError) as ctx:
            h.numeros.comprar(produto="x", servidor=1)
        self.assertEqual(ctx.exception.retry_after, 120.0)
        self.assertEqual(len(op.chamadas), 1)

    def test_compra_reusa_idempotency_key(self) -> None:
        h, op = cliente([erro("indisponivel_temporariamente", 503), {"status": 201, "corpo": {"ok": True, "data": NUMERO}}])
        n = h.numeros.comprar(produto="whatsapp", servidor=1)
        self.assertEqual(n["id"], NUMERO["id"])
        self.assertEqual(len(op.chamadas), 2)
        k1 = op.chamadas[0].get_header("Idempotency-key")
        self.assertRegex(k1, r"^[0-9a-f-]{36}$")
        self.assertEqual(op.chamadas[1].get_header("Idempotency-key"), k1)
        self.assertEqual(json.loads(op.chamadas[0].data), {"produto": "whatsapp", "servidor": 1})

    def test_acao_nao_repete_em_503(self) -> None:
        h, op = cliente([erro("indisponivel_temporariamente", 503)])
        with self.assertRaises(HydraError):
            h.numeros.cancelar("abc")
        self.assertEqual(len(op.chamadas), 1)
        self.assertTrue(op.chamadas[0].full_url.endswith("/numeros/abc/acoes"))
        self.assertEqual(json.loads(op.chamadas[0].data), {"acao": "cancel"})

    def test_falha_de_rede(self) -> None:
        falha = urllib.error.URLError(ConnectionRefusedError("recusada"))
        h, op = cliente([falha, falha], max_retries=1)
        with self.assertRaises(HydraError) as ctx:
            h.saldo()
        self.assertEqual((ctx.exception.codigo, ctx.exception.status), ("erro_rede", 0))
        self.assertEqual(len(op.chamadas), 2)


class TestPaginacao(unittest.TestCase):
    def test_listar_todos(self) -> None:
        h, op = cliente(
            [
                {"corpo": {"ok": True, "data": [NUMERO], "paginacao": {"limite": 1, "tem_mais": True, "proximo_cursor": "c2"}}},
                {"corpo": {"ok": True, "data": [{**NUMERO, "id": "n2"}], "paginacao": {"limite": 1, "tem_mais": False, "proximo_cursor": None}}},
            ],
            base_url="http://localhost:3000/api/v1/",
        )
        ids = [n["id"] for n in h.numeros.listar_todos(limite=1, status=["RECEBIDO", "CONCLUIDO"])]
        self.assertEqual(ids, [NUMERO["id"], "n2"])
        u1 = urlparse(op.chamadas[0].full_url)
        self.assertEqual(u1.path, "/api/v1/numeros")
        self.assertEqual(parse_qs(u1.query)["status"], ["RECEBIDO,CONCLUIDO"])
        self.assertEqual(parse_qs(urlparse(op.chamadas[1].full_url).query)["cursor"], ["c2"])

    def test_aguardar_sms(self) -> None:
        com_sms = {**NUMERO, "status": "RECEBIDO", "recebeu_sms": True, "mensagens": [{"codigo": "123456"}]}
        h, op = cliente([{"corpo": {"ok": True, "data": NUMERO}}, {"corpo": {"ok": True, "data": com_sms}}])
        n = h.numeros.aguardar_sms(NUMERO["id"], timeout=60, intervalo=1)
        self.assertEqual(n["mensagens"][0]["codigo"], "123456")
        self.assertEqual(len(op.chamadas), 2)

    def test_modo(self) -> None:
        self.assertEqual(Hydra("hyd_test_abc").modo, "teste")
        self.assertEqual(Hydra("hyd_live_abc").modo, "live")
        with self.assertRaises(ValueError):
            Hydra("")


if __name__ == "__main__":
    unittest.main()
