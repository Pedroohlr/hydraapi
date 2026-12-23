"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { consumirLimite } from "@/lib/limite-taxa";
import { log } from "@/lib/log";
import {
  IDS_MODELOS,
  emailConfigurado,
  enviarCampanha,
  enviarCampanhaTeste,
  enviarTesteModelo,
  type Campanha,
  type IdModelo,
} from "@/lib/email";

type Resultado = { ok: true; mensagem: string } | { ok: false; erro: string };

/** Envia um modelo com dados de exemplo para o e-mail do próprio admin. */
export async function enviarTesteAction(modelo: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  if (!IDS_MODELOS.includes(modelo as IdModelo)) return { ok: false, erro: "Modelo inválido." };
  if (!emailConfigurado()) return { ok: false, erro: "Nenhum provedor de e-mail configurado (RESEND_API_KEY)." };
  const limite = await consumirLimite(`email-teste:${admin.id}`, 20, 10 * 60_000);
  if (limite.excedeu) return { ok: false, erro: "Muitos testes seguidos. Aguarde alguns minutos." };
  const ok = await enviarTesteModelo(modelo as IdModelo, admin.email, admin.id);
  revalidatePath("/admin/emails");
  return ok
    ? { ok: true, mensagem: `Teste enviado para ${admin.email}.` }
    : { ok: false, erro: "O provedor recusou o envio. Veja o erro no histórico abaixo." };
}

const esquemaCampanha = z.object({
  titulo: z.string().trim().min(5, "Escreva um título (assunto) com pelo menos 5 caracteres.").max(120),
  texto: z.string().trim().min(20, "Escreva o texto da mensagem (mínimo 20 caracteres).").max(4000),
  botaoTexto: z.string().trim().max(40).optional(),
  botaoUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => !u || /^https:\/\//.test(u), "O link do botão precisa começar com https://")
    .optional(),
  modo: z.enum(["teste", "enviar"]),
});

export type ResultadoCampanha = Resultado | undefined;

export async function campanhaAction(_a: ResultadoCampanha, formData: FormData): Promise<ResultadoCampanha> {
  const admin = await exigirAdmin();
  const parse = esquemaCampanha.safeParse({
    titulo: formData.get("titulo"),
    texto: formData.get("texto"),
    botaoTexto: formData.get("botaoTexto") || undefined,
    botaoUrl: formData.get("botaoUrl") || undefined,
    modo: formData.get("modo"),
  });
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };
  const d = parse.data;
  if (!emailConfigurado()) return { ok: false, erro: "Nenhum provedor de e-mail configurado (RESEND_API_KEY)." };
  if ((d.botaoTexto && !d.botaoUrl) || (!d.botaoTexto && d.botaoUrl)) {
    return { ok: false, erro: "Para ter botão, preencha o texto e o link." };
  }

  const campanha: Campanha = {
    titulo: d.titulo,
    paragrafos: d.texto
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
      .filter(Boolean),
    botao: d.botaoTexto && d.botaoUrl ? { texto: d.botaoTexto, url: d.botaoUrl } : null,
  };

  if (d.modo === "teste") {
    const ok = await enviarCampanhaTeste(campanha, { id: admin.id, email: admin.email, nome: admin.nome });
    revalidatePath("/admin/emails");
    return ok ? { ok: true, mensagem: `Teste enviado para ${admin.email}.` } : { ok: false, erro: "Falha no envio do teste." };
  }

  const limite = await consumirLimite(`email-campanha:${admin.id}`, 3, 60 * 60_000);
  if (limite.excedeu) return { ok: false, erro: "Limite de 3 campanhas por hora atingido." };

  const publico = await prisma.usuario.count({ where: { emailMarketing: true, bloqueadoEm: null } });
  if (publico === 0) return { ok: false, erro: "Nenhum cliente aceitou receber novidades ainda." };

  await registrarAuditoria({
    autorId: admin.id,
    acao: "email.campanha",
    alvoTipo: "email",
    alvoId: null,
    detalhes: { titulo: campanha.titulo, publico },
  });
  after(async () => {
    const r = await enviarCampanha(campanha);
    log.info("email.campanha_concluida", { autorId: admin.id, titulo: campanha.titulo, ...r });
  });
  revalidatePath("/admin/emails");
  return { ok: true, mensagem: `Campanha em envio para ${publico} cliente${publico > 1 ? "s" : ""}. Acompanhe no histórico.` };
}
