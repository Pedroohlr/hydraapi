"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { enviarChaveApi } from "@/lib/email";
import { exigirUsuario } from "@/lib/guarda";
import { criarChaveApiLimitada, revogarChaveApi, MAX_NOME_CHAVE } from "@/lib/chave-api";
import { log } from "@/lib/log";

export type ResultadoNovaChave =
  | { ok: true; chave: string; nome: string; id: string }
  | { ok: false; erro: string }
  | undefined;

export async function gerarChaveApi(
  _anterior: ResultadoNovaChave,
  formData: FormData,
): Promise<ResultadoNovaChave> {
  const usuario = await exigirUsuario();
  const nome = String(formData.get("nome") ?? "").trim();
  if (nome.length > MAX_NOME_CHAVE) {
    return { ok: false, erro: `O nome pode ter no máximo ${MAX_NOME_CHAVE} caracteres.` };
  }

  try {
    const r = await criarChaveApiLimitada(usuario.id, nome);
    if (!r.ok) return r;
    log.info("chave_api.criada", { usuario_id: usuario.id, chave_id: r.id });
    const info = { nome: r.nome, prefixo: r.prefixo };
    after(() => enviarChaveApi(usuario.id, info, "criada"));
    revalidatePath("/app/api");
    return { ok: true, chave: r.chave, nome: r.nome, id: r.id };
  } catch (erro) {
    log.error("chave_api.criar_falhou", { usuario_id: usuario.id, erro });
    return { ok: false, erro: "Não foi possível gerar a chave agora. Tente de novo." };
  }
}

export async function revogarChave(chaveId: string): Promise<{ ok: boolean; erro?: string }> {
  const usuario = await exigirUsuario();
  try {
    const revogou = await revogarChaveApi(usuario.id, chaveId);
    if (revogou) {
      log.info("chave_api.revogada", { usuario_id: usuario.id, chave_id: chaveId });
      const chave = await prisma.chaveApi.findFirst({
        where: { id: chaveId, usuarioId: usuario.id },
        select: { nome: true, prefixo: true },
      });
      if (chave) after(() => enviarChaveApi(usuario.id, chave, "revogada"));
    }
    revalidatePath("/app/api");
    return revogou ? { ok: true } : { ok: false, erro: "Chave não encontrada ou já revogada." };
  } catch (erro) {
    log.error("chave_api.revogar_falhou", { usuario_id: usuario.id, erro });
    return { ok: false, erro: "Não foi possível revogar agora. Tente de novo." };
  }
}
