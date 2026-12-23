/**
 * Limite de requisição simples, em memória — cobre uma instância só do
 * processo. Serve bem pro tamanho atual do serviço; se um dia rodar em mais
 * de uma instância ao mesmo tempo, isso precisa virar um contador
 * compartilhado (Redis) em vez de `Map` local.
 */

const janelas = new Map<string, { contagem: number; expiraEm: number }>();

// Evita a Map crescer pra sempre com chave de gente que passou uma vez e
// nunca mais voltou.
setInterval(
  () => {
    const agora = Date.now();
    for (const [chave, janela] of janelas) {
      if (janela.expiraEm < agora) janelas.delete(chave);
    }
  },
  5 * 60 * 1000,
).unref();

/** `true` quando a chave estourou o limite nessa janela. */
export function excedeuLimite(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  const atual = janelas.get(chave);

  if (!atual || atual.expiraEm < agora) {
    janelas.set(chave, { contagem: 1, expiraEm: agora + janelaMs });
    return false;
  }

  atual.contagem++;
  return atual.contagem > max;
}
