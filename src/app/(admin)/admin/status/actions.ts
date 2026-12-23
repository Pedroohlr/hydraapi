"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { IDS_COMPONENTES } from "@/lib/status";

export type ResultadoIncidente = { ok: true; mensagem: string } | { ok: false; erro: string } | undefined;

const STATUS = ["INVESTIGANDO", "IDENTIFICADO", "MONITORANDO", "RESOLVIDO"] as const;

const esquemaComponentes = z
  .array(z.string())
  .transform((ids) => [...new Set(ids)].filter((id) => (IDS_COMPONENTES as readonly string[]).includes(id)));

const esquemaCriar = z.object({
  titulo: z.string().trim().min(5, "Título com pelo menos 5 caracteres.").max(120, "Título muito longo."),
  mensagem: z.string().trim().min(10, "Mensagem com pelo menos 10 caracteres.").max(4000, "Mensagem muito longa."),
  componentes: esquemaComponentes,
  status: z.enum(STATUS, { message: "Status inválido." }),
});

const esquemaAtualizar = z.object({
  id: z.string().min(1).max(64),
  status: z.enum(STATUS, { message: "Status inválido." }),
  mensagem: z.string().trim().max(4000, "Mensagem muito longa.").optional(),
});

function revalidar() {
  revalidatePath("/admin/status");
  revalidatePath("/status");
}

export async function criarIncidenteAction(_a: ResultadoIncidente, fd: FormData): Promise<ResultadoIncidente> {
  const admin = await exigirAdmin();
  const parse = esquemaCriar.safeParse({
    titulo: fd.get("titulo"),
    mensagem: fd.get("mensagem"),
    componentes: fd.getAll("componentes").map(String),
    status: fd.get("status"),
  });
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };
  const d = parse.data;
  if (d.componentes.length === 0) return { ok: false, erro: "Marque pelo menos um serviço afetado." };

  const resolvido = d.status === "RESOLVIDO";
  const incidente = await prisma.incidente.create({
    data: {
      titulo: d.titulo,
      mensagem: d.mensagem,
      componentes: d.componentes,
      status: d.status,
      autorId: admin.id,
      resolvidoEm: resolvido ? new Date() : null,
    },
  });
  await registrarAuditoria({
    autorId: admin.id,
    acao: "incidente.criar",
    alvoTipo: "incidente",
    alvoId: incidente.id,
    detalhes: { titulo: d.titulo, status: d.status, componentes: d.componentes },
  });
  revalidar();
  return { ok: true, mensagem: "Incidente publicado na página de status." };
}

export async function atualizarIncidenteAction(_a: ResultadoIncidente, fd: FormData): Promise<ResultadoIncidente> {
  const admin = await exigirAdmin();
  const parse = esquemaAtualizar.safeParse({
    id: fd.get("id"),
    status: fd.get("status"),
    mensagem: fd.get("mensagem") || undefined,
  });
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]!.message };
  const d = parse.data;
  if (d.mensagem !== undefined && d.mensagem.length > 0 && d.mensagem.length < 10) {
    return { ok: false, erro: "Mensagem com pelo menos 10 caracteres (ou deixe como está)." };
  }

  const atual = await prisma.incidente.findUnique({ where: { id: d.id } });
  if (!atual) return { ok: false, erro: "Incidente não encontrado." };

  const mensagem = d.mensagem && d.mensagem.length > 0 ? d.mensagem : atual.mensagem;
  if (mensagem === atual.mensagem && d.status === atual.status) {
    return { ok: false, erro: "Nada mudou: altere o status ou a mensagem." };
  }

  const resolvendo = d.status === "RESOLVIDO";
  await prisma.incidente.update({
    where: { id: d.id },
    data: {
      status: d.status,
      mensagem,
      resolvidoEm: resolvendo ? (atual.resolvidoEm ?? new Date()) : null,
    },
  });
  await registrarAuditoria({
    autorId: admin.id,
    acao: resolvendo && atual.status !== "RESOLVIDO" ? "incidente.resolver" : "incidente.atualizar",
    alvoTipo: "incidente",
    alvoId: d.id,
    detalhes: {
      de: atual.status,
      para: d.status,
      mensagemAlterada: mensagem !== atual.mensagem,
    },
  });
  revalidar();
  return { ok: true, mensagem: resolvendo ? "Incidente resolvido." : "Incidente atualizado." };
}

/** Resolve direto (botão com confirmação), sem mexer na mensagem. */
export async function resolverIncidenteAction(id: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const admin = await exigirAdmin();
  if (typeof id !== "string" || !id || id.length > 64) return { ok: false, erro: "Incidente inválido." };
  const atual = await prisma.incidente.findUnique({ where: { id } });
  if (!atual) return { ok: false, erro: "Incidente não encontrado." };
  if (atual.status === "RESOLVIDO") return { ok: false, erro: "Este incidente já está resolvido." };

  await prisma.incidente.update({
    where: { id },
    data: { status: "RESOLVIDO", resolvidoEm: new Date() },
  });
  await registrarAuditoria({
    autorId: admin.id,
    acao: "incidente.resolver",
    alvoTipo: "incidente",
    alvoId: id,
    detalhes: { de: atual.status, para: "RESOLVIDO" },
  });
  revalidar();
  return { ok: true, mensagem: "Incidente resolvido." };
}
