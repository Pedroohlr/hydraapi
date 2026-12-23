"""Cliente HTTP da API da Hydra (só biblioteca padrão)."""

from __future__ import annotations

import json
import random
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Callable, Dict, Iterator, List, Optional, Sequence, Union, cast

from .erros import HydraError, erro_da_resposta
from .tipos import AcaoNumero, Catalogo, Lancamento, Numero, Pagina, Saldo

VERSAO = "0.1.0"
URL_PADRAO = "https://api.hydrapi.store/v1"

_STATUS_REPETIVEIS = {500, 502, 503, 504}

Lista = Union[str, Sequence[str], None]


def _juntar(valor: Lista) -> Optional[str]:
    if valor is None:
        return None
    if isinstance(valor, str):
        return valor
    return ",".join(valor)


class Hydra:
    """Cliente da API da Hydra.

    Exemplo::

        from hydra_sms import Hydra

        hydra = Hydra("hyd_live_...")
        numero = hydra.numeros.comprar(produto="whatsapp", servidor=1)
        atual = hydra.numeros.aguardar_sms(numero["id"])

    Args:
        api_key: ``hyd_live_...`` (produção) ou ``hyd_test_...`` (sandbox).
        base_url: URL base da API (padrão ``https://api.hydrapi.store/v1``).
        timeout: tempo máximo por requisição, em segundos (padrão 30).
        max_retries: novas tentativas em 429/5xx/falha de rede (padrão 2).
        opener: ``urllib.request.OpenerDirector`` alternativo (proxy, testes).
    """

    def __init__(
        self,
        api_key: str,
        base_url: str = URL_PADRAO,
        timeout: float = 30.0,
        max_retries: int = 2,
        opener: Optional[Any] = None,
    ) -> None:
        if not isinstance(api_key, str) or not api_key.strip():
            raise ValueError("Informe a api_key (hyd_live_... ou hyd_test_...).")
        self._api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max(0, int(max_retries))
        self._opener = opener or urllib.request.build_opener()
        self._dormir: Callable[[float], None] = time.sleep
        self.numeros = Numeros(self)

    @property
    def modo(self) -> str:
        """``"teste"`` para chaves ``hyd_test_`` (sandbox), ``"live"`` para as demais."""
        return "teste" if self._api_key.startswith("hyd_test_") else "live"

    # ------------------------------------------------------------------ recursos

    def saldo(self) -> Saldo:
        """Saldo da carteira em centavos (fixo em R$ 1.000,00 no sandbox)."""
        return cast(Saldo, self._requisitar("GET", "/saldo")["data"])

    def catalogo(self, servidor: int = 1, produto: Optional[str] = None, pais: Optional[str] = None) -> Catalogo:
        """Serviços à venda no servidor, com preço e estoque. Preço em outro país exige ``produto``."""
        q = {"servidor": servidor, "produto": produto, "pais": pais}
        return cast(Catalogo, self._requisitar("GET", "/catalogo", query=q)["data"])

    def extrato(
        self,
        limite: Optional[int] = None,
        cursor: Optional[str] = None,
        tipo: Lista = None,
        desde: Optional[str] = None,
        ate: Optional[str] = None,
    ) -> Pagina:
        """Uma página do extrato da carteira (mais recente primeiro)."""
        q = {"limite": limite, "cursor": cursor, "tipo": _juntar(tipo), "desde": desde, "ate": ate}
        return self._pagina("/extrato", q)

    def extrato_todos(
        self,
        limite: Optional[int] = None,
        tipo: Lista = None,
        desde: Optional[str] = None,
        ate: Optional[str] = None,
    ) -> Iterator[Lancamento]:
        """Percorre todo o extrato, página por página."""
        q = {"limite": limite, "tipo": _juntar(tipo), "desde": desde, "ate": ate}
        return cast(Iterator[Lancamento], self._iterar("/extrato", q))

    # ------------------------------------------------------------------ internos

    def _pagina(self, caminho: str, query: Dict[str, Any]) -> Pagina:
        r = self._requisitar("GET", caminho, query=query)
        dados = r.get("data") or []
        paginacao = r.get("paginacao") or {"limite": len(dados), "tem_mais": False, "proximo_cursor": None}
        return {"data": dados, "paginacao": paginacao}

    def _iterar(self, caminho: str, query: Dict[str, Any]) -> Iterator[Any]:
        cursor: Optional[str] = None
        while True:
            p = self._pagina(caminho, {**query, "cursor": cursor})
            for item in p["data"]:
                yield item
            pg = p["paginacao"]
            if not (pg.get("tem_mais") and pg.get("proximo_cursor")):
                return
            cursor = pg["proximo_cursor"]

    def _requisitar(
        self,
        metodo: str,
        caminho: str,
        query: Optional[Dict[str, Any]] = None,
        corpo: Any = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Chamada com timeout e novas tentativas.

        Repete em falha de rede, 429 ``limite_requisicoes``, 409
        ``requisicao_em_andamento`` e 5xx — exceto POST sem Idempotency-Key, que
        só repete quando o servidor garantidamente não executou (429 de taxa).
        """
        qs = ""
        if query:
            limpos = {k: str(v) for k, v in query.items() if v is not None and v != ""}
            if limpos:
                qs = "?" + urllib.parse.urlencode(limpos)
        url = f"{self.base_url}{caminho}{qs}"
        seguro_repetir = metodo == "GET" or bool(idempotency_key)
        cabecalhos = {
            "X-Api-Key": self._api_key,
            "Accept": "application/json",
            # O padrão "Python-urllib" costuma ser barrado por firewalls de bots.
            "User-Agent": f"hydra-sms-python/{VERSAO}",
        }
        dados: Optional[bytes] = None
        if corpo is not None:
            dados = json.dumps(corpo).encode("utf-8")
            cabecalhos["Content-Type"] = "application/json"
        if idempotency_key:
            cabecalhos["Idempotency-Key"] = idempotency_key

        tentativa = 0
        while True:
            erro = self._tentar(url, metodo, cabecalhos, dados)
            if isinstance(erro, dict):
                return erro
            if erro.status == 0:
                repetivel = seguro_repetir
            else:
                repetivel = erro.codigo == "limite_requisicoes" or (
                    seguro_repetir
                    and (erro.status in _STATUS_REPETIVEIS or erro.codigo == "requisicao_em_andamento")
                )
            if not repetivel or tentativa >= self.max_retries:
                raise erro
            base = min(8.0, 0.5 * (2**tentativa))
            espera = min(60.0, erro.retry_after) if erro.retry_after is not None else base / 2 + random.random() * base / 2
            self._dormir(espera)
            tentativa += 1

    def _tentar(
        self, url: str, metodo: str, cabecalhos: Dict[str, str], dados: Optional[bytes]
    ) -> Union[Dict[str, Any], HydraError]:
        req = urllib.request.Request(url, data=dados, headers=cabecalhos, method=metodo)
        try:
            resposta = self._opener.open(req, timeout=self.timeout)
            with resposta:
                status = resposta.getcode() if hasattr(resposta, "getcode") else resposta.status
                corpo = resposta.read()
                headers = resposta.headers
        except urllib.error.HTTPError as e:
            try:
                corpo_erro = e.read() or b""
            except Exception:
                corpo_erro = b""
            return erro_da_resposta(e.code, corpo_erro, e.headers or {})
        except (socket.timeout, TimeoutError):
            return HydraError("tempo_esgotado", f"A API não respondeu em {self.timeout:g} s.")
        except urllib.error.URLError as e:
            if isinstance(e.reason, (socket.timeout, TimeoutError)):
                return HydraError("tempo_esgotado", f"A API não respondeu em {self.timeout:g} s.")
            return HydraError("erro_rede", f"Falha de rede ao chamar a API: {e.reason}")
        except OSError as e:
            return HydraError("erro_rede", f"Falha de rede ao chamar a API: {e}")

        if status < 200 or status >= 300:
            return erro_da_resposta(status, corpo, headers)
        try:
            json_ = json.loads(corpo.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            json_ = None
        if isinstance(json_, dict) and json_.get("ok") is True:
            return json_
        # 2xx fora do envelope: não repete (pode ter sido executado).
        raise HydraError(
            "resposta_invalida",
            f"Resposta inesperada da API (HTTP {status}).",
            status=status,
            request_id=headers.get("X-Request-Id") if headers is not None else None,
        )


class Numeros:
    """Operações em números virtuais: ``hydra.numeros.*``."""

    def __init__(self, cliente: Hydra) -> None:
        self._c = cliente

    def listar(
        self,
        limite: Optional[int] = None,
        cursor: Optional[str] = None,
        status: Lista = None,
        produto: Optional[str] = None,
        desde: Optional[str] = None,
        ate: Optional[str] = None,
    ) -> Pagina:
        """Uma página dos seus números (mais recente primeiro)."""
        q = {"limite": limite, "cursor": cursor, "status": _juntar(status), "produto": produto, "desde": desde, "ate": ate}
        return self._c._pagina("/numeros", q)

    def listar_todos(
        self,
        limite: Optional[int] = None,
        status: Lista = None,
        produto: Optional[str] = None,
        desde: Optional[str] = None,
        ate: Optional[str] = None,
    ) -> Iterator[Numero]:
        """Percorre todos os números, página por página."""
        q = {"limite": limite, "status": _juntar(status), "produto": produto, "desde": desde, "ate": ate}
        return cast(Iterator[Numero], self._c._iterar("/numeros", q))

    def comprar(
        self,
        produto: str,
        servidor: int,
        pais: Optional[str] = None,
        operadora: Optional[str] = None,
        ddd: Optional[int] = None,
        preco_maximo_centavos: Optional[int] = None,
        idempotency_key: Optional[str] = None,
    ) -> Numero:
        """Compra um número.

        Sempre envia ``Idempotency-Key`` (gerada se você não passar), então as
        novas tentativas automáticas nunca compram duas vezes.
        """
        corpo: Dict[str, Any] = {"produto": produto, "servidor": servidor}
        for k, v in (
            ("pais", pais),
            ("operadora", operadora),
            ("ddd", ddd),
            ("preco_maximo_centavos", preco_maximo_centavos),
        ):
            if v is not None:
                corpo[k] = v
        chave = idempotency_key or str(uuid.uuid4())
        r = self._c._requisitar("POST", "/numeros", corpo=corpo, idempotency_key=chave)
        return cast(Numero, r["data"])

    def obter(self, id: str) -> Numero:
        """Estado atual do número, com o SMS se já chegou."""
        return cast(Numero, self._c._requisitar("GET", f"/numeros/{urllib.parse.quote(id, safe='')}")["data"])

    def acao(self, id: str, acao: AcaoNumero) -> Numero:
        """Executa ``finish``, ``cancel``, ``ban`` ou ``resend``."""
        r = self._c._requisitar("POST", f"/numeros/{urllib.parse.quote(id, safe='')}/acoes", corpo={"acao": acao})
        return cast(Numero, r["data"])

    def concluir(self, id: str) -> Numero:
        """Conclui (já usou o código)."""
        return self.acao(id, "finish")

    def cancelar(self, id: str) -> Numero:
        """Cancela; sem SMS recebido, o valor volta para o saldo."""
        return self.acao(id, "cancel")

    def banir(self, id: str) -> Numero:
        """Reporta número com problema."""
        return self.acao(id, "ban")

    def reenviar(self, id: str) -> Numero:
        """Pede outro SMS no mesmo número."""
        return self.acao(id, "resend")

    def aguardar_sms(self, id: str, timeout: float = 20 * 60, intervalo: float = 5.0) -> Numero:
        """Consulta até chegar um SMS ou o número encerrar; devolve o último estado.

        Confira ``recebeu_sms``/``mensagens`` no retorno. Lança ``HydraError``
        com código ``tempo_esgotado`` se passar de ``timeout`` segundos.
        Em produção, prefira webhooks (``numero.sms_recebido``).
        """
        limite = time.monotonic() + timeout
        intervalo = max(1.0, intervalo)
        while True:
            n = self.obter(id)
            if n.get("recebeu_sms") or n.get("mensagens") or n.get("encerrado"):
                return n
            resta = limite - time.monotonic()
            if resta <= 0:
                raise HydraError("tempo_esgotado", "Nenhum SMS chegou dentro do tempo de espera.")
            self._c._dormir(min(intervalo, resta))


__all__: List[str] = ["Hydra", "Numeros", "URL_PADRAO", "VERSAO"]
