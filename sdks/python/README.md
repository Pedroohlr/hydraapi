# hydra-sms — SDK Python da Hydra

Cliente oficial da [API da Hydra](https://hydrapi.store/docs) para comprar números virtuais e receber
SMS de verificação. Python 3.9+, **só biblioteca padrão** (`urllib`, `json`, `hmac`, `hashlib`), com
type hints.

## Instalação

A publicação no PyPI sai em breve. Por enquanto, instale a partir desta pasta do repositório:

```bash
pip install /caminho/para/hydraapi/sdks/python
```

Ou copie a pasta `hydra_sms/` para dentro do seu projeto (não há dependências).

## Início rápido

```python
import os
from hydra_sms import Hydra

hydra = Hydra(os.environ["HYDRA_API_KEY"])

saldo = hydra.saldo()
print(f"Saldo: R$ {saldo['saldo_centavos'] / 100:.2f}")

catalogo = hydra.catalogo(servidor=1)
for item in catalogo["itens"][:5]:
    print(item["nome"], item["preco_centavos"], item["estoque"])
```

Parâmetros do construtor: `Hydra(api_key, base_url="https://api.hydrapi.store/v1", timeout=30.0,
max_retries=2, opener=None)`.

- `api_key`: `hyd_live_...` (produção) ou `hyd_test_...` (sandbox).
- `timeout`: segundos por requisição.
- `max_retries`: novas tentativas em 429, 5xx e falha de rede.
- `opener`: um `urllib.request.OpenerDirector` próprio (proxy, testes).

As respostas são `dict` comuns (com `TypedDict` para o editor completar os campos).

### Sandbox

Chaves `hyd_test_...` usam os mesmos endpoints sem dinheiro de verdade: o saldo é fixo, o SMS
"chega" alguns segundos depois da compra e nada é cobrado. `hydra.modo` vale `"teste"` ou `"live"`.
Os produtos especiais do sandbox estão na [documentação](https://hydrapi.store/docs).

## Comprar um número e esperar o SMS

```python
from hydra_sms import Hydra, HydraError

hydra = Hydra(os.environ["HYDRA_API_KEY"])

try:
    numero = hydra.numeros.comprar(
        produto="whatsapp",
        servidor=1,
        preco_maximo_centavos=500,  # opcional: não compra se o preço subir
    )
    print("Use este número:", numero["telefone"])

    # Consulta a cada 5 s até chegar o SMS ou o número encerrar (padrão: até 20 min).
    atual = hydra.numeros.aguardar_sms(numero["id"], timeout=600)

    if atual["recebeu_sms"]:
        print("Código:", atual["mensagens"][0]["codigo"])
        hydra.numeros.concluir(numero["id"])
    else:
        # Encerrou sem SMS: o valor volta automaticamente para o saldo.
        print("Sem SMS. Status:", atual["status"], "estornado:", atual["estornado"])
except HydraError as e:
    print(e.codigo, e.status, e.mensagem, e.request_id)
```

Outras ações: `cancelar(id)` (sem SMS, o valor volta), `banir(id)` (número com problema) e
`reenviar(id)` (descontinuado: o número é concluído quando o código chega, e a API responde 409).

**Idempotência:** `comprar` sempre envia `Idempotency-Key` (um `uuid4` se você não passar), então as
novas tentativas automáticas nunca compram duas vezes. Se o processo pode cair no meio da compra,
gere a chave antes, guarde-a e reutilize: `comprar(..., idempotency_key=minha_chave)`.

## Listas paginadas

```python
pagina = hydra.numeros.listar(limite=50, status=["RECEBIDO", "CONCLUIDO"])
print(len(pagina["data"]), pagina["paginacao"]["tem_mais"])

for numero in hydra.numeros.listar_todos(desde="2026-12-01"):
    print(numero["id"], numero["status"])

for lancamento in hydra.extrato_todos(tipo="recarga"):
    print(lancamento["criado_em"], lancamento["valor_centavos"])
```

## Erros

Toda falha vira `HydraError`, com `codigo` (estável: `saldo_insuficiente`, `sem_estoque`,
`permissao_negada`, `ip_nao_permitido`, `limite_diario_atingido`...), `status` (HTTP; 0 sem resposta),
`mensagem` (em português), `request_id` (informe ao suporte), `campo` (erros 422) e `retry_after`
(segundos, em 429/503). Códigos do próprio SDK: `erro_rede`, `tempo_esgotado` e `resposta_invalida`.

O SDK repete sozinho (com espera exponencial e respeitando `Retry-After`) em falha de rede, 429
`limite_requisicoes`, 409 `requisicao_em_andamento` e 5xx. Ações em números não são repetidas em
5xx/rede, para não executar duas vezes.

## Webhooks

Configure o endpoint em **Minha API** no painel e guarde o segredo (`whsec_...`). Cada entrega chega
com `Hydra-Event`, `Hydra-Delivery` e `Hydra-Signature`. Verifique com o **corpo bruto**:

```python
from hydra_sms import verificar_webhook, HydraWebhookError

evento = verificar_webhook(corpo_bruto, assinatura, segredo)  # tolerancia=300 por padrão
```

A comparação é em tempo constante (`hmac.compare_digest`) e a janela de tempo protege contra replay.
Se algo não bater, lança `HydraWebhookError` (`codigo`: `assinatura_ausente`, `assinatura_invalida`,
`timestamp_expirado` ou `corpo_invalido`).

Eventos: `numero.sms_recebido`, `numero.estornado`, `numero.encerrado` (com `data["numero"]`, igual
ao `GET /numeros/:id`), `carteira.recarga_confirmada` (`valor_centavos`, `saldo_centavos`, `moeda`) e
`webhook.teste`. Responda 2xx rápido e use `evento["id"]` para ignorar entregas repetidas.

### Flask

```python
import os
from flask import Flask, request
from hydra_sms import verificar_webhook, HydraWebhookError

app = Flask(__name__)
SEGREDO = os.environ["HYDRA_WEBHOOK_SECRET"]

@app.post("/webhooks/hydra")
def webhook_hydra():
    try:
        evento = verificar_webhook(request.get_data(), request.headers.get("Hydra-Signature"), SEGREDO)
    except HydraWebhookError:
        return "assinatura inválida", 400

    if evento["tipo"] == "numero.sms_recebido":
        numero = evento["data"]["numero"]
        print("SMS para", numero["telefone"], numero["mensagens"][0]["codigo"])
    return "", 200
```

### FastAPI

```python
import os
from fastapi import FastAPI, HTTPException, Request
from hydra_sms import verificar_webhook, HydraWebhookError

app = FastAPI()
SEGREDO = os.environ["HYDRA_WEBHOOK_SECRET"]

@app.post("/webhooks/hydra")
async def webhook_hydra(request: Request):
    corpo = await request.body()  # bytes brutos
    try:
        evento = verificar_webhook(corpo, request.headers.get("hydra-signature"), SEGREDO)
    except HydraWebhookError:
        raise HTTPException(status_code=400, detail="assinatura inválida")

    if evento["tipo"] == "carteira.recarga_confirmada":
        print("Recarga de", evento["data"]["valor_centavos"])
    return {"ok": True}
```

O cliente HTTP é síncrono. Em código assíncrono (FastAPI), chame-o com
`await asyncio.to_thread(hydra.numeros.obter, numero_id)` para não travar o loop.

## Desenvolvimento

```bash
python -m unittest discover -s tests
```
