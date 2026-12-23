"""SDK oficial da API da Hydra — números virtuais para receber SMS.

Só biblioteca padrão (Python 3.9+)::

    from hydra_sms import Hydra, HydraError, verificar_webhook
"""

from .cliente import URL_PADRAO, VERSAO, Hydra, Numeros
from .erros import HydraError, HydraWebhookError
from .webhooks import verificar_webhook

__version__ = VERSAO

__all__ = [
    "Hydra",
    "Numeros",
    "HydraError",
    "HydraWebhookError",
    "verificar_webhook",
    "URL_PADRAO",
    "VERSAO",
    "__version__",
]
