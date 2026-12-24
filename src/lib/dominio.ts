/**
 * Constantes do domínio de números virtuais. Tudo aqui é estático e seguro
 * para componentes client: rótulos comerciais, regras de cada rota (espelhadas
 * da integração para a UI validar antes de gastar saldo) e textos de status.
 *
 * Internamente as rotas continuam numeradas 1/2/3 (é o que a API pública e o
 * banco guardam); o cliente só vê o rótulo comercial.
 */

export const SERVIDORES = [1, 2, 3] as const;
export type Servidor = (typeof SERVIDORES)[number];

export function ehServidor(valor: unknown): valor is Servidor {
  return valor === 1 || valor === 2 || valor === 3;
}

export const INFO_SERVIDOR: Record<
  Servidor,
  {
    /** Nome comercial mostrado ao cliente. Feminino: "a Rota Global". */
    rotulo: string;
    /** Uma linha: para que serve esta rota. */
    resumo: string;
    icone: string;
    /** Serviços que aceitam escolha de operadora. `"*"` = todos. */
    operadoraEm: "*" | string[];
    operadoras: string[];
    /** Rótulo do campo de operadora — na Rota Expressa são "linhas". */
    rotuloOperadora: string;
    permiteDdd: boolean;
    /** Cancelamento liberado só depois desse tempo (ms) a partir da compra. */
    esperaCancelamentoMs: number;
    permiteReuso: boolean;
  }
> = {
  1: {
    rotulo: "Rota Global",
    resumo: "Brasil e outros países, com boa disponibilidade no dia a dia.",
    icone: "lucide:globe",
    operadoraEm: ["whatsapp"],
    operadoras: ["tim", "surf", "links_field", "algartelecom"],
    rotuloOperadora: "Operadora",
    permiteDdd: false,
    esperaCancelamentoMs: 2 * 60 * 1000,
    permiteReuso: false,
  },
  2: {
    rotulo: "Rota Expressa",
    resumo: "Mais países disponíveis e cancelamento imediato.",
    icone: "lucide:zap",
    operadoraEm: ["whatsapp"],
    operadoras: ["virtual66", "virtual51"],
    rotuloOperadora: "Linha",
    permiteDdd: false,
    esperaCancelamentoMs: 0,
    permiteReuso: false,
  },
  3: {
    rotulo: "Rota Brasil",
    resumo: "Números brasileiros com escolha de operadora e DDD.",
    icone: "lucide:map-pin",
    operadoraEm: "*",
    operadoras: ["claro", "oi", "tim", "vivo", "nlt"],
    rotuloOperadora: "Operadora",
    permiteDdd: true,
    esperaCancelamentoMs: 0,
    permiteReuso: true,
  },
};

/** Faixa aceita para o cancelamento automático (minutos após a compra). */
export const CANCELAR_AUTO_MIN = 2;
export const CANCELAR_AUTO_MAX = 20;

/** A partir de quando a rota aceita cancelar (ou recusar sem SMS). */
export function cancelavelEm(criadoEm: Date, servidor: number | null): Date {
  const espera = servidor !== null && ehServidor(servidor) ? INFO_SERVIDOR[servidor].esperaCancelamentoMs : 0;
  return new Date(criadoEm.getTime() + espera);
}

/**
 * Momento do cancelamento automático: `minutos` após a compra, nunca antes de
 * a rota liberar o cancelamento. Null quando a preferência está desligada.
 */
export function momentoCancelarAuto(criadoEm: Date, servidor: number | null, minutos: number | null): Date | null {
  if (minutos === null || !Number.isInteger(minutos) || minutos < CANCELAR_AUTO_MIN || minutos > CANCELAR_AUTO_MAX) {
    return null;
  }
  const alvo = criadoEm.getTime() + minutos * 60_000;
  return new Date(Math.max(alvo, cancelavelEm(criadoEm, servidor).getTime()));
}

/** Nome comercial da rota; aceita qualquer valor (pedido antigo, null). */
export function rotuloServidor(servidor: number | null | undefined): string {
  return ehServidor(servidor) ? INFO_SERVIDOR[servidor].rotulo : "—";
}

/** Rótulo amigável das operadoras/linhas (o valor guardado é o identificador técnico). */
export const ROTULO_OPERADORA: Record<string, string> = {
  tim: "TIM",
  surf: "Surf Telecom",
  links_field: "Links Field",
  algartelecom: "Algar Telecom",
  virtual66: "Linha A",
  virtual51: "Linha B",
  claro: "Claro",
  oi: "Oi",
  vivo: "Vivo",
  nlt: "NLT",
};

export function rotuloOperadora(operadora: string | null | undefined): string {
  if (!operadora) return "Automática";
  return ROTULO_OPERADORA[operadora] ?? operadora.replace(/[_-]+/g, " ").toUpperCase();
}

/** O DDD, na Rota Brasil, encarece o número em 30%. */
export const ACRESCIMO_DDD = 0.3;

/** Validade aproximada de um número, quando o pedido não traz a própria. */
export const VALIDADE_NUMERO_MS = 20 * 60 * 1000;

export function aceitaOperadora(servidor: Servidor, produto: string): boolean {
  const { operadoraEm } = INFO_SERVIDOR[servidor];
  return operadoraEm === "*" || operadoraEm.includes(produto);
}

export type Pais = {
  /** Identificador do país usado na integração (ex.: "brazil"). */
  codigo: string;
  nome: string;
  bandeira: string;
  /** Ícone quadrado (circle-flags) — preferir a este em vez do emoji. */
  icone: string;
};

export const PAISES: Pais[] = [
  { codigo: "brazil", nome: "Brasil", bandeira: "🇧🇷", icone: "circle-flags:br" },
  { codigo: "usa", nome: "Estados Unidos", bandeira: "🇺🇸", icone: "circle-flags:us" },
  { codigo: "colombia", nome: "Colômbia", bandeira: "🇨🇴", icone: "circle-flags:co" },
  { codigo: "thailand", nome: "Tailândia", bandeira: "🇹🇭", icone: "circle-flags:th" },
  { codigo: "turkey", nome: "Turquia", bandeira: "🇹🇷", icone: "circle-flags:tr" },
  { codigo: "mexico", nome: "México", bandeira: "🇲🇽", icone: "circle-flags:mx" },
  { codigo: "newzealand", nome: "Nova Zelândia", bandeira: "🇳🇿", icone: "circle-flags:nz" },
  { codigo: "greece", nome: "Grécia", bandeira: "🇬🇷", icone: "circle-flags:gr" },
  { codigo: "poland", nome: "Polônia", bandeira: "🇵🇱", icone: "circle-flags:pl" },
  { codigo: "croatia", nome: "Croácia", bandeira: "🇭🇷", icone: "circle-flags:hr" },
  { codigo: "indonesia", nome: "Indonésia", bandeira: "🇮🇩", icone: "circle-flags:id" },
  { codigo: "portugal", nome: "Portugal", bandeira: "🇵🇹", icone: "circle-flags:pt" },
  { codigo: "austria", nome: "Áustria", bandeira: "🇦🇹", icone: "circle-flags:at" },
  { codigo: "argentina", nome: "Argentina", bandeira: "🇦🇷", icone: "circle-flags:ar" },
  { codigo: "canada", nome: "Canadá", bandeira: "🇨🇦", icone: "circle-flags:ca" },
  { codigo: "estonia", nome: "Estônia", bandeira: "🇪🇪", icone: "circle-flags:ee" },
  { codigo: "finland", nome: "Finlândia", bandeira: "🇫🇮", icone: "circle-flags:fi" },
  { codigo: "israel", nome: "Israel", bandeira: "🇮🇱", icone: "circle-flags:il" },
  { codigo: "angola", nome: "Angola", bandeira: "🇦🇴", icone: "circle-flags:ao" },
];

const PAIS_POR_CODIGO = new Map(PAISES.map((p) => [p.codigo, p]));

export function paisPorCodigo(codigo: string | null | undefined): Pais {
  if (!codigo) return PAIS_POR_CODIGO.get("brazil")!;
  return (
    PAIS_POR_CODIGO.get(codigo) ?? {
      codigo,
      nome: codigo,
      bandeira: "🏳️",
      icone: "circle-flags:xx",
    }
  );
}

/**
 * Serviços com nome amigável e ícone. A lista real vem da API
 * (`GET /services`), isso aqui só enfeita o que ela devolver.
 */
export const SERVICOS_CONHECIDOS: Record<string, { nome: string; icone: string }> = {
  adidas: { nome: "Adidas", icone: "simple-icons:adidas" },
  adobe: { nome: "Adobe", icone: "logos:adobe-icon" },
  airbnb: { nome: "airbnb", icone: "logos:airbnb-icon" },
  airtel: { nome: "Airtel", icone: "simple-icons:airtel" },
  alibaba: { nome: "Alibaba", icone: "simple-icons:alibabadotcom" },
  aliexpress: { nome: "AliExpress", icone: "simple-icons:aliexpress" },
  allegro: { nome: "Allegro", icone: "simple-icons:allegro" },
  amazon: { nome: "Amazon", icone: "simple-icons:amazon" },
  anyother: { nome: "Outros serviços", icone: "lucide:circle-ellipsis" },
  apple: { nome: "Apple", icone: "logos:apple" },
  badoo: { nome: "Badoo", icone: "simple-icons:badoo" },
  baidu: { nome: "Baidu", icone: "simple-icons:baidu" },
  bilibili: { nome: "Bilibili", icone: "simple-icons:bilibili" },
  binance: { nome: "Binance", icone: "simple-icons:binance" },
  blizzard: { nome: "Blizzard", icone: "simple-icons:battledotnet" },
  bolt: { nome: "Bolt", icone: "logos:bolt-icon" },
  bookingcom: { nome: "Booking.com", icone: "simple-icons:bookingdotcom" },
  bunq: { nome: "bunq", icone: "simple-icons:bunq" },
  burgerking: { nome: "Burger King", icone: "simple-icons:burgerking" },
  carrefour: { nome: "Carrefour", icone: "simple-icons:carrefour" },
  claude: { nome: "Claude", icone: "logos:claude-icon" },
  claudeai: { nome: "Claude", icone: "logos:claude-icon" },
  clubhouse: { nome: "Clubhouse", icone: "simple-icons:clubhouse" },
  cocacola: { nome: "Coca-Cola", icone: "simple-icons:cocacola" },
  coinbase: { nome: "Coinbase", icone: "simple-icons:coinbase" },
  deliveroo: { nome: "Deliveroo", icone: "simple-icons:deliveroo" },
  discord: { nome: "Discord", icone: "logos:discord-icon" },
  docusign: { nome: "DocuSign", icone: "simple-icons:docusign" },
  doordash: { nome: "DoorDash", icone: "simple-icons:doordash" },
  ebay: { nome: "eBay", icone: "simple-icons:ebay" },
  epicgames: { nome: "Epic Games", icone: "simple-icons:epicgames" },
  etsy: { nome: "Etsy", icone: "simple-icons:etsy" },
  facebook: { nome: "Facebook", icone: "logos:facebook" },
  firebase: { nome: "Firebase", icone: "logos:firebase-icon" },
  fiverr: { nome: "Fiverr", icone: "simple-icons:fiverr" },
  flipkart: { nome: "Flipkart", icone: "simple-icons:flipkart" },
  foodpanda: { nome: "foodpanda", icone: "simple-icons:foodpanda" },
  freelancer: { nome: "Freelancer", icone: "simple-icons:freelancer" },
  freelancercom: { nome: "Freelancer", icone: "simple-icons:freelancer" },
  glovo: { nome: "Glovo", icone: "simple-icons:glovo" },
  gojek: { nome: "Gojek", icone: "simple-icons:gojek" },
  google: { nome: "Google / Gmail / YouTube", icone: "logos:google-icon" },
  googlechat: { nome: "Google Chat", icone: "logos:google-icon" },
  googlemessenger: { nome: "Google Mensagens", icone: "logos:google-icon" },
  googlevoice: { nome: "Google Voice", icone: "logos:google-icon" },
  grab: { nome: "Grab", icone: "simple-icons:grab" },
  hostinger: { nome: "Hostinger", icone: "simple-icons:hostinger" },
  icq: { nome: "ICQ", icone: "simple-icons:icq" },
  ifood: { nome: "iFood", icone: "simple-icons:ifood" },
  indeed: { nome: "Indeed", icone: "simple-icons:indeed" },
  instagram: { nome: "Instagram", icone: "skill-icons:instagram" },
  kaggle: { nome: "Kaggle", icone: "simple-icons:kaggle" },
  kakaotalk: { nome: "KakaoTalk", icone: "simple-icons:kakaotalk" },
  kfc: { nome: "KFC", icone: "simple-icons:kfc" },
  kwai: { nome: "Kwai", icone: "simple-icons:kuaishou" },
  line: { nome: "LINE", icone: "simple-icons:line" },
  linkedin: { nome: "LinkedIn", icone: "logos:linkedin-icon" },
  linode: { nome: "Linode", icone: "logos:linode" },
  lyft: { nome: "Lyft", icone: "simple-icons:lyft" },
  mcdonalds: { nome: "McDonald's", icone: "simple-icons:mcdonalds" },
  mercado: { nome: "Mercado Livre / Pago", icone: "simple-icons:mercadopago" },
  microsoft: { nome: "Microsoft", icone: "logos:microsoft-icon" },
  monzo: { nome: "Monzo", icone: "simple-icons:monzo" },
  naver: { nome: "Naver", icone: "simple-icons:naver" },
  netflix: { nome: "Netflix", icone: "logos:netflix-icon" },
  nike: { nome: "Nike", icone: "simple-icons:nike" },
  nubank: { nome: "Nubank", icone: "simple-icons:nubank" },
  okx: { nome: "OKX", icone: "simple-icons:okx" },
  openai: { nome: "ChatGPT", icone: "logos:openai-icon" },
  oraclecloud: { nome: "Oracle Cloud", icone: "logos:oracle" },
  payoneer: { nome: "Payoneer", icone: "simple-icons:payoneer" },
  paypal: { nome: "PayPal", icone: "logos:paypal" },
  picpay: { nome: "PicPay", icone: "simple-icons:picpay" },
  proton: { nome: "Proton", icone: "simple-icons:proton" },
  protonmail: { nome: "Proton Mail", icone: "simple-icons:protonmail" },
  pubg: { nome: "PUBG", icone: "simple-icons:pubg" },
  razer: { nome: "Razer", icone: "simple-icons:razer" },
  reddit: { nome: "Reddit", icone: "logos:reddit-icon" },
  revolut: { nome: "Revolut", icone: "simple-icons:revolut" },
  roblox: { nome: "Roblox", icone: "simple-icons:roblox" },
  samsungshop: { nome: "Samsung", icone: "logos:samsung" },
  shopee: { nome: "Shopee", icone: "simple-icons:shopee" },
  signal: { nome: "Signal", icone: "logos:signal" },
  skype: { nome: "Skype", icone: "logos:skype" },
  snapchat: { nome: "Snapchat", icone: "simple-icons:snapchat" },
  spotify: { nome: "Spotify", icone: "logos:spotify-icon" },
  steam: { nome: "Steam", icone: "logos:steam" },
  supercell: { nome: "Supercell", icone: "simple-icons:supercell" },
  swiggy: { nome: "Swiggy", icone: "simple-icons:swiggy" },
  taobao: { nome: "Taobao", icone: "simple-icons:taobao" },
  telegram: { nome: "Telegram", icone: "logos:telegram" },
  tencentqq: { nome: "QQ", icone: "simple-icons:tencentqq" },
  tiktok: { nome: "TikTok", icone: "logos:tiktok-icon" },
  tinder: { nome: "Tinder", icone: "simple-icons:tinder" },
  tradingview: { nome: "TradingView", icone: "simple-icons:tradingview" },
  twilio: { nome: "Twilio", icone: "logos:twilio-icon" },
  twitch: { nome: "Twitch", icone: "logos:twitch" },
  twitter: { nome: "X (Twitter)", icone: "simple-icons:x" },
  uber: { nome: "Uber", icone: "simple-icons:uber" },
  ubisoft: { nome: "Ubisoft", icone: "simple-icons:ubisoft" },
  viber: { nome: "Viber", icone: "simple-icons:viber" },
  vinted: { nome: "Vinted", icone: "simple-icons:vinted" },
  vkcom: { nome: "VK", icone: "simple-icons:vk" },
  walmart: { nome: "Walmart", icone: "simple-icons:walmart" },
  wechat: { nome: "WeChat", icone: "simple-icons:wechat" },
  weibo: { nome: "Weibo", icone: "simple-icons:sinaweibo" },
  whatsapp: { nome: "WhatsApp", icone: "logos:whatsapp-icon" },
  wise: { nome: "Wise", icone: "simple-icons:wise" },
  wish: { nome: "Wish", icone: "simple-icons:wish" },
  x: { nome: "X (Twitter)", icone: "simple-icons:x" },
  xbox: { nome: "Xbox", icone: "simple-icons:xbox" },
  xiaomi: { nome: "Xiaomi", icone: "simple-icons:xiaomi" },
  yandex: { nome: "Yandex", icone: "logos:yandex-ru" },
  zalo: { nome: "Zalo", icone: "simple-icons:zalo" },
  zara: { nome: "Zara", icone: "simple-icons:zara" },
  zoho: { nome: "Zoho", icone: "simple-icons:zoho" },
  zomato: { nome: "Zomato", icone: "simple-icons:zomato" },
};

/**
 * Ordem de destaque: os serviços mais procurados (reconhecimento global +
 * demanda típica de verificação por SMS) vêm primeiro no catálogo, o resto
 * segue ordenado por preço. Não é estatística de venda real — o painel ainda
 * não conta vendas por serviço — é curadoria manual; dá pra trocar por
 * `COUNT` em cima de `Pedido.produto` se um dia isso passar a existir.
 */
export const SERVICOS_DESTAQUE = [
  "whatsapp",
  "telegram",
  "instagram",
  "facebook",
  "tiktok",
  "google",
  "discord",
  "snapchat",
  "reddit",
  "linkedin",
  "twitter",
  "x",
  "tinder",
  "badoo",
  "openai",
  "claude",
  "claudeai",
  "amazon",
  "paypal",
  "mercado",
  "nubank",
  "picpay",
  "ifood",
  "uber",
  "shopee",
  "aliexpress",
  "netflix",
  "spotify",
  "steam",
  "binance",
  "coinbase",
  "microsoft",
  "apple",
  "airbnb",
  "bookingcom",
  "kwai",
  "line",
  "wechat",
  "kakaotalk",
  "viber",
  "skype",
  "signal",
  "vkcom",
  "weibo",
  "ebay",
  "walmart",
  "anyother",
] as const;

export function ehDestaque(produto: string): boolean {
  return (SERVICOS_DESTAQUE as readonly string[]).includes(produto);
}

/** Posição no destaque, pra ordenar; serviços fora da lista vão pro fim. */
export function ordemDestaque(produto: string): number {
  const i = (SERVICOS_DESTAQUE as readonly string[]).indexOf(produto);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

export function nomeServico(produto: string): string {
  return SERVICOS_CONHECIDOS[produto]?.nome ?? produto;
}

export function iconeServico(produto: string): string {
  return SERVICOS_CONHECIDOS[produto]?.icone ?? "lucide:message-square-dot";
}

export const STATUS_PEDIDO = [
  "PENDING",
  "RECEIVED",
  "FINISHED",
  "CANCELED",
  "TIMEOUT",
  "BANNED",
] as const;

export type StatusPedido = (typeof STATUS_PEDIDO)[number];

export const INFO_STATUS: Record<
  StatusPedido,
  { rotulo: string; cor: "default" | "accent" | "success" | "warning" | "danger"; icone: string }
> = {
  PENDING: { rotulo: "Aguardando SMS", cor: "warning", icone: "lucide:loader-circle" },
  RECEIVED: { rotulo: "Número ativo", cor: "accent", icone: "lucide:signal" },
  FINISHED: { rotulo: "Concluído", cor: "success", icone: "lucide:check" },
  CANCELED: { rotulo: "Cancelado", cor: "default", icone: "lucide:x" },
  TIMEOUT: { rotulo: "Expirado", cor: "default", icone: "lucide:clock-alert" },
  BANNED: { rotulo: "Reportado", cor: "danger", icone: "lucide:ban" },
};

export function infoStatus(status: string) {
  return (
    INFO_STATUS[status as StatusPedido] ?? {
      rotulo: status,
      cor: "default" as const,
      icone: "lucide:circle-help",
    }
  );
}

/**
 * Um pedido só está "em andamento" enquanto PENDING/RECEIVED. Atenção:
 * RECEIVED não quer dizer que o SMS chegou — em algumas rotas o número
 * já nasce assim. Quem decide isso é `messages.length`.
 */
export function pedidoEmAndamento(status: string): boolean {
  return status === "PENDING" || status === "RECEIVED";
}

export function formatarReais(valor: string | number): string {
  const numero = typeof valor === "string" ? Number(valor) : valor;
  if (!Number.isFinite(numero)) return "—";
  return numero.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarTelefone(telefone: string): string {
  const digitos = telefone.replace(/\D/g, "");
  // 55 + DDD (2) + 9 dígitos
  const br = digitos.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  if (br) return `+55 (${br[1]}) ${br[2]}-${br[3]}`;
  return `+${digitos}`;
}

export function formatarQuantidade(n: number): string {
  return n.toLocaleString("pt-BR");
}

export { formatarDataHora } from "./formato";

/**
 * Rótulos dos status locais (enum `StatusPedido` do Prisma) — o que o
 * cliente vê. INFO_STATUS, acima, são os status crus da integração.
 */
export const INFO_STATUS_LOCAL: Record<
  string,
  { rotulo: string; cor: "default" | "accent" | "success" | "warning" | "danger"; icone: string }
> = {
  CRIANDO: { rotulo: "Reservando número", cor: "warning", icone: "lucide:loader-circle" },
  AGUARDANDO: { rotulo: "Aguardando SMS", cor: "warning", icone: "lucide:loader-circle" },
  RECEBIDO: { rotulo: "Código recebido", cor: "success", icone: "lucide:mail-check" },
  CONCLUIDO: { rotulo: "Concluído", cor: "success", icone: "lucide:check" },
  CANCELADO: { rotulo: "Cancelado", cor: "default", icone: "lucide:x" },
  EXPIRADO: { rotulo: "Expirado", cor: "default", icone: "lucide:clock-alert" },
  REPORTADO: { rotulo: "Recusado pelo app", cor: "danger", icone: "lucide:ban" },
  FALHOU: { rotulo: "Não concluído", cor: "default", icone: "lucide:circle-slash" },
};

export function infoStatusLocal(status: string) {
  return (
    INFO_STATUS_LOCAL[status] ?? {
      rotulo: status,
      cor: "default" as const,
      icone: "lucide:circle-help",
    }
  );
}

/** Pedido que ainda pode receber SMS (espelho client-safe de `pedidoAtivo`). */
export function pedidoAtivoLocal(status: string): boolean {
  return status === "AGUARDANDO" || status === "RECEBIDO";
}

/** Ainda em andamento do ponto de vista do cliente (inclui a reserva). */
export function pedidoEmCurso(status: string): boolean {
  return status === "CRIANDO" || pedidoAtivoLocal(status);
}

/** Referência curta e estável do pedido/ticket, como o cliente vê: "#a1b2c3d4". */
export function referencia(id: string): string {
  return `#${id.slice(-8)}`;
}

/**
 * Por que o valor voltou, em linguagem de cliente. A chave é
 * `Pedido.motivoEstorno`; o status do pedido continua sendo o real.
 */
export const TEXTO_DEVOLUCAO: Record<string, string> = {
  fornecedor_falhou: "Não conseguimos reservar o número agora.",
  preso_criando: "A reserva do número não foi concluída.",
  sem_sms: "O SMS não chegou dentro da validade do número.",
  expirado: "O número expirou sem receber SMS.",
  cancelado: "Você cancelou o pedido antes de o SMS chegar.",
  reportado: "O aplicativo recusou o número e ele foi devolvido.",
  nao_encontrado: "Não foi possível confirmar este pedido.",
  manual: "Nossa equipe revisou o pedido e devolveu o valor.",
};

export function textoDevolucao(motivo: string | null | undefined): string {
  return (motivo && TEXTO_DEVOLUCAO[motivo]) || "O valor do pedido foi devolvido.";
}

/** Título e explicação do estado de um pedido, para a tela de acompanhamento. */
export function descreverPedido(p: {
  status: string;
  recebeuSms: boolean;
  estornado: boolean;
  motivoEstorno: string | null;
}): { titulo: string; texto: string } {
  if (p.estornado) {
    return {
      titulo: "Valor devolvido",
      texto: `${textoDevolucao(p.motivoEstorno)} O valor voltou para o seu saldo.`,
    };
  }
  switch (p.status) {
    case "CRIANDO":
      return { titulo: "Reservando seu número…", texto: "Leva só alguns segundos." };
    case "AGUARDANDO":
      return {
        titulo: "Aguardando o SMS",
        texto: "Informe o número no aplicativo e peça o código. Ele aparece aqui sozinho.",
      };
    case "RECEBIDO":
      return {
        titulo: "Código recebido",
        texto: "Use o código no aplicativo.",
      };
    case "CONCLUIDO":
      return p.recebeuSms
        ? { titulo: "Código recebido", texto: "Use o código no aplicativo. O número foi concluído." }
        : { titulo: "Pedido concluído", texto: "Tudo certo com este número." };
    case "CANCELADO":
      return { titulo: "Pedido cancelado", texto: "Este número foi devolvido." };
    case "EXPIRADO":
      return p.recebeuSms
        ? { titulo: "Número expirado", texto: "O código foi entregue antes da validade acabar." }
        : { titulo: "Número expirado", texto: "Nenhum SMS chegou dentro da validade." };
    case "REPORTADO":
      return { titulo: "Número recusado", texto: "O número foi devolvido a pedido seu." };
    case "FALHOU":
      return {
        titulo: "Não foi possível reservar",
        texto: "O pedido não foi concluído. Tente de novo ou escolha outra rota.",
      };
    default:
      return { titulo: infoStatusLocal(p.status).rotulo, texto: "" };
  }
}

/** Categorias do suporte. Vão no assunto do ticket como "[Categoria] …". */
export const CATEGORIAS_SUPORTE = [
  { id: "sms", rotulo: "SMS não chegou", icone: "lucide:message-square-dot" },
  { id: "numero", rotulo: "Problema com o número", icone: "lucide:smartphone" },
  { id: "pagamento", rotulo: "Pagamento ou recarga", icone: "lucide:credit-card" },
  { id: "conta", rotulo: "Minha conta", icone: "lucide:user-round" },
  { id: "api", rotulo: "API e integração", icone: "lucide:code" },
  { id: "outro", rotulo: "Outro assunto", icone: "lucide:circle-help" },
] as const;

export type CategoriaSuporte = (typeof CATEGORIAS_SUPORTE)[number]["id"];

/**
 * As abas da loja. Para o cliente é a mesma chave e o mesmo saldo em todos
 * os produtos. O status real (ativo/em breve) vem de `produtosDaLoja()`;
 * `disponivel` aqui é só o padrão.
 */
export type ProdutoLoja = {
  id: string;
  rotulo: string;
  resumo: string;
  icone: string;
  href: string;
  disponivel: boolean;
};

export const PRODUTOS_LOJA: ProdutoLoja[] = [
  {
    id: "numeros",
    rotulo: "Números",
    resumo: "SMS de verificação, na hora.",
    icone: "lucide:message-square-dot",
    href: "/app/comprar/numeros",
    disponivel: true,
  },
  {
    id: "proxies",
    rotulo: "Proxies",
    resumo: "Residencial, mobile, datacenter e IP fixo.",
    icone: "lucide:network",
    href: "/app/comprar/proxies",
    disponivel: false,
  },
  {
    id: "contas",
    rotulo: "Contas",
    resumo: "Perfis prontos para automação.",
    icone: "lucide:user-round",
    href: "/app/comprar/contas",
    disponivel: false,
  },
  {
    id: "email",
    rotulo: "E-mail temporário",
    resumo: "Caixas descartáveis, domínios próprios.",
    icone: "lucide:mail",
    href: "/app/comprar/email",
    disponivel: false,
  },
];
