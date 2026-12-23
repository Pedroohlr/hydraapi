/**
 * Testes dos e-mails: todos os modelos renderizam, a Resend recebe o corpo
 * certo, o histórico registra, descadastro é assinado e as travas de
 * frequência (checkout abandonado, saldo baixo) funcionam.
 *
 *   npm run test:email   (precisa do Postgres do .env)
 */
process.env.RESEND_API_KEY = "re_teste_falso";
process.env.EMAIL_REMETENTE = "Hydra <nao-responda@hydrapi.store>";
process.env.APP_URL = "https://hydrapi.store";
process.env.CONTATO_EMAIL = "suporte@hydrapi.store";
process.env.EMAIL_SUPORTE_ADMIN = "equipe@hydrapi.store";
process.env.JWT_SECRET ||= "segredo-de-teste-com-mais-de-32-caracteres!!";
process.env.MEUSMS_API_KEY ||= "x";
delete process.env.SMTP_HOST;
delete process.env.ALERTA_WEBHOOK_URL;

type Enviado = { url: string; corpo: unknown; cabecalhos: Record<string, string> };
const enviados: Enviado[] = [];
let falharProxima = 0;
const original = globalThis.fetch;
globalThis.fetch = (async (e: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof e === "string" ? e : e instanceof URL ? e.href : e.url;
  if (!url.startsWith("https://api.resend.com")) return original(e, init);
  const cabecalhos = Object.fromEntries(new Headers(init?.headers).entries());
  const corpo = JSON.parse(String(init?.body));
  enviados.push({ url, corpo, cabecalhos });
  if (falharProxima > 0) {
    falharProxima--;
    return new Response(JSON.stringify({ name: "validation_error", message: "domínio não verificado" }), { status: 422 });
  }
  if (url.endsWith("/emails/batch")) {
    return Response.json({ data: (corpo as unknown[]).map((_, i) => ({ id: `lote_${enviados.length}_${i}` })) });
  }
  return Response.json({ id: `re_${enviados.length}` });
}) as typeof fetch;

import { PrismaClient } from "@prisma/client";

let ok = 0;
let falhas = 0;
function t(nome: string, cond: unknown, extra?: unknown) {
  if (cond) {
    ok++;
    console.log(`  OK    ${nome}`);
  } else {
    falhas++;
    console.log(`  FALHA ${nome}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 600));
  }
}
const ultimo = () => enviados[enviados.length - 1] as Enviado & { corpo: Record<string, unknown> };

async function main() {
  const email = await import("../src/lib/email");
  const { MODELOS, IDS_MODELOS } = await import("../src/lib/email/modelos");
  const prisma = new PrismaClient();
  const sufixo = Date.now().toString(36);
  const criar = (n: string, extra: Record<string, unknown> = {}) =>
    prisma.usuario.create({
      data: { nome: `Teste ${n}`, email: `email-${n}-${sufixo}@exemplo.local`, senhaHash: "x", ...extra },
    });

  try {
    console.log("== 1. Todos os modelos renderizam ==");
    for (const id of IDS_MODELOS) {
      const p = await email.previaModelo(id);
      const m = MODELOS[id];
      const okHtml =
        p.html.startsWith("<!doctype html>") &&
        p.html.includes("Hydra") &&
        !p.html.includes("undefined") &&
        !p.html.includes("[object Object]") &&
        p.assunto.length > 3 &&
        p.texto.length > 20 &&
        !p.texto.includes("undefined");
      t(`${id} (${m.nome})`, okHtml, { assunto: p.assunto, trecho: p.texto.slice(0, 200) });
    }
    const mkt = await email.previaModelo("campanha");
    t("marketing tem link de descadastro", mkt.html.includes("/descadastrar?u=") && mkt.texto.includes("Cancelar inscrição:"));
    const trans = await email.previaModelo("recibo_recarga");
    t("transacional sem descadastro, com termos/privacidade", !trans.html.includes("descadastrar") && trans.html.includes("/termos"));
    const xss = await email.entregar("ticket_aberto", "xss@exemplo.local", {
      nome: "<script>alert(1)</script>",
      ticketId: "x",
      assunto: '"><img src=x onerror=alert(1)>',
      protocolo: "#X",
    });
    t("conteúdo do usuário é escapado no HTML", xss && !String(ultimo().corpo.html).includes("<script>alert") && !String(ultimo().corpo.html).includes("<img src=x"));

    console.log("== 2. Resend: corpo, cabeçalhos e histórico ==");
    const u = await criar("a", { saldoCentavos: 1500 });
    enviados.length = 0;
    const r1 = await email.enviarReciboRecarga({ usuarioId: u.id, centavos: 5000, metodo: "pix", pagamentoId: "pag_teste_1" });
    const e1 = ultimo();
    t("recibo enviado", r1 && e1.url === "https://api.resend.com/emails");
    t("Authorization Bearer", e1.cabecalhos.authorization === "Bearer re_teste_falso");
    t("Idempotency-Key do recibo", (e1.cabecalhos["idempotency-key"] ?? "").startsWith("recibo:pag_teste_1"));
    t("from / reply_to / to", e1.corpo.from === "Hydra <nao-responda@hydrapi.store>" && e1.corpo.reply_to === "suporte@hydrapi.store" && (e1.corpo.to as string[])[0] === u.email);
    t("assunto com valor", String(e1.corpo.subject).includes("R$") && String(e1.corpo.subject).includes("50,00"), e1.corpo.subject);
    t("versão texto presente", String(e1.corpo.text).includes("Recarga confirmada"));
    const anexos = e1.corpo.attachments as { filename: string; content: string; content_id: string }[] | undefined;
    t("logo vai inline em base64 (cid:logo)", String(e1.corpo.html).includes('src="cid:logo"') && anexos?.[0]?.content_id === "logo" && (anexos?.[0]?.content.length ?? 0) > 1000);
    t("prévia usa a logo em data URI", (await email.previaModelo("recibo_recarga")).html.includes("data:image/png;base64,"));
    t("tema escuro", String(e1.corpo.html).includes('content="dark"'));
    t("tag do modelo", JSON.stringify(e1.corpo.tags) === JSON.stringify([{ name: "modelo", value: "recibo_recarga" }]));
    const reg = await prisma.envioEmail.findFirst({ where: { usuarioId: u.id }, orderBy: { criadoEm: "desc" } });
    t("histórico ENVIADO com id do provedor", reg?.status === "ENVIADO" && reg.provedor === "resend" && reg.provedorId?.startsWith("re_"), reg);

    falharProxima = 1;
    const r2 = await email.enviarSessoesEncerradas(u.id);
    const reg2 = await prisma.envioEmail.findFirst({ where: { usuarioId: u.id, modelo: "sessoes_encerradas" } });
    t("erro do provedor não lança e fica no histórico", r2 === false && reg2?.status === "FALHOU" && (reg2.erro ?? "").includes("422"), reg2);

    console.log("== 3. Descadastro ==");
    const link = email.linkDescadastro(u.id);
    const q = new URL(link).searchParams;
    t("assinatura válida confere", email.conferirDescadastro(q.get("u"), q.get("t")));
    t("assinatura de outro usuário não confere", !email.conferirDescadastro("outro", q.get("t")));
    t("token adulterado não confere", !email.conferirDescadastro(u.id, (q.get("t") ?? "").replace(/.$/, "A")));
    const um = await criar("mkt", { emailMarketing: true });
    await email.enviarReativacao({ ...um, saldoCentavos: 900 });
    t("marketing leva List-Unsubscribe one-click", String((ultimo().corpo.headers as Record<string, string>)?.["List-Unsubscribe"]).includes("/api/email/descadastrar") && (ultimo().corpo.headers as Record<string, string>)?.["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click");
    const { POST } = await import("../src/app/api/email/descadastrar/route");
    const lk = new URL(email.linkDescadastro(um.id, true));
    const resp = await POST(new Request(lk.href, { method: "POST" }));
    const depois = await prisma.usuario.findUnique({ where: { id: um.id } });
    t("one-click POST desliga marketing", resp.status === 200 && depois?.emailMarketing === false);
    const ruim = await POST(new Request(`${lk.origin}${lk.pathname}?u=${um.id}&t=errado`, { method: "POST" }));
    t("one-click com token errado → 400", ruim.status === 400);

    console.log("== 4. Travas de frequência ==");
    const c = await criar("checkout");
    enviados.length = 0;
    const criadoEm = new Date(Date.now() - 60_000);
    const a1 = await email.enviarCheckoutAbandonado({ usuarioId: c.id, centavos: 3000, criadoEm });
    const a2 = await email.enviarCheckoutAbandonado({ usuarioId: c.id, centavos: 3000, criadoEm });
    t("checkout abandonado: 1 por dia", a1 === true && a2 === false && enviados.length === 1);
    const c2 = await criar("checkout2");
    await prisma.pagamento.create({ data: { usuarioId: c2.id, stripeSessionId: `cs_${sufixo}`, centavos: 1000, status: "PAGO" } });
    const a3 = await email.enviarCheckoutAbandonado({ usuarioId: c2.id, centavos: 3000, criadoEm });
    t("checkout abandonado: não avisa quem pagou depois", a3 === false);

    const s = await criar("saldo", { saldoCentavos: 400, alertaSaldoCentavos: 1000 });
    const b1 = await email.verificarSaldoBaixo(s.id);
    const b2 = await email.verificarSaldoBaixo(s.id);
    t("saldo baixo: avisa uma vez por dia", b1 === true && b2 === false);
    const s2 = await criar("saldo2", { saldoCentavos: 5000, alertaSaldoCentavos: 1000 });
    t("saldo acima do limite: não avisa", (await email.verificarSaldoBaixo(s2.id)) === false);
    const s3 = await criar("saldo3", { saldoCentavos: 100 });
    t("sem limite configurado: não avisa", (await email.verificarSaldoBaixo(s3.id)) === false);

    console.log("== 5. Estornos e código ==");
    const cli = await criar("pedido", { emailCodigoSms: true });
    const base = { usuarioId: cli.id, produto: "whatsapp", custoCentavos: 100, vendaCentavos: 190, telefone: "5511970005001" };
    const pApi = await prisma.pedido.create({ data: { ...base, origem: "api", estornadoEm: new Date(), motivoEstorno: "expirado", status: "EXPIRADO" } });
    const pCanc = await prisma.pedido.create({ data: { ...base, estornadoEm: new Date(), motivoEstorno: "cancelado", status: "CANCELADO" } });
    const pExp = await prisma.pedido.create({ data: { ...base, estornadoEm: new Date(), motivoEstorno: "expirado", status: "EXPIRADO" } });
    t("estorno de compra pela API não manda e-mail", (await email.enviarEstorno(pApi.id, "auto")) === false);
    t("cancelado pelo cliente não manda e-mail", (await email.enviarEstorno(pCanc.id, "auto")) === false);
    t("expirado pelo painel manda e-mail", (await email.enviarEstorno(pExp.id, "auto")) === true && String(ultimo().corpo.subject).includes("1,90"));
    t("texto do estorno usa telefone formatado", String(ultimo().corpo.text).includes("+55 (11) 97000-5001"));
    t("manual manda e-mail com motivo", (await email.enviarEstorno(pExp.id, "manual", "Código inválido")) && String(ultimo().corpo.text).includes("Código inválido"));
    const pSms = await prisma.pedido.create({
      data: { ...base, recebeuSms: true, status: "RECEBIDO", mensagens: [{ code: "482913", text: "Seu código é 482913" }] },
    });
    t("código por e-mail (opção ligada)", (await email.enviarCodigoSms(pSms.id)) && String(ultimo().corpo.subject).includes("482913"));
    await prisma.usuario.update({ where: { id: cli.id }, data: { emailCodigoSms: false } });
    t("código por e-mail desligado não envia", (await email.enviarCodigoSms(pSms.id)) === false);

    console.log("== 6. Equipe e lote ==");
    const adm = await email.enviarAvisoTicketAdmin({ ticketId: "t1", assunto: "Ajuda", clienteEmail: "fulano@exemplo.com" });
    t("aviso de ticket vai para EMAIL_SUPORTE_ADMIN com e-mail mascarado", adm && (ultimo().corpo.to as string[])[0] === "equipe@hydrapi.store" && String(ultimo().corpo.text).includes("fu***@exemplo.com"));
    const espera = await Promise.all([criar("esp1"), criar("esp2"), criar("esp3")]);
    const produto = `teste_${sufixo}`;
    await prisma.interesseProduto.createMany({ data: espera.map((x) => ({ usuarioId: x.id, produto })) });
    enviados.length = 0;
    const lanc = await email.avisarLancamento(produto);
    t("lançamento usa endpoint de lote", lanc.enviados === 3 && enviados.length === 1 && enviados[0].url.endsWith("/emails/batch"), lanc);
    const lote = enviados[0].corpo as Record<string, unknown>[];
    t("lote sem anexo, logo por URL pública", !lote[0].attachments && String(lote[0].html).includes("https://hydrapi.store/email-logo.png"));
    const lanc2 = await email.avisarLancamento(produto);
    t("lançamento não repete quem já foi avisado", lanc2.enviados === 0);

    console.log("== 7. Troca de e-mail (token com dado) ==");
    const tokens = await import("../src/lib/tokens-conta");
    const tk = await tokens.emitirToken(u.id, "TROCAR_EMAIL", "novo@exemplo.local");
    const consumo = await tokens.consumirToken("TROCAR_EMAIL", tk);
    t("token de troca devolve o e-mail novo", consumo?.dados === "novo@exemplo.local");
    t("token de troca é de uso único", (await tokens.consumirToken("TROCAR_EMAIL", tk)) === null);
  } finally {
    const ids = (await prisma.usuario.findMany({ where: { email: { endsWith: `-${sufixo}@exemplo.local` } }, select: { id: true } })).map((x) => x.id);
    await prisma.pedido.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.pagamento.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.envioEmail.deleteMany({ where: { OR: [{ usuarioId: { in: ids } }, { para: { endsWith: "@exemplo.local" } }, { para: "equipe@hydrapi.store" }] } });
    await prisma.usuario.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }

  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
