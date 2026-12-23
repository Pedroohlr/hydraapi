// Gera src/lib/icones-embutidos.ts a partir dos pacotes @iconify-json/*
// (dev-only, cada um com o JSON cru de uma coleção inteira — vários MB).
// Roda com `npm run icons:gerar`, nunca é importado pelo app: só o arquivo
// gerado (alguns KB, só com os ícones usados) entra no bundle.
//
// Pra adicionar um ícone novo: inclui o nome na lista NEEDED do prefixo
// certo e roda o script de novo.
import { readFileSync, writeFileSync } from "node:fs";

const NEEDED = {
  lucide: [
    "network", "layers", "shield-check", "globe", "timer", "check", "x",
    "arrow-right", "circle-ellipsis", "loader-circle", "signal", "clock-alert",
    "ban", "circle-help", "mail-check", "circle-slash", "message-square-dot",
    "user-round", "mail", "pencil", "wallet", "log-out", "save", "credit-card",
    "refresh-cw", "shopping-cart", "map-pin", "arrow-left", "plus", "inbox",
    "layout-dashboard", "tags", "users", "settings", "external-link",
    "trending-up", "server", "percent", "store", "shield", "piggy-bank",
    "undo-2", "search", "package-search", "trash-2", "home", "smartphone",
    "pin", "arrow-down-to-line", "receipt", "scroll-text", "zap",
    "circle-check", "circle-alert", "eye-off", "eye", "unlock", "copy",
    "key-round", "terminal", "book-open", "code", "life-buoy", "send",
    "message-circle",
  ],
  logos: [
    "adobe-icon", "airbnb-icon", "apple", "bolt-icon", "claude-icon",
    "discord-icon", "facebook", "firebase-icon", "google-icon",
    "linkedin-icon", "linode", "microsoft-icon", "netflix-icon",
    "openai-icon", "oracle", "paypal", "reddit-icon", "samsung", "signal",
    "skype", "spotify-icon", "steam", "telegram", "tiktok-icon",
    "twilio-icon", "twitch", "whatsapp-icon", "yandex-ru",
  ],
  "skill-icons": ["instagram"],
  "simple-icons": [
    "adidas", "airtel", "alibabadotcom", "aliexpress", "allegro", "amazon",
    "badoo", "baidu", "battledotnet", "bilibili", "binance", "bookingdotcom",
    "bunq", "burgerking", "carrefour", "clubhouse", "cocacola", "coinbase",
    "deliveroo", "docusign", "doordash", "ebay", "epicgames", "etsy",
    "fiverr", "flipkart", "foodpanda", "freelancer", "glovo", "gojek",
    "grab", "hostinger", "icq", "ifood", "indeed", "kaggle", "kakaotalk",
    "kfc", "kuaishou", "line", "lyft", "mcdonalds", "mercadopago", "monzo",
    "naver", "nike", "nubank", "okx", "payoneer", "picpay", "proton",
    "protonmail", "pubg", "razer", "revolut", "roblox", "shopee",
    "sinaweibo", "snapchat", "supercell", "swiggy", "taobao", "tencentqq",
    "tinder", "tradingview", "uber", "ubisoft", "viber", "vinted", "vk",
    "walmart", "wechat", "wise", "wish", "x", "xbox", "xiaomi", "zalo",
    "zara", "zoho", "zomato",
  ],
  // País de proxy é aberto (o fornecedor pode devolver qualquer um), então
  // aqui não dá pra escolher a dedo como nos outros — pega todo código ISO
  // de 2 letras do pacote inteiro (ver TUDO_ISO_2_LETRAS abaixo).
  "circle-flags": "TUDO_ISO_2_LETRAS",
};

function pickIcons(set, names) {
  const icons = {};
  const aliases = {};
  const resolve = (name, depth = 0) => {
    if (depth > 5 || icons[name]) return;
    if (set.icons[name]) {
      icons[name] = set.icons[name];
      return;
    }
    const alias = set.aliases?.[name];
    if (alias) {
      aliases[name] = alias;
      resolve(alias.parent, depth + 1);
    }
  };
  names.forEach((n) => resolve(n));
  return {
    prefix: set.prefix,
    width: set.width,
    height: set.height,
    icons,
    aliases,
  };
}

const filtrados = Object.entries(NEEDED).map(([pkg, names]) => {
  const raw = JSON.parse(
    readFileSync(`./node_modules/@iconify-json/${pkg}/icons.json`, "utf8"),
  );

  if (names === "TUDO_ISO_2_LETRAS") {
    const codigos = Object.keys(raw.icons).filter((k) => /^[a-z]{2}$/.test(k));
    const icons = Object.fromEntries(codigos.map((c) => [c, raw.icons[c]]));
    return { prefix: raw.prefix, width: raw.width, height: raw.height, icons, aliases: {} };
  }

  const resultado = pickIcons(raw, names);
  const faltando = names.filter(
    (n) => !resultado.icons[n] && !resultado.aliases[n],
  );
  if (faltando.length) {
    console.error(`[${pkg}] ícones não encontrados:`, faltando);
    process.exitCode = 1;
  }
  return resultado;
});

const saida = `// Gerado por scripts/gerar-icones.mjs a partir de @iconify-json/*. Não
// editar à mão — pra adicionar um ícone novo, inclui o nome em NEEDED nesse
// script e roda \`npm run icons:gerar\` de novo.
import type { IconifyJSON } from "@iconify/types";

// prettier-ignore
export const ICONES_EMBUTIDOS: IconifyJSON[] = ${JSON.stringify(filtrados)};
`;

writeFileSync("./src/lib/icones-embutidos.ts", saida);
console.log("OK — escrito em src/lib/icones-embutidos.ts");
for (const r of filtrados) {
  console.log(
    `  ${r.prefix}: ${Object.keys(r.icons).length} ícones, ${Object.keys(r.aliases).length} aliases`,
  );
}
