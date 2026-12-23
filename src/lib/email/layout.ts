/**
 * Layout único de todos os e-mails do Hydra. Puro (sem banco, sem env):
 * recebe o conteúdo já montado e devolve HTML + texto puro. É o que permite
 * a prévia em /admin/emails renderizar qualquer modelo com dados de exemplo.
 *
 * Regras de HTML de e-mail: tabelas, estilos inline, nada de CSS externo,
 * SVG ou fontes web (Gmail/Outlook ignoram). Largura máx. 560px.
 */

export type Tom = "info" | "sucesso" | "alerta" | "perigo";

export type Bloco =
  | { tipo: "p"; texto: string }
  | { tipo: "destaque"; rotulo?: string; valor: string; mono?: boolean }
  | { tipo: "detalhes"; linhas: [string, string][] }
  | { tipo: "aviso"; texto: string; tom?: Tom }
  | { tipo: "lista"; itens: string[] }
  | { tipo: "botao"; texto: string; url: string }
  | { tipo: "nota"; texto: string };

export type Categoria = "transacional" | "seguranca" | "marketing" | "equipe";

export type EmailMontado = {
  assunto: string;
  /** Texto de pré-visualização na caixa de entrada (invisível no corpo). */
  previa: string;
  titulo: string;
  saudacao?: string;
  blocos: Bloco[];
};

export type ContextoLayout = {
  loja: string;
  urlApp: (caminho: string) => string;
  contato: string | null;
  categoria: Categoria;
  /** Só para marketing: link de descadastro. */
  descadastro?: string | null;
  /** Linha de identificação da empresa (razão social/CNPJ), se houver. */
  empresa?: string | null;
};

const COR = {
  fundo: "#f3f4f1",
  cartao: "#ffffff",
  topo: "#0c0f0b",
  acento: "#7fd146",
  acentoTexto: "#10200a",
  texto: "#1d211b",
  suave: "#5d6459",
  fraco: "#8c9388",
  borda: "#e3e6df",
  painel: "#f6f8f3",
};

const TONS: Record<Tom, { fundo: string; borda: string; texto: string }> = {
  info: { fundo: "#eef4ff", borda: "#c9dafc", texto: "#1e3a8a" },
  sucesso: { fundo: "#effae6", borda: "#c6eaa9", texto: "#24520c" },
  alerta: { fundo: "#fff7e6", borda: "#f6d79a", texto: "#7a4b00" },
  perigo: { fundo: "#fdeeee", borda: "#f3c1c1", texto: "#8a1c1c" },
};

const FONTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

export function escapar(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function p(texto: string) {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${COR.texto}">${escapar(texto)}</p>`;
}

function blocoHtml(b: Bloco, primeiroBotao: boolean): string {
  switch (b.tipo) {
    case "p":
      return p(b.texto);
    case "nota":
      return `<p style="margin:0 0 10px;font-size:13px;line-height:1.55;color:${COR.suave}">${escapar(b.texto)}</p>`;
    case "destaque":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 20px"><tr><td align="center" style="background:${COR.painel};border:1px solid ${COR.borda};border-radius:12px;padding:18px 16px">
${b.rotulo ? `<div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${COR.suave};margin-bottom:6px">${escapar(b.rotulo)}</div>` : ""}
<div style="font-size:${b.mono ? "30px" : "26px"};font-weight:700;letter-spacing:${b.mono ? ".18em" : "0"};color:${COR.texto};font-family:${b.mono ? MONO : FONTE}">${escapar(b.valor)}</div>
</td></tr></table>`;
    case "detalhes":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;border:1px solid ${COR.borda};border-radius:12px;border-collapse:separate;overflow:hidden">
${b.linhas
  .map(
    ([k, v], i) =>
      `<tr><td style="padding:10px 14px;font-size:13px;color:${COR.suave};${i ? `border-top:1px solid ${COR.borda};` : ""}white-space:nowrap">${escapar(k)}</td><td align="right" style="padding:10px 14px;font-size:14px;font-weight:600;color:${COR.texto};${i ? `border-top:1px solid ${COR.borda};` : ""}word-break:break-word">${escapar(v)}</td></tr>`,
  )
  .join("\n")}
</table>`;
    case "aviso": {
      const t = TONS[b.tom ?? "info"];
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px"><tr><td style="background:${t.fundo};border:1px solid ${t.borda};border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.55;color:${t.texto}">${escapar(b.texto)}</td></tr></table>`;
    }
    case "lista":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px">${b.itens
        .map(
          (item, i) =>
            `<tr><td valign="top" style="width:28px;padding:0 0 10px"><div style="width:22px;height:22px;border-radius:11px;background:${COR.acento};color:${COR.acentoTexto};font-size:12px;font-weight:700;line-height:22px;text-align:center">${i + 1}</div></td><td style="padding:1px 0 10px 6px;font-size:15px;line-height:1.55;color:${COR.texto}">${escapar(item)}</td></tr>`,
        )
        .join("")}</table>`;
    case "botao":
      return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 22px"><tr><td style="border-radius:10px;background:${COR.acento}">
<a href="${escapar(b.url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:${COR.acentoTexto};text-decoration:none;border-radius:10px;font-family:${FONTE}">${escapar(b.texto)}</a>
</td></tr></table>${
        primeiroBotao
          ? `<p style="margin:-8px 0 20px;font-size:12px;line-height:1.5;color:${COR.fraco}">Se o botão não funcionar, copie este endereço no navegador:<br><a href="${escapar(b.url)}" style="color:${COR.suave};word-break:break-all">${escapar(b.url)}</a></p>`
          : ""
      }`;
  }
}

function blocoTexto(b: Bloco): string[] {
  switch (b.tipo) {
    case "p":
    case "nota":
      return [b.texto, ""];
    case "destaque":
      return [b.rotulo ? `${b.rotulo}: ${b.valor}` : b.valor, ""];
    case "detalhes":
      return [...b.linhas.map(([k, v]) => `${k}: ${v}`), ""];
    case "aviso":
      return [`>> ${b.texto}`, ""];
    case "lista":
      return [...b.itens.map((it, i) => `${i + 1}. ${it}`), ""];
    case "botao":
      return [`${b.texto}: ${b.url}`, ""];
  }
}

function rodape(ctx: ContextoLayout): { html: string; texto: string[] } {
  const link = (rotulo: string, url: string) =>
    `<a href="${escapar(url)}" style="color:${COR.suave};text-decoration:underline">${escapar(rotulo)}</a>`;
  const motivo =
    ctx.categoria === "equipe"
      ? `Alerta interno da equipe ${ctx.loja}.`
      : ctx.categoria === "marketing"
        ? `Você recebeu este e-mail porque aceitou receber novidades do ${ctx.loja}.`
        : `Você recebeu este e-mail porque tem uma conta no ${ctx.loja}. Mensagens como esta são enviadas sempre, por segurança e para registro das suas operações.`;
  const links = [
    link("Central de suporte", ctx.urlApp("/app/suporte")),
    link("Termos de uso", ctx.urlApp("/termos")),
    link("Privacidade", ctx.urlApp("/privacidade")),
  ].join(" &nbsp;·&nbsp; ");
  const html = `<p style="margin:0 0 8px">${escapar(motivo)}</p>
${ctx.categoria !== "equipe" ? `<p style="margin:0 0 8px">${links}</p>` : ""}
${ctx.descadastro ? `<p style="margin:0 0 8px">Não quer mais receber? ${link("Descadastrar", ctx.descadastro)}</p>` : ""}
<p style="margin:0">Não responda: este endereço não recebe mensagens.${ctx.contato ? ` Fale com a gente em ${link(ctx.contato, `mailto:${ctx.contato}`)}.` : ""}</p>
${ctx.empresa ? `<p style="margin:8px 0 0">${escapar(ctx.empresa)}</p>` : ""}`;
  const texto = [
    "—",
    motivo,
    ...(ctx.categoria !== "equipe"
      ? [`Suporte: ${ctx.urlApp("/app/suporte")} · Termos: ${ctx.urlApp("/termos")} · Privacidade: ${ctx.urlApp("/privacidade")}`]
      : []),
    ...(ctx.descadastro ? [`Descadastrar: ${ctx.descadastro}`] : []),
    ...(ctx.contato ? [`Contato: ${ctx.contato}`] : []),
    ...(ctx.empresa ? [ctx.empresa] : []),
  ];
  return { html, texto };
}

export function renderizar(email: EmailMontado, ctx: ContextoLayout): { html: string; texto: string } {
  let viuBotao = false;
  const corpo = email.blocos
    .map((b) => {
      const primeiro = b.tipo === "botao" && !viuBotao;
      if (b.tipo === "botao") viuBotao = true;
      return blocoHtml(b, primeiro);
    })
    .join("\n");
  const rod = rodape(ctx);
  const faixa = ctx.categoria === "equipe" ? "#f59e0b" : COR.acento;

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escapar(email.titulo)}</title></head>
<body style="margin:0;padding:0;background:${COR.fundo};font-family:${FONTE};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapar(email.previa)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${COR.fundo};padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px">
<tr><td style="background:${COR.topo};border-radius:14px 14px 0 0;padding:18px 28px;border-bottom:3px solid ${faixa}">
<table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="width:28px;height:28px;border-radius:8px;background:${COR.acento};text-align:center;vertical-align:middle;font-size:16px;font-weight:800;color:${COR.acentoTexto};font-family:${FONTE}">${escapar(ctx.loja.charAt(0).toUpperCase())}</td>
<td style="padding-left:10px;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:.2px;font-family:${FONTE}">${escapar(ctx.loja)}</td>
</tr></table>
</td></tr>
<tr><td style="background:${COR.cartao};padding:30px 28px 14px;border-left:1px solid ${COR.borda};border-right:1px solid ${COR.borda}">
<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:${COR.texto};font-family:${FONTE}">${escapar(email.titulo)}</h1>
${email.saudacao ? p(email.saudacao) : ""}
${corpo}
</td></tr>
<tr><td style="background:${COR.cartao};border:1px solid ${COR.borda};border-top:0;border-radius:0 0 14px 14px;padding:0 28px 24px">
<div style="border-top:1px solid ${COR.borda};padding-top:16px;font-size:12px;line-height:1.6;color:${COR.fraco}">
${rod.html}
</div>
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const texto = [
    ctx.loja.toUpperCase(),
    "",
    email.titulo,
    "",
    ...(email.saudacao ? [email.saudacao, ""] : []),
    ...email.blocos.flatMap(blocoTexto),
    ...rod.texto,
  ].join("\n");

  return { html, texto };
}
