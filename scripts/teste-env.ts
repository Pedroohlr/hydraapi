/** Importado PRIMEIRO pelo teste: as libs leem o env ao carregar o módulo. */
process.env.MEUSMS_API_KEY ||= "chave-falsa-de-teste";
process.env.MEUSMS_API_BASE = "https://fornecedor.teste/api/v1";
delete process.env.STRIPE_SECRET_KEY;
delete process.env.ALERTA_WEBHOOK_URL;
delete process.env.ALERTA_TELEGRAM_BOT_TOKEN;
delete process.env.SMTP_HOST;
export {};
