import "server-only";
import { prisma } from "./prisma";

/**
 * Limite de requisições em janela fixa, guardado no Postgres para valer
 * entre instâncias e sobreviver a restart. Um único UPSERT atômico conta a
 * requisição e devolve o estado — sem corrida entre ler e gravar.
 */

export type ResultadoLimite = {
  excedeu: boolean;
  limite: number;
  restante: number;
  /** Epoch em segundos de quando a janela reinicia. */
  reiniciaEm: number;
  /** Segundos até poder tentar de novo (0 quando não excedeu). */
  retryAfter: number;
};

export async function consumirLimite(
  chave: string,
  max: number,
  janelaMs: number,
): Promise<ResultadoLimite> {
  const linhas = await prisma.$queryRaw<{ contagem: number; expiraEm: Date }[]>`
    INSERT INTO "LimiteTaxa" ("chave", "contagem", "expiraEm")
    VALUES (${chave}, 1, now() + (${janelaMs}::int * interval '1 millisecond'))
    ON CONFLICT ("chave") DO UPDATE SET
      "contagem" = CASE WHEN "LimiteTaxa"."expiraEm" < now() THEN 1 ELSE "LimiteTaxa"."contagem" + 1 END,
      "expiraEm" = CASE WHEN "LimiteTaxa"."expiraEm" < now()
        THEN now() + (${janelaMs}::int * interval '1 millisecond')
        ELSE "LimiteTaxa"."expiraEm" END
    RETURNING "contagem", "expiraEm"
  `;
  const contagem = Number(linhas[0].contagem);
  const reiniciaEmMs = new Date(linhas[0].expiraEm).getTime();
  const excedeu = contagem > max;

  // Limpeza oportunista (1% das chamadas) para a tabela não crescer.
  if (Math.random() < 0.01) {
    void prisma.limiteTaxa
      .deleteMany({ where: { expiraEm: { lt: new Date() } } })
      .catch(() => undefined);
  }

  return {
    excedeu,
    limite: max,
    restante: Math.max(0, max - contagem),
    reiniciaEm: Math.ceil(reiniciaEmMs / 1000),
    retryAfter: excedeu ? Math.max(1, Math.ceil((reiniciaEmMs - Date.now()) / 1000)) : 0,
  };
}

/** Atalho booleano. */
export async function excedeuLimite(chave: string, max: number, janelaMs: number) {
  return (await consumirLimite(chave, max, janelaMs)).excedeu;
}

/** Headers padrão de rate limit para respostas HTTP. */
export function cabecalhosLimite(r: ResultadoLimite): Record<string, string> {
  const h: Record<string, string> = {
    "X-RateLimit-Limit": String(r.limite),
    "X-RateLimit-Remaining": String(r.restante),
    "X-RateLimit-Reset": String(r.reiniciaEm),
  };
  if (r.excedeu) h["Retry-After"] = String(r.retryAfter);
  return h;
}
