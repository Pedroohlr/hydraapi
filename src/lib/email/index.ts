import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "../prisma";
import { log } from "../log";
import { CHAVES_CONFIG, lerConfig } from "../precos";
import { formatarCentavos, formatarDataHora } from "../formato";
import { emitirToken } from "../tokens-conta";
import { formatarTelefone, nomeServico, PRODUTOS_LOJA, referencia, textoDevolucao } from "../dominio";
import { emailContato, linhaEmpresa } from "../empresa";
import { renderizar } from "./layout";
import { LOGO_PNG_BASE64 } from "./logo";
import { MODELOS, type DadosDe, type IdModelo } from "./modelos";
import { entregarCru, entregarLoteCru, logarSemProvedor, provedorEmail, type Mensagem, type Resultado } from "./transporte";

/**
 * Todos os e-mails do sistema passam por aqui. Regra de ouro: enviar e-mail
 * NUNCA derruba a ação que o chamou — toda função devolve boolean e engole o
 * erro (com log). Cada envio fica registrado em `EnvioEmail` (sem o corpo).
 *
 * Provedor: Resend (RESEND_API_KEY) ou SMTP — ver transporte.ts. Sem nenhum,
 * em dev o conteúdo vai para o log e em produção só um aviso.
 */

export { provedorEmail } from "./transporte";
export { MODELOS, IDS_MODELOS, type IdModelo } from "./modelos";

export function emailConfigurado(): boolean {
  return provedorEmail() !== null;
}

/* --------------------------------------------------------------- contexto */

function urlApp(caminho: string) {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${caminho}`;
}

async function nomeLoja() {
  try {
    return (await lerConfig(CHAVES_CONFIG.nomeLoja)) || "Hydra";
  } catch {
    return "Hydra";
  }
}

export function mascararEmail(email: string) {
  const [u, d] = email.split("@");
  if (!d) return "***";
  return `${u.slice(0, 2)}***@${d}`;
}

/* ------------------------------------------------------------- descadastro */

function assinatura(usuarioId: string) {
  const segredo = process.env.JWT_SECRET || "dev-sem-segredo";
  return createHmac("sha256", segredo).update(`descadastro:${usuarioId}`).digest("base64url").slice(0, 32);
}

export function linkDescadastro(usuarioId: string, api = false) {
  const q = `u=${encodeURIComponent(usuarioId)}&t=${assinatura(usuarioId)}`;
  return urlApp(api ? `/api/email/descadastrar?${q}` : `/descadastrar?${q}`);
}

export function conferirDescadastro(usuarioId: string | null | undefined, token: string | null | undefined): boolean {
  if (!usuarioId || !token) return false;
  const a = Buffer.from(assinatura(usuarioId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ montar */

/**
 * Como a logo entra no HTML:
 *  - "envio": anexo inline (base64 no corpo da mensagem) referenciado por
 *    cid:logo — o único jeito de imagem embutida aparecer no Gmail;
 *  - "lote": o endpoint de lote da Resend não aceita anexo, então URL pública;
 *  - "previa": data URI (navegador).
 */
type ModoLogo = "envio" | "lote" | "previa";
const ANEXO_LOGO = { nome: "logo.png", base64: LOGO_PNG_BASE64, contentId: "logo" };

function srcLogo(modo: ModoLogo) {
  if (modo === "envio") return "cid:logo";
  if (modo === "lote") return urlApp("/email-logo.png");
  return `data:image/png;base64,${LOGO_PNG_BASE64}`;
}

async function montar<K extends IdModelo>(modelo: K, dados: DadosDe<K>, usuarioId?: string | null, modo: ModoLogo = "envio") {
  const loja = await nomeLoja();
  const def = MODELOS[modelo] as unknown as { categoria: "transacional" | "seguranca" | "marketing" | "equipe"; montar: (d: unknown, c: unknown) => ReturnType<(typeof MODELOS)[K]["montar"]> };
  const email = def.montar(dados, { loja, url: urlApp });
  const descadastro = def.categoria === "marketing" && usuarioId ? linkDescadastro(usuarioId) : null;
  const { html, texto } = renderizar(email, {
    loja,
    urlApp,
    contato: emailContato(),
    categoria: def.categoria,
    logoSrc: srcLogo(modo),
    descadastro,
    empresa: linhaEmpresa(),
  });
  const cabecalhos: Record<string, string> = {};
  if (descadastro && usuarioId) {
    // One-click unsubscribe (RFC 8058) — Gmail/Yahoo exigem em envio em massa.
    cabecalhos["List-Unsubscribe"] = `<${linkDescadastro(usuarioId, true)}>`;
    cabecalhos["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  return { loja, assunto: email.assunto, html, texto, cabecalhos };
}

/** Prévia com os dados de exemplo (página /admin/emails). */
export async function previaModelo(modelo: IdModelo) {
  const m = await montar(modelo, MODELOS[modelo].exemplo as DadosDe<typeof modelo>, "exemplo", "previa");
  return { assunto: m.assunto, html: m.html, texto: m.texto };
}

async function registrar(
  modelo: string,
  para: string,
  assunto: string,
  usuarioId: string | null | undefined,
  r: Resultado | null,
) {
  try {
    await prisma.envioEmail.create({
      data: {
        usuarioId: usuarioId ?? null,
        para: para.toLowerCase(),
        modelo,
        assunto: assunto.slice(0, 200),
        status: r === null ? "SIMULADO" : r.ok ? "ENVIADO" : "FALHOU",
        provedor: r?.provedor ?? null,
        provedorId: r && r.ok ? r.id : null,
        erro: r && !r.ok ? r.erro.slice(0, 500) : null,
      },
    });
  } catch (erro) {
    log.warn("email.registro_falhou", { modelo, erro });
  }
}

/**
 * Monta, envia e registra. Nunca lança.
 * `para` aceita vários endereços separados por vírgula (e-mails da equipe).
 */
export async function entregar<K extends IdModelo>(
  modelo: K,
  para: string,
  dados: DadosDe<K>,
  opcoes: { usuarioId?: string | null; idempotencia?: string } = {},
): Promise<boolean> {
  try {
    const m = await montar(modelo, dados, opcoes.usuarioId);
    const destinos = para.split(",").map((s) => s.trim()).filter(Boolean);
    let algum = false;
    for (const destino of destinos) {
      const msg: Mensagem = {
        para: destino,
        assunto: m.assunto,
        html: m.html,
        texto: m.texto,
        cabecalhos: Object.keys(m.cabecalhos).length ? m.cabecalhos : undefined,
        modelo,
        idempotencia: opcoes.idempotencia ? `${opcoes.idempotencia}:${destino}` : undefined,
        anexos: [ANEXO_LOGO],
      };
      if (!provedorEmail()) {
        logarSemProvedor(msg);
        await registrar(modelo, destino, m.assunto, opcoes.usuarioId, null);
        continue;
      }
      const r = await entregarCru(msg, m.loja);
      await registrar(modelo, destino, m.assunto, opcoes.usuarioId, r);
      if (r.ok) {
        algum = true;
        log.info("email.enviado", { modelo, para: mascararEmail(destino) });
      } else {
        log.error("email.falhou", { modelo, para: mascararEmail(destino), erro: r.erro });
      }
    }
    return algum;
  } catch (erro) {
    log.error("email.erro_preparo", { modelo, erro });
    return false;
  }
}

/** Envio em massa: um modelo, vários destinatários. Devolve quantos saíram. */
export async function entregarEmLote<K extends IdModelo>(
  modelo: K,
  itens: { para: string; usuarioId: string; dados: DadosDe<K> }[],
): Promise<{ enviados: number; falhas: number }> {
  let enviados = 0;
  let falhas = 0;
  for (let i = 0; i < itens.length; i += 100) {
    const fatia = itens.slice(i, i + 100);
    try {
      const montados = await Promise.all(fatia.map((it) => montar(modelo, it.dados, it.usuarioId, "lote")));
      const msgs: Mensagem[] = montados.map((m, k) => ({
        para: fatia[k].para,
        assunto: m.assunto,
        html: m.html,
        texto: m.texto,
        cabecalhos: Object.keys(m.cabecalhos).length ? m.cabecalhos : undefined,
        modelo,
      }));
      if (!provedorEmail()) {
        msgs.forEach(logarSemProvedor);
        await prisma.envioEmail.createMany({
          data: msgs.map((m, k) => ({ usuarioId: fatia[k].usuarioId, para: m.para, modelo, assunto: m.assunto.slice(0, 200), status: "SIMULADO" as const })),
        });
        continue;
      }
      const rs = await entregarLoteCru(msgs, montados[0]?.loja ?? "Hydra");
      await prisma.envioEmail.createMany({
        data: rs.map((r, k) => ({
          usuarioId: fatia[k].usuarioId,
          para: msgs[k].para.toLowerCase(),
          modelo,
          assunto: msgs[k].assunto.slice(0, 200),
          status: r.ok ? ("ENVIADO" as const) : ("FALHOU" as const),
          provedor: r.provedor,
          provedorId: r.ok ? r.id : null,
          erro: r.ok ? null : r.erro.slice(0, 500),
        })),
      });
      for (const r of rs) {
        if (r.ok) enviados++;
        else falhas++;
      }
    } catch (erro) {
      falhas += fatia.length;
      log.error("email.lote_falhou", { modelo, erro });
    }
  }
  log.info("email.lote", { modelo, enviados, falhas });
  return { enviados, falhas };
}

/* ---------------------------------------------------------------- helpers */

async function usuario(id: string) {
  return prisma.usuario.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      nome: true,
      saldoCentavos: true,
      motivoBloqueio: true,
      emailCodigoSms: true,
      alertaSaldoCentavos: true,
      avisoSaldoBaixoEm: true,
      avisoCheckoutEm: true,
      papel: true,
    },
  });
}

/** Contas anonimizadas (excluídas) não recebem nada. */
function anonimizada(email: string) {
  return email.endsWith(".invalid") || email.startsWith("excluido+") || email.includes("@excluido.");
}

function agora() {
  return formatarDataHora(new Date()).replace(", ", " às ");
}

function emailsEquipe(tipo: "suporte" | "alertas"): string | null {
  const suporte = process.env.EMAIL_SUPORTE_ADMIN?.trim() || null;
  if (tipo === "suporte") return suporte;
  return process.env.EMAIL_ALERTAS?.trim() || suporte;
}

const ROTULO_METODO: Record<string, string> = {
  card: "Cartão",
  cartao: "Cartão",
  pix: "Pix",
  boleto: "Boleto",
  link: "Link",
};

function metodo(m: string | null | undefined) {
  return (m && ROTULO_METODO[m.toLowerCase()]) || "Cartão ou Pix";
}

export function descreverDispositivo(ua: string | null | undefined): string {
  if (!ua) return "Desconhecido";
  const nav = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const so = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (nav && so) return `${nav} no ${so}`;
  return nav ?? so ?? ua.slice(0, 60);
}

type Destinatario = { id: string; email: string; nome: string };

/* ======================================================= cadastro e acesso */

/** Gera token (48h, invalida os anteriores) e envia o link de confirmação. */
export async function enviarVerificacaoEmail(u: Destinatario): Promise<boolean> {
  try {
    const token = await emitirToken(u.id, "VERIFICAR_EMAIL");
    const url = urlApp(`/verificar-email?token=${encodeURIComponent(token)}`);
    return entregar("verificacao", u.email, { nome: u.nome, url }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.verificacao", { erro });
    return false;
  }
}

export async function enviarBoasVindas(usuarioId: string): Promise<boolean> {
  const u = await usuario(usuarioId).catch(() => null);
  if (!u) return false;
  return entregar("boas_vindas", u.email, { nome: u.nome }, { usuarioId: u.id, idempotencia: `boas_vindas:${u.id}` });
}

export async function enviarLembreteVerificacao(u: Destinatario): Promise<boolean> {
  try {
    const token = await emitirToken(u.id, "VERIFICAR_EMAIL");
    const url = urlApp(`/verificar-email?token=${encodeURIComponent(token)}`);
    return entregar("lembrete_verificacao", u.email, { nome: u.nome, url }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.lembrete_verificacao", { erro });
    return false;
  }
}

export async function enviarNovoAcesso(dados: { usuarioId: string; ip: string; userAgent: string | null }): Promise<boolean> {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u) return false;
  return entregar(
    "novo_acesso",
    u.email,
    { nome: u.nome, quando: agora(), ip: dados.ip, dispositivo: descreverDispositivo(dados.userAgent) },
    { usuarioId: u.id },
  );
}

/* ====================================================== segurança da conta */

/** Gera token (1h, invalida os anteriores) e envia o link de redefinição. */
export async function enviarRecuperacaoSenha(u: Destinatario): Promise<boolean> {
  try {
    const token = await emitirToken(u.id, "RECUPERAR_SENHA");
    const url = urlApp(`/redefinir-senha?token=${encodeURIComponent(token)}`);
    return entregar("recuperacao_senha", u.email, { nome: u.nome, url }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.recuperacao", { erro });
    return false;
  }
}

export async function enviarSenhaAlterada(u: { id?: string; email: string; nome: string }): Promise<boolean> {
  return entregar("senha_alterada", u.email, { nome: u.nome, quando: agora() }, { usuarioId: u.id });
}

/** Pede a troca: token (24h) com o e-mail novo e confirmação enviada a ele. */
export async function enviarTrocaEmail(u: Destinatario, novoEmail: string): Promise<boolean> {
  try {
    const token = await emitirToken(u.id, "TROCAR_EMAIL", novoEmail);
    const url = urlApp(`/confirmar-email?token=${encodeURIComponent(token)}`);
    return entregar("troca_email_confirmar", novoEmail, { nome: u.nome, novoEmail, url }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.troca_email", { erro });
    return false;
  }
}

/** Troca concluída: aviso no endereço ANTIGO. */
export async function enviarEmailAlterado(dados: { usuarioId: string; nome: string; emailAntigo: string; novoEmail: string }) {
  return entregar(
    "email_alterado",
    dados.emailAntigo,
    { nome: dados.nome, novoEmail: mascararEmail(dados.novoEmail), quando: agora() },
    { usuarioId: dados.usuarioId },
  );
}

export async function enviarSessoesEncerradas(usuarioId: string): Promise<boolean> {
  const u = await usuario(usuarioId).catch(() => null);
  if (!u) return false;
  return entregar("sessoes_encerradas", u.email, { nome: u.nome, quando: agora() }, { usuarioId: u.id });
}

export async function enviarChaveApi(
  usuarioId: string,
  chave: { nome: string; prefixo: string },
  evento: "criada" | "revogada",
): Promise<boolean> {
  const u = await usuario(usuarioId).catch(() => null);
  if (!u) return false;
  const dados = { nome: u.nome, nomeChave: chave.nome, prefixo: `${chave.prefixo}…`, quando: agora() };
  return evento === "criada"
    ? entregar("chave_api_criada", u.email, dados, { usuarioId: u.id })
    : entregar("chave_api_revogada", u.email, dados, { usuarioId: u.id });
}

/** Chamado ANTES de anonimizar (depois o e-mail já não existe). */
export async function enviarContaExcluida(u: { id: string; email: string; nome: string }): Promise<boolean> {
  return entregar("conta_excluida", u.email, { nome: u.nome, quando: agora() }, { usuarioId: u.id });
}

export async function enviarContaSuspensa(dados: { usuarioId: string; motivo?: string | null }): Promise<boolean> {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u || anonimizada(u.email)) return false;
  const motivo = (dados.motivo ?? u.motivoBloqueio)?.slice(0, 300) ?? null;
  return entregar("conta_suspensa", u.email, { nome: u.nome, motivo }, { usuarioId: u.id });
}

export async function enviarContaReativada(usuarioId: string): Promise<boolean> {
  const u = await usuario(usuarioId).catch(() => null);
  if (!u || anonimizada(u.email)) return false;
  return entregar("conta_reativada", u.email, { nome: u.nome }, { usuarioId: u.id });
}

/* =================================================== carteira e pagamentos */

/** Recibo de recarga confirmada — chamado pelo webhook depois de creditar. */
export async function enviarReciboRecarga(dados: {
  usuarioId: string;
  centavos: number;
  metodo?: string | null;
  pagamentoId?: string;
}): Promise<boolean> {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u) return false;
  return entregar(
    "recibo_recarga",
    u.email,
    {
      nome: u.nome,
      valor: formatarCentavos(dados.centavos),
      metodo: metodo(dados.metodo),
      quando: agora(),
      codigo: dados.pagamentoId ? referencia(dados.pagamentoId) : "—",
      saldo: formatarCentavos(u.saldoCentavos),
    },
    { usuarioId: u.id, idempotencia: dados.pagamentoId ? `recibo:${dados.pagamentoId}` : undefined },
  );
}

export async function enviarPagamentoFalhou(dados: { usuarioId: string; centavos: number; metodo?: string | null; pagamentoId: string }) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u) return false;
  return entregar(
    "pagamento_falhou",
    u.email,
    { nome: u.nome, valor: formatarCentavos(dados.centavos), metodo: metodo(dados.metodo ?? "pix") },
    { usuarioId: u.id, idempotencia: `pag_falhou:${dados.pagamentoId}` },
  );
}

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Checkout expirou sem pagar. No máximo 1 por dia por cliente, e nada se ele
 * já pagou outra recarga depois de abrir esta.
 */
export async function enviarCheckoutAbandonado(dados: { usuarioId: string; centavos: number; criadoEm: Date }) {
  try {
    const u = await usuario(dados.usuarioId);
    if (!u || anonimizada(u.email)) return false;
    if (u.avisoCheckoutEm && Date.now() - u.avisoCheckoutEm.getTime() < DIA_MS) return false;
    const pagouDepois = await prisma.pagamento.count({
      where: { usuarioId: u.id, status: "PAGO", criadoEm: { gte: dados.criadoEm } },
    });
    if (pagouDepois > 0) return false;
    // Marca antes de enviar: duas expirações simultâneas não mandam dois.
    const { count } = await prisma.usuario.updateMany({
      where: {
        id: u.id,
        OR: [{ avisoCheckoutEm: null }, { avisoCheckoutEm: { lt: new Date(Date.now() - DIA_MS) } }],
      },
      data: { avisoCheckoutEm: new Date() },
    });
    if (count !== 1) return false;
    return entregar("checkout_abandonado", u.email, { nome: u.nome, valor: formatarCentavos(dados.centavos) }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.checkout_abandonado", { erro });
    return false;
  }
}

export async function enviarReembolso(dados: {
  usuarioId: string;
  centavos: number;
  debitadoCentavos: number;
  total: boolean;
  idempotencia: string;
}) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u || anonimizada(u.email)) return false;
  return entregar(
    "reembolso",
    u.email,
    {
      nome: u.nome,
      valor: formatarCentavos(dados.centavos),
      debitado: formatarCentavos(dados.debitadoCentavos),
      total: dados.total,
    },
    { usuarioId: u.id, idempotencia: dados.idempotencia },
  );
}

/**
 * Depois de um débito: se o saldo cruzou para baixo do limite escolhido pelo
 * cliente, avisa (no máximo 1 por dia).
 */
export async function verificarSaldoBaixo(usuarioId: string): Promise<boolean> {
  try {
    const u = await usuario(usuarioId);
    if (!u || u.alertaSaldoCentavos === null || u.saldoCentavos >= u.alertaSaldoCentavos) return false;
    const { count } = await prisma.usuario.updateMany({
      where: {
        id: u.id,
        OR: [{ avisoSaldoBaixoEm: null }, { avisoSaldoBaixoEm: { lt: new Date(Date.now() - DIA_MS) } }],
      },
      data: { avisoSaldoBaixoEm: new Date() },
    });
    if (count !== 1) return false;
    return entregar(
      "saldo_baixo",
      u.email,
      { nome: u.nome, saldo: formatarCentavos(u.saldoCentavos), limite: formatarCentavos(u.alertaSaldoCentavos) },
      { usuarioId: u.id },
    );
  } catch (erro) {
    log.error("email.saldo_baixo", { erro });
    return false;
  }
}

export async function enviarCredito(dados: { usuarioId: string; centavos: number; motivo: string }) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u || anonimizada(u.email)) return false;
  return entregar(
    "credito_bonus",
    u.email,
    { nome: u.nome, valor: formatarCentavos(dados.centavos), motivo: dados.motivo.slice(0, 200), saldo: formatarCentavos(u.saldoCentavos) },
    { usuarioId: u.id },
  );
}

/* =============================================================== pedidos */

/**
 * Motivos que o cliente já viu na tela na hora (ele cancelou, ou a compra foi
 * recusada com a mensagem "valor devolvido") não geram e-mail.
 */
const MOTIVOS_SEM_EMAIL = new Set(["cancelado", "fornecedor_falhou"]);

/**
 * Estorno de pedido. Automático: só para compras feitas pelo painel (quem usa
 * a API compra em volume e acompanha pelo próprio sistema).
 */
export async function enviarEstorno(pedidoId: string, tipo: "auto" | "manual", motivoManual?: string) {
  try {
    const p = await prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: { id: true, usuarioId: true, produto: true, telefone: true, vendaCentavos: true, motivoEstorno: true, origem: true, estornadoEm: true },
    });
    if (!p || !p.estornadoEm) return false;
    if (tipo === "auto" && (p.origem !== "web" || MOTIVOS_SEM_EMAIL.has(p.motivoEstorno ?? ""))) return false;
    const u = await usuario(p.usuarioId);
    if (!u || anonimizada(u.email)) return false;
    const base = {
      nome: u.nome,
      servico: nomeServico(p.produto),
      valor: formatarCentavos(p.vendaCentavos),
      saldo: formatarCentavos(u.saldoCentavos),
    };
    if (tipo === "manual") {
      return entregar("estorno_manual", u.email, { ...base, motivo: (motivoManual || textoDevolucao(p.motivoEstorno)).slice(0, 200) }, {
        usuarioId: u.id,
        idempotencia: `estorno:${p.id}`,
      });
    }
    return entregar(
      "estorno_automatico",
      u.email,
      {
        ...base,
        numero: p.telefone ? formatarTelefone(p.telefone) : "Não reservado",
        motivo: textoDevolucao(p.motivoEstorno).replace(/\.$/, ""),
      },
      { usuarioId: u.id, idempotencia: `estorno:${p.id}` },
    );
  } catch (erro) {
    log.error("email.estorno", { pedidoId, erro });
    return false;
  }
}

/** Código do SMS por e-mail — só com a opção ligada e compra pelo painel. */
export async function enviarCodigoSms(pedidoId: string): Promise<boolean> {
  try {
    const p = await prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: { id: true, usuarioId: true, produto: true, telefone: true, mensagens: true, origem: true },
    });
    if (!p || p.origem !== "web") return false;
    const u = await usuario(p.usuarioId);
    if (!u || !u.emailCodigoSms) return false;
    const msgs = (Array.isArray(p.mensagens) ? p.mensagens : []) as { code?: string | null; text?: string | null }[];
    const primeira = msgs[0];
    const codigo = primeira?.code || primeira?.text?.match(/\b\d{4,8}\b/)?.[0];
    if (!codigo) return false;
    return entregar(
      "codigo_sms",
      u.email,
      { nome: u.nome, servico: nomeServico(p.produto), numero: p.telefone ? formatarTelefone(p.telefone) : "—", codigo, pedidoId: p.id },
      { usuarioId: u.id, idempotencia: `codigo:${p.id}` },
    );
  } catch (erro) {
    log.error("email.codigo_sms", { pedidoId, erro });
    return false;
  }
}

/* =============================================================== suporte */

export async function enviarTicketAberto(dados: { usuarioId: string; ticketId: string; assunto: string }) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u) return false;
  return entregar(
    "ticket_aberto",
    u.email,
    { nome: u.nome, ticketId: dados.ticketId, assunto: dados.assunto.slice(0, 140), protocolo: referencia(dados.ticketId).toUpperCase() },
    { usuarioId: u.id },
  );
}

/** Avisa o cliente que o suporte respondeu o chamado. */
export async function enviarAvisoTicket(dados: { usuarioId: string; ticketId: string; assunto: string; trecho?: string | null }) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u || anonimizada(u.email)) return false;
  const trecho = dados.trecho ? (dados.trecho.length > 280 ? `${dados.trecho.slice(0, 277)}…` : dados.trecho) : null;
  return entregar("ticket_respondido", u.email, { nome: u.nome, ticketId: dados.ticketId, assunto: dados.assunto, trecho }, { usuarioId: u.id });
}

export async function enviarTicketEncerrado(ticketId: string) {
  try {
    const t = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true, assunto: true, usuarioId: true } });
    if (!t) return false;
    const u = await usuario(t.usuarioId);
    if (!u || anonimizada(u.email)) return false;
    return entregar("ticket_encerrado", u.email, { nome: u.nome, ticketId: t.id, assunto: t.assunto }, { usuarioId: u.id });
  } catch (erro) {
    log.error("email.ticket_encerrado", { erro });
    return false;
  }
}

/** Avisa a equipe (EMAIL_SUPORTE_ADMIN) de chamado novo ou nova mensagem do cliente. */
export async function enviarAvisoTicketAdmin(dados: { ticketId: string; assunto: string; clienteEmail?: string }) {
  const para = emailsEquipe("suporte");
  if (!para) return false;
  return entregar("admin_ticket", para, {
    ticketId: dados.ticketId,
    assunto: dados.assunto,
    cliente: dados.clienteEmail ? mascararEmail(dados.clienteEmail) : "—",
  });
}

/* ============================================================== produtos */

function infoProduto(id: string) {
  const p = PRODUTOS_LOJA.find((x) => x.id === id);
  return { rotulo: p?.rotulo ?? id, resumo: p?.resumo ?? "", href: p?.href ?? "/app" };
}

export async function enviarListaEspera(dados: { usuarioId: string; produto: string }) {
  const u = await usuario(dados.usuarioId).catch(() => null);
  if (!u) return false;
  return entregar(
    "lista_espera",
    u.email,
    { nome: u.nome, produto: infoProduto(dados.produto).rotulo },
    { usuarioId: u.id, idempotencia: `espera:${u.id}:${dados.produto}` },
  );
}

/**
 * Produto saiu de "em breve": avisa toda a lista de espera dele, uma única
 * vez por pessoa (marca `avisadoEm` antes de enviar).
 */
export async function avisarLancamento(produto: string): Promise<{ enviados: number; falhas: number }> {
  const info = infoProduto(produto);
  let enviados = 0;
  let falhas = 0;
  try {
    for (;;) {
      const lote = await prisma.interesseProduto.findMany({
        where: { produto, avisadoEm: null },
        select: { id: true, usuario: { select: { id: true, email: true, nome: true, bloqueadoEm: true } } },
        take: 100,
      });
      if (lote.length === 0) break;
      await prisma.interesseProduto.updateMany({ where: { id: { in: lote.map((l) => l.id) } }, data: { avisadoEm: new Date() } });
      const validos = lote.filter((l) => !l.usuario.bloqueadoEm && !anonimizada(l.usuario.email));
      const r = await entregarEmLote(
        "produto_lancado",
        validos.map((l) => ({
          para: l.usuario.email,
          usuarioId: l.usuario.id,
          dados: { nome: l.usuario.nome, produto: info.rotulo, resumo: info.resumo, url: urlApp(info.href) },
        })),
      );
      enviados += r.enviados;
      falhas += r.falhas;
    }
  } catch (erro) {
    log.error("email.lancamento", { produto, erro });
  }
  return { enviados, falhas };
}

/* ================================================================ equipe */

export async function enviarDisputaAdmin(dados: { usuarioId: string; centavos: number; motivo: string | null; disputaId: string }) {
  const para = emailsEquipe("alertas");
  if (!para) return false;
  const u = await usuario(dados.usuarioId).catch(() => null);
  return entregar(
    "admin_disputa",
    para,
    {
      valor: formatarCentavos(dados.centavos),
      cliente: u ? mascararEmail(u.email) : "—",
      motivo: dados.motivo ?? "não informado",
      usuarioId: dados.usuarioId,
    },
    { idempotencia: `disputa:${dados.disputaId}` },
  );
}

export async function enviarAlertaAdmin(nivel: string, titulo: string, detalhes?: Record<string, unknown>) {
  const para = emailsEquipe("alertas");
  if (!para) return false;
  const linhas: [string, string][] = Object.entries(detalhes ?? {})
    .slice(0, 12)
    .map(([k, v]) => [k, (typeof v === "string" ? v : JSON.stringify(v) ?? "").slice(0, 200)]);
  return entregar("admin_alerta", para, { nivel: nivel === "critico" ? "crítico" : nivel, titulo, detalhes: linhas });
}

export async function enviarResumoDiarioAdmin(dados: DadosDe<"admin_resumo_diario">) {
  const para = emailsEquipe("alertas");
  if (!para) return false;
  return entregar("admin_resumo_diario", para, dados, { idempotencia: `resumo:${dados.dia}` });
}

/* ============================================================= marketing */

export async function enviarReativacao(u: { id: string; email: string; nome: string; saldoCentavos: number }) {
  return entregar("reativacao", u.email, { nome: u.nome, saldo: formatarCentavos(u.saldoCentavos) }, { usuarioId: u.id });
}

export type Campanha = { titulo: string; paragrafos: string[]; botao: { texto: string; url: string } | null };

/** Campanha manual para todos com opt-in (marketing ligado e conta ativa). */
export async function enviarCampanha(c: Campanha): Promise<{ enviados: number; falhas: number }> {
  let enviados = 0;
  let falhas = 0;
  let cursor: string | undefined;
  for (;;) {
    const lote = await prisma.usuario.findMany({
      where: { emailMarketing: true, bloqueadoEm: null },
      select: { id: true, email: true, nome: true },
      orderBy: { id: "asc" },
      take: 100,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (lote.length === 0) break;
    cursor = lote[lote.length - 1].id;
    const r = await entregarEmLote(
      "campanha",
      lote.filter((u) => !anonimizada(u.email)).map((u) => ({ para: u.email, usuarioId: u.id, dados: { nome: u.nome, ...c } })),
    );
    enviados += r.enviados;
    falhas += r.falhas;
  }
  return { enviados, falhas };
}

/** Teste de uma campanha só para um endereço (o admin). */
export async function enviarCampanhaTeste(c: Campanha, para: { id: string; email: string; nome: string }) {
  return entregar("campanha", para.email, { nome: para.nome, ...c }, { usuarioId: para.id });
}

/** Envia um modelo com os dados de exemplo (botão "enviar teste" do admin). */
export async function enviarTesteModelo(modelo: IdModelo, para: string, usuarioId: string) {
  return entregar(modelo, para, MODELOS[modelo].exemplo as DadosDe<typeof modelo>, { usuarioId });
}
