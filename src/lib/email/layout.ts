/**
 * Layout único de todos os e-mails do Hydra, no mesmo visual do painel
 * (tema escuro, superfícies quase pretas, borda fina, verde de destaque e
 * números em fonte mono). Puro: recebe o conteúdo já montado e devolve HTML
 * + texto puro — é o que permite a prévia em /admin/emails.
 *
 * Regras de HTML de e-mail: tabelas, estilos inline, sem CSS externo, SVG
 * nem fonte web. A logo é PNG: no envio vai como anexo inline (cid:logo,
 * base64 no corpo da mensagem), na prévia como data URI.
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
  /** `cid:logo` no envio; data URI na prévia; URL pública no envio em lote. */
  logoSrc: string;
  /** Só para marketing: link de descadastro. */
  descadastro?: string | null;
  /** Linha de identificação da empresa (razão social/CNPJ), se houver. */
  empresa?: string | null;
};

/* Tokens do tema escuro do painel (globals.css), convertidos para hex. */
const C = {
  fundo: "#050605",
  cartao: "#0b0d0b",
  painel: "#111411",
  borda: "#1d201d",
  separador: "#171a17",
  texto: "#f4f5f4",
  corpo: "#b9beb7",
  suave: "#838882",
  fraco: "#5f645e",
  acento: "#7fd146",
  acentoTexto: "#081004",
};

const TONS: Record<Tom, string> = {
  info: "#6ea8fe",
  sucesso: "#7fd146",
  alerta: "#e8b94a",
  perigo: "#f07070",
};

const ROTULO_CATEGORIA: Record<Categoria, string> = {
  transacional: "",
  seguranca: "Segurança",
  marketing: "Novidades",
  equipe: "Equipe",
};

const FONTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

export function escapar(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Valores com número (dinheiro, data, telefone, código) vão em mono, como no painel. */
const temNumero = (v: string) => /\d/.test(v);

function paragrafo(texto: string) {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${C.corpo}">${escapar(texto)}</p>`;
}

function blocoHtml(b: Bloco, primeiroBotao: boolean): string {
  switch (b.tipo) {
    case "p":
      return paragrafo(b.texto);

    case "nota":
      return `<p style="margin:0 0 8px;font-size:13px;line-height:1.55;color:${C.suave}">${escapar(b.texto)}</p>`;

    case "destaque":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 22px;border-collapse:separate"><tr><td style="background:${C.painel};border:1px solid ${C.borda};border-radius:12px;padding:18px 20px">
${b.rotulo ? `<div style="font-size:12px;line-height:1.4;color:${C.suave};margin:0 0 6px">${escapar(b.rotulo)}</div>` : ""}
<div style="font-family:${MONO};font-size:${b.mono ? "30px" : "28px"};line-height:1.15;font-weight:600;letter-spacing:${b.mono ? "6px" : "-0.5px"};color:${b.mono ? C.acento : C.texto}">${escapar(b.valor)}</div>
</td></tr></table>`;

    case "detalhes":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border-collapse:collapse">
${b.linhas
  .map(
    ([k, v]) =>
      `<tr><td style="padding:11px 0;border-top:1px solid ${C.separador};font-size:13px;line-height:1.4;color:${C.suave};vertical-align:top;white-space:nowrap;padding-right:16px">${escapar(k)}</td><td align="right" style="padding:11px 0;border-top:1px solid ${C.separador};font-size:14px;line-height:1.4;color:${C.texto};vertical-align:top;word-break:break-word;${temNumero(v) ? `font-family:${MONO};font-size:13px;` : ""}">${escapar(v)}</td></tr>`,
  )
  .join("\n")}
<tr><td colspan="2" style="border-top:1px solid ${C.separador};font-size:0;line-height:0">&nbsp;</td></tr>
</table>`;

    case "aviso":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border-collapse:separate"><tr><td style="background:${C.painel};border:1px solid ${C.borda};border-left:2px solid ${TONS[b.tom ?? "info"]};border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.55;color:${C.corpo}">${escapar(b.texto)}</td></tr></table>`;

    case "lista":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;border-collapse:collapse">${b.itens
        .map(
          (item, i) =>
            `<tr><td valign="top" style="width:34px;padding:10px 0;border-top:1px solid ${C.separador};font-family:${MONO};font-size:12px;line-height:1.7;color:${C.acento}">${String(i + 1).padStart(2, "0")}</td><td style="padding:10px 0;border-top:1px solid ${C.separador};font-size:14px;line-height:1.6;color:${C.corpo}">${escapar(item)}</td></tr>`,
        )
        .join("")}</table>`;

    case "botao":
      return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 22px;border-collapse:separate"><tr><td style="border-radius:10px;background:${C.acento}">
<a href="${escapar(b.url)}" style="display:inline-block;padding:12px 22px;font-family:${FONTE};font-size:14px;line-height:1.2;font-weight:600;color:${C.acentoTexto};text-decoration:none;border-radius:10px">${escapar(b.texto)}</a>
</td></tr></table>${
        primeiroBotao
          ? `<p style="margin:-10px 0 22px;font-size:12px;line-height:1.5;color:${C.fraco}">Se o botão não abrir, use este link:<br><a href="${escapar(b.url)}" style="color:${C.suave};text-decoration:underline;word-break:break-all">${escapar(b.url)}</a></p>`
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
      return [b.texto, ""];
    case "lista":
      return [...b.itens.map((it, i) => `${i + 1}. ${it}`), ""];
    case "botao":
      return [`${b.texto}: ${b.url}`, ""];
  }
}

function rodape(ctx: ContextoLayout): { html: string; texto: string[] } {
  const link = (rotulo: string, url: string) =>
    `<a href="${escapar(url)}" style="color:${C.suave};text-decoration:underline">${escapar(rotulo)}</a>`;
  const motivo =
    ctx.categoria === "equipe"
      ? `Mensagem interna da equipe ${ctx.loja}.`
      : ctx.categoria === "marketing"
        ? `Você recebe este e-mail porque aceitou receber novidades do ${ctx.loja}.`
        : `Você recebe este e-mail porque tem uma conta no ${ctx.loja}.`;
  const links =
    ctx.categoria === "equipe"
      ? ""
      : [
          link("Suporte", ctx.urlApp("/app/suporte")),
          link("Termos", ctx.urlApp("/termos")),
          link("Privacidade", ctx.urlApp("/privacidade")),
        ].join(`<span style="color:${C.fraco}">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`);

  const html = `<p style="margin:0 0 6px">${escapar(motivo)}${ctx.descadastro ? ` ${link("Cancelar inscrição", ctx.descadastro)}.` : ""}</p>
${links ? `<p style="margin:0 0 6px">${links}</p>` : ""}
<p style="margin:0">Este endereço não recebe respostas.${ctx.contato ? ` Dúvidas: ${link(ctx.contato, `mailto:${ctx.contato}`)}` : ""}</p>
${ctx.empresa ? `<p style="margin:6px 0 0">${escapar(ctx.empresa)}</p>` : ""}`;

  const texto = [
    "--",
    motivo,
    ...(ctx.descadastro ? [`Cancelar inscrição: ${ctx.descadastro}`] : []),
    ...(ctx.categoria !== "equipe"
      ? [`Suporte: ${ctx.urlApp("/app/suporte")}`, `Termos: ${ctx.urlApp("/termos")}`, `Privacidade: ${ctx.urlApp("/privacidade")}`]
      : []),
    ...(ctx.contato ? [`Dúvidas: ${ctx.contato}`] : []),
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
  const etiqueta = ROTULO_CATEGORIA[ctx.categoria];

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${escapar(email.titulo)}</title>
<style>:root{color-scheme:dark}body{margin:0;padding:0}a{color:inherit}@media (max-width:600px){.cartao{padding:26px 20px 22px!important}.titulo{font-size:20px!important}}</style></head>
<body style="margin:0;padding:0;background:${C.fundo};font-family:${FONTE};-webkit-text-size-adjust:100%;color:${C.corpo}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all">${escapar(email.previa)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${C.fundo}" style="background:${C.fundo}"><tr><td align="center" style="padding:32px 12px 40px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px">

<tr><td style="padding:0 4px 18px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
<td style="vertical-align:middle"><a href="${escapar(ctx.urlApp("/"))}" style="text-decoration:none">
<table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="vertical-align:middle"><img src="${escapar(ctx.logoSrc)}" width="30" height="30" alt="${escapar(ctx.loja)}" style="display:block;border:0;border-radius:8px;width:30px;height:30px"></td>
<td style="vertical-align:middle;padding-left:10px;font-size:16px;font-weight:600;letter-spacing:-0.2px;color:${C.texto}">${escapar(ctx.loja)}</td>
</tr></table></a></td>
${etiqueta ? `<td align="right" style="vertical-align:middle;font-size:12px;color:${C.suave}">${escapar(etiqueta)}</td>` : ""}
</tr></table>
</td></tr>

<tr><td class="cartao" bgcolor="${C.cartao}" style="background:${C.cartao};border:1px solid ${C.borda};border-radius:16px;padding:32px 32px 26px">
<h1 class="titulo" style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-0.3px;color:${C.texto}">${escapar(email.titulo)}</h1>
${email.saudacao ? paragrafo(email.saudacao) : ""}
${corpo}
</td></tr>

<tr><td style="padding:20px 6px 0;font-size:12px;line-height:1.65;color:${C.fraco}">
${rod.html}
</td></tr>

</table>
</td></tr></table>
</body></html>`;

  const texto = [
    ctx.loja,
    "",
    email.titulo,
    "",
    ...(email.saudacao ? [email.saudacao, ""] : []),
    ...email.blocos.flatMap(blocoTexto),
    ...rod.texto,
  ].join("\n");

  return { html, texto };
}
