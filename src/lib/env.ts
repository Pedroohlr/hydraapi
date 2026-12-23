import { z } from "zod";

/**
 * Validação das variáveis de ambiente. Chamada no boot (instrumentation.ts):
 * em produção, faltar algo crítico derruba o processo na hora, com mensagem
 * clara, em vez de quebrar no primeiro cliente que tentar pagar.
 */

const esquema = z.object({
  DATABASE_URL: z.string().min(1, "obrigatória"),
  JWT_SECRET: z.string().min(32, "precisa ter pelo menos 32 caracteres"),
  CRON_SECRET: z.string().min(16, "precisa ter pelo menos 16 caracteres"),
  APP_URL: z
    .string()
    .url("precisa ser uma URL completa (https://...)")
    .refine((u) => !/localhost|127\.0\.0\.1/.test(u), "não pode ser localhost em produção"),
  MEUSMS_API_KEY: z.string().min(1, "obrigatória"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
});

export type ProblemaEnv = { variavel: string; problema: string };

export function verificarEnv(): ProblemaEnv[] {
  const problemas: ProblemaEnv[] = [];
  const r = esquema.safeParse(process.env);
  if (!r.success) {
    for (const issue of r.error.issues) {
      problemas.push({ variavel: String(issue.path[0]), problema: issue.message });
    }
  }
  const stripe = process.env.STRIPE_SECRET_KEY;
  if (stripe && process.env.STRIPE_MODO !== "teste" && stripe.startsWith("sk_test_")) {
    problemas.push({
      variavel: "STRIPE_SECRET_KEY",
      problema: "é uma chave de teste (sk_test_). Defina STRIPE_MODO=teste se for intencional.",
    });
  }
  if (stripe && !process.env.STRIPE_WEBHOOK_SECRET) {
    problemas.push({
      variavel: "STRIPE_WEBHOOK_SECRET",
      problema: "obrigatória quando a Stripe está ligada (sem ela o saldo não entra)",
    });
  }
  return problemas;
}

export function validarEnvNoBoot() {
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.PULAR_VALIDACAO_ENV === "1") return;
  const problemas = verificarEnv();
  if (problemas.length === 0) return;
  const lista = problemas.map((p) => `  - ${p.variavel}: ${p.problema}`).join("\n");
  console.error(`\n[env] Configuração inválida:\n${lista}\n`);
  throw new Error("Variáveis de ambiente inválidas — veja o log acima.");
}
