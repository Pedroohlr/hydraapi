import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { prisma } from "./prisma";
import { log } from "./log";
import { CHAVES_CONFIG, lerConfig } from "./precos";
import { formatarCentavos } from "./formato";
import { emitirToken } from "./tokens-conta";

/**
 * E-mail transacional via SMTP (qualquer provedor: SES, Resend, Brevo,
 * Postmark, Zoho…). Regra de ouro: envio NUNCA derruba a ação que o chamou —
 * toda função aqui devolve boolean e engole o erro (com log).
 *
 * Sem SMTP configurado: em desenvolvimento o conteúdo (com o link) vai para
 * o log; em produção só um aviso, e o fluxo segue.
 */

export function emailConfigurado(): boolean {
  return Boolean(process.env.SMTP_HOST && (process.env.EMAIL_REMETENTE || process.env.SMTP_USER));
}

let transporte: Transporter | null = null;

function obterTransporte(): Transporter {
  if (transporte) return transporte;
  const porta = Number(process.env.SMTP_PORT || 587);
  const seguro = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : porta === 465;
  transporte = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: porta,
    secure: seguro,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporte;
}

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

function mascararEmail(email: string) {
  const [u, d] = email.split("@");
  if (!d) return "***";
  return `${u.slice(0, 2)}***@${d}`;
}

function escapar(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type MensagemEmail = { para: string; assunto: string; html: string; texto: string };

/** Envio cru. Nunca lança. */
export async function enviarEmail(msg: MensagemEmail): Promise<boolean> {
  if (!emailConfigurado()) {
    if (process.env.NODE_ENV === "production") {
      log.warn("email.sem_smtp", { para: mascararEmail(msg.para), assunto: msg.assunto });
    } else {
      // Em dev o link precisa aparecer em algum lugar para testar o fluxo.
      log.info("email.simulado", { para: msg.para, assunto: msg.assunto, texto: msg.texto });
    }
    return false;
  }
  try {
    const remetente = process.env.EMAIL_REMETENTE || process.env.SMTP_USER!;
    await obterTransporte().sendMail({
      from: remetente.includes("<") ? remetente : `"${await nomeLoja()}" <${remetente}>`,
      to: msg.para,
      subject: msg.assunto,
      text: msg.texto,
      html: msg.html,
    });
    log.info("email.enviado", { para: mascararEmail(msg.para), assunto: msg.assunto });
    return true;
  } catch (erro) {
    log.error("email.falhou", { para: mascararEmail(msg.para), assunto: msg.assunto, erro });
    return false;
  }
}

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

type Conteudo = {
  titulo: string;
  saudacao?: string;
  paragrafos: string[];
  botao?: { texto: string; url: string };
  /** Linhas pequenas depois do botão (ex.: "o link expira em 1 hora"). */
  observacoes?: string[];
};

/** HTML com tabelas e estilos inline — o que clientes de e-mail entendem. */
async function montar(c: Conteudo): Promise<{ html: string; texto: string }> {
  const loja = await nomeLoja();
  const corpo = c.paragrafos
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#27272a">${escapar(p)}</p>`)
    .join("");
  const botao = c.botao
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:#4f46e5">
<a href="${escapar(c.botao.url)}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${escapar(c.botao.texto)}</a>
</td></tr></table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#71717a">Se o botão não funcionar, copie e cole este endereço no navegador:<br><a href="${escapar(c.botao.url)}" style="color:#4f46e5;word-break:break-all">${escapar(c.botao.url)}</a></p>`
    : "";
  const obs = (c.observacoes ?? [])
    .map((o) => `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#71717a">${escapar(o)}</p>`)
    .join("");

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(c.titulo)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#18181b;padding:20px 28px"><span style="font-size:18px;font-weight:700;color:#ffffff;letter-spacing:.2px">${escapar(loja)}</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#18181b">${escapar(c.titulo)}</h1>
${c.saudacao ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#27272a">${escapar(c.saudacao)}</p>` : ""}
${corpo}${botao}${obs}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.5;color:#a1a1aa">
Mensagem automática de ${escapar(loja)}. Não responda este e-mail — fale com a gente pelo suporte no painel.
</td></tr>
</table></td></tr></table>
</body></html>`;

  const texto = [
    loja,
    "",
    c.titulo,
    "",
    ...(c.saudacao ? [c.saudacao, ""] : []),
    ...c.paragrafos.flatMap((p) => [p, ""]),
    ...(c.botao ? [`${c.botao.texto}: ${c.botao.url}`, ""] : []),
    ...(c.observacoes ?? []).flatMap((o) => [o]),
    "",
    `— ${loja}`,
  ].join("\n");

  return { html, texto };
}

function primeiroNome(nome: string) {
  const n = nome.trim().split(/\s+/)[0];
  return n ? `Olá, ${n}!` : "Olá!";
}

type Destinatario = { id: string; email: string; nome: string };

async function carregarUsuario(usuarioId: string) {
  return prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { id: true, email: true, nome: true, bloqueadoEm: true, motivoBloqueio: true },
  });
}

/** Envolve qualquer função de envio: nada daqui pode lançar. */
async function seguro(evento: string, fn: () => Promise<boolean>): Promise<boolean> {
  try {
    return await fn();
  } catch (erro) {
    log.error("email.erro_preparo", { evento, erro });
    return false;
  }
}

// ---------------------------------------------------------------------------
// Mensagens
// ---------------------------------------------------------------------------

/** Gera token (48h, invalida os anteriores) e envia o link de confirmação. */
export async function enviarVerificacaoEmail(usuario: Destinatario): Promise<boolean> {
  return seguro("verificacao", async () => {
    const token = await emitirToken(usuario.id, "VERIFICAR_EMAIL");
    const url = urlApp(`/verificar-email?token=${encodeURIComponent(token)}`);
    const loja = await nomeLoja();
    const { html, texto } = await montar({
      titulo: "Confirme seu e-mail",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [
        `Falta só confirmar que este e-mail é seu para liberar todas as funções da sua conta ${loja}, incluindo recargas.`,
      ],
      botao: { texto: "Confirmar e-mail", url },
      observacoes: [
        "O link vale por 48 horas e só pode ser usado uma vez.",
        "Se você não criou essa conta, ignore esta mensagem.",
      ],
    });
    return enviarEmail({ para: usuario.email, assunto: `Confirme seu e-mail — ${loja}`, html, texto });
  });
}

/** Gera token (1h, invalida os anteriores) e envia o link de redefinição. */
export async function enviarRecuperacaoSenha(usuario: Destinatario): Promise<boolean> {
  return seguro("recuperacao", async () => {
    const token = await emitirToken(usuario.id, "RECUPERAR_SENHA");
    const url = urlApp(`/redefinir-senha?token=${encodeURIComponent(token)}`);
    const loja = await nomeLoja();
    const { html, texto } = await montar({
      titulo: "Redefinir sua senha",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [
        "Recebemos um pedido para redefinir a senha da sua conta. Clique no botão abaixo para escolher uma nova senha.",
      ],
      botao: { texto: "Escolher nova senha", url },
      observacoes: [
        "O link vale por 1 hora e só pode ser usado uma vez.",
        "Se não foi você, ignore este e-mail — sua senha continua a mesma.",
      ],
    });
    return enviarEmail({ para: usuario.email, assunto: `Redefinição de senha — ${loja}`, html, texto });
  });
}

export async function enviarSenhaAlterada(usuario: { email: string; nome: string }): Promise<boolean> {
  return seguro("senha_alterada", async () => {
    const loja = await nomeLoja();
    const { html, texto } = await montar({
      titulo: "Sua senha foi alterada",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [
        "A senha da sua conta acabou de ser alterada. Por segurança, as sessões abertas em outros dispositivos foram encerradas.",
        "Se foi você, não precisa fazer nada.",
      ],
      botao: { texto: "Não fui eu — recuperar acesso", url: urlApp("/esqueci-senha") },
    });
    return enviarEmail({ para: usuario.email, assunto: `Senha alterada — ${loja}`, html, texto });
  });
}

const ROTULO_METODO: Record<string, string> = {
  card: "Cartão",
  cartao: "Cartão",
  pix: "Pix",
  boleto: "Boleto",
};

/** Recibo de recarga confirmada — chamado pelo webhook depois de creditar. */
export async function enviarReciboRecarga(dados: {
  usuarioId: string;
  centavos: number;
  metodo?: string | null;
}): Promise<boolean> {
  return seguro("recibo_recarga", async () => {
    const usuario = await carregarUsuario(dados.usuarioId);
    if (!usuario) return false;
    const loja = await nomeLoja();
    const valor = formatarCentavos(dados.centavos);
    const metodo = dados.metodo ? ROTULO_METODO[dados.metodo.toLowerCase()] ?? null : null;
    const { html, texto } = await montar({
      titulo: "Recarga confirmada",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [
        `Recebemos sua recarga de ${valor}${metodo ? ` via ${metodo}` : ""}. O valor já está disponível no seu saldo.`,
      ],
      botao: { texto: "Ver minha carteira", url: urlApp("/app/carteira") },
      observacoes: ["Guarde este e-mail como comprovante."],
    });
    return enviarEmail({ para: usuario.email, assunto: `Recarga de ${valor} confirmada — ${loja}`, html, texto });
  });
}

/** Avisa o cliente que o suporte respondeu o chamado. */
export async function enviarAvisoTicket(dados: {
  usuarioId: string;
  ticketId: string;
  assunto: string;
}): Promise<boolean> {
  return seguro("aviso_ticket", async () => {
    const usuario = await carregarUsuario(dados.usuarioId);
    if (!usuario) return false;
    const loja = await nomeLoja();
    const { html, texto } = await montar({
      titulo: "Seu chamado foi respondido",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [`Nossa equipe respondeu o chamado “${dados.assunto.slice(0, 140)}”.`],
      botao: { texto: "Ver resposta", url: urlApp(`/app/suporte/${encodeURIComponent(dados.ticketId)}`) },
    });
    return enviarEmail({ para: usuario.email, assunto: `Resposta do suporte — ${loja}`, html, texto });
  });
}

/** Avisa a equipe (EMAIL_SUPORTE_ADMIN) de chamado novo ou nova mensagem do cliente. */
export async function enviarAvisoTicketAdmin(dados: { ticketId: string; assunto: string }): Promise<boolean> {
  return seguro("aviso_ticket_admin", async () => {
    const para = process.env.EMAIL_SUPORTE_ADMIN;
    if (!para) return false;
    const loja = await nomeLoja();
    const { html, texto } = await montar({
      titulo: "Chamado de suporte aguardando resposta",
      paragrafos: [`Assunto: ${dados.assunto.slice(0, 140)}`],
      botao: { texto: "Abrir chamado", url: urlApp(`/admin/suporte/${encodeURIComponent(dados.ticketId)}`) },
    });
    return enviarEmail({ para, assunto: `[Suporte] ${dados.assunto.slice(0, 80)} — ${loja}`, html, texto });
  });
}

/** Avisa o cliente que a conta foi suspensa (chamado pelo admin ao bloquear). */
export async function enviarContaSuspensa(dados: { usuarioId: string; motivo?: string | null }): Promise<boolean> {
  return seguro("conta_suspensa", async () => {
    const usuario = await carregarUsuario(dados.usuarioId);
    if (!usuario) return false;
    const loja = await nomeLoja();
    const motivo = dados.motivo ?? usuario.motivoBloqueio;
    const { html, texto } = await montar({
      titulo: "Sua conta foi suspensa",
      saudacao: primeiroNome(usuario.nome),
      paragrafos: [
        "Sua conta foi suspensa e, por enquanto, não pode fazer compras nem recargas. Você continua podendo entrar e consultar seu histórico.",
        ...(motivo ? [`Motivo: ${motivo.slice(0, 300)}`] : []),
        "Se acredita que houve um engano, abra um chamado pelo suporte no painel.",
      ],
      botao: { texto: "Falar com o suporte", url: urlApp("/app/suporte") },
    });
    return enviarEmail({ para: usuario.email, assunto: `Conta suspensa — ${loja}`, html, texto });
  });
}
