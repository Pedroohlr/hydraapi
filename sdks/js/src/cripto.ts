/**
 * WebCrypto em qualquer runtime: navegador, edge (Vercel/Cloudflare), Deno,
 * Bun e Node 19+ têm `globalThis.crypto`; no Node 18 ele pode exigir flag,
 * então caímos para `node:crypto`.webcrypto.
 */
let promessa: Promise<Crypto> | null = null;

export function obterCrypto(): Promise<Crypto> {
  if (globalThis.crypto?.subtle) return Promise.resolve(globalThis.crypto);
  promessa ??= (async () => {
    // Especificador em variável: bundlers de navegador não tentam resolver.
    const nome = "node:crypto";
    const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ nome)) as { webcrypto?: Crypto };
    if (!mod.webcrypto?.subtle) throw new Error("WebCrypto indisponível neste ambiente.");
    return mod.webcrypto;
  })();
  return promessa;
}

export async function uuid(): Promise<string> {
  const c = await obterCrypto();
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
