/**
 * Log estruturado em JSON (uma linha por evento), legível pelo Easypanel,
 * Docker e qualquer agregador (Loki, Better Stack, Datadog). Nunca loga
 * segredos: quem chama é responsável por não passar chave/senha/token.
 */

type Nivel = "debug" | "info" | "warn" | "error";

function serializarErro(erro: unknown) {
  if (erro instanceof Error) {
    return { nome: erro.name, mensagem: erro.message, stack: erro.stack?.split("\n").slice(0, 8).join("\n") };
  }
  return { valor: String(erro) };
}

function escrever(nivel: Nivel, evento: string, dados?: Record<string, unknown>) {
  const linha: Record<string, unknown> = { t: new Date().toISOString(), nivel, evento };
  if (dados) {
    for (const [k, v] of Object.entries(dados)) {
      linha[k] = v instanceof Error ? serializarErro(v) : v;
    }
  }
  let texto: string;
  try {
    texto = JSON.stringify(linha);
  } catch {
    texto = JSON.stringify({ t: linha.t, nivel, evento, erro: "dados não serializáveis" });
  }
  if (nivel === "error") console.error(texto);
  else if (nivel === "warn") console.warn(texto);
  else if (nivel === "debug") {
    if (process.env.LOG_DEBUG === "1") console.log(texto);
  } else console.log(texto);
}

export const log = {
  debug: (evento: string, dados?: Record<string, unknown>) => escrever("debug", evento, dados),
  info: (evento: string, dados?: Record<string, unknown>) => escrever("info", evento, dados),
  warn: (evento: string, dados?: Record<string, unknown>) => escrever("warn", evento, dados),
  error: (evento: string, dados?: Record<string, unknown>) => escrever("error", evento, dados),
};
