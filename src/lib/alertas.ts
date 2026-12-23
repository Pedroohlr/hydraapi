import "server-only";
import { log } from "./log";

/**
 * Alertas operacionais para o dono do negócio (fornecedor fora, saldo baixo
 * no fornecedor, cron parado, chargeback, divergência de ledger).
 *
 * Destinos, todos opcionais e combináveis:
 *  - ALERTA_WEBHOOK_URL: Discord, Slack ou qualquer webhook que aceite JSON.
 *    O corpo leva `content` (Discord) e `text` (Slack) ao mesmo tempo.
 *  - ALERTA_TELEGRAM_BOT_TOKEN + ALERTA_TELEGRAM_CHAT_ID: mensagem no Telegram.
 *
 * Sem destino configurado, o alerta vai só pro log (nivel "warn"/"error").
 * Alertas iguais são agrupados por 15 minutos para não virar spam.
 */

export type NivelAlerta = "info" | "aviso" | "critico";

const ultimoEnvio = new Map<string, number>();
const JANELA_MS = 15 * 60 * 1000;

const EMOJI: Record<NivelAlerta, string> = { info: "ℹ️", aviso: "⚠️", critico: "🚨" };

export async function alertar(
  nivel: NivelAlerta,
  titulo: string,
  detalhes?: Record<string, unknown>,
  opcoes?: { chave?: string; forcar?: boolean },
): Promise<void> {
  const chave = opcoes?.chave ?? `${nivel}:${titulo}`;
  const agora = Date.now();
  const anterior = ultimoEnvio.get(chave);
  if (!opcoes?.forcar && anterior && agora - anterior < JANELA_MS) return;
  ultimoEnvio.set(chave, agora);

  log[nivel === "critico" ? "error" : "warn"]("alerta", { nivel, titulo, ...detalhes });

  const linhas = detalhes
    ? Object.entries(detalhes).map(([k, v]) => `• ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    : [];
  const texto = `${EMOJI[nivel]} [Hydra] ${titulo}${linhas.length ? `\n${linhas.join("\n")}` : ""}`;

  const envios: Promise<unknown>[] = [];

  const webhook = process.env.ALERTA_WEBHOOK_URL;
  if (webhook) {
    envios.push(
      fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: texto.slice(0, 1900), text: texto }),
        signal: AbortSignal.timeout(5000),
      }),
    );
  }

  const bot = process.env.ALERTA_TELEGRAM_BOT_TOKEN;
  const chat = process.env.ALERTA_TELEGRAM_CHAT_ID;
  if (bot && chat) {
    envios.push(
      fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: texto.slice(0, 4000) }),
        signal: AbortSignal.timeout(5000),
      }),
    );
  }

  const resultados = await Promise.allSettled(envios);
  for (const r of resultados) {
    if (r.status === "rejected") log.error("alerta.envio_falhou", { erro: r.reason });
  }
}
