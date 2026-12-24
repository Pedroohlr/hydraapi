import type { Metadata } from "next";
import NextLink from "next/link";
import { connection } from "next/server";
import type { Lancamento, Pedido } from "@prisma/client";
import { Chip } from "@heroui/react";
import { IconesPainel } from "@/components/icones-painel";
import { MARCA, urlApi } from "@/components/marketing/site";
import { ERROS_API, type CodigoErroApi } from "@/lib/erros-api";
import {
  ACOES_NUMERO,
  LIMITES_API,
  LIMITE_FALHAS_AUTH,
  LIMITE_PAGINA_MAX,
  LIMITE_PAGINA_PADRAO,
  LIMITE_POR_IP,
  MOTIVOS_ESTORNO,
  STATUS_NUMERO,
  TIPOS_LANCAMENTO,
  serializarLancamento,
  serializarNumero,
  type MotivoEstornoPublico,
} from "@/lib/api-publica";
import { VALIDADE_IDEMPOTENCIA_MS } from "@/lib/idempotencia";
import { MAX_CHAVES_ATIVAS } from "@/lib/chave-api";
import { ACRESCIMO_DDD, CANCELAR_AUTO_MAX, CANCELAR_AUTO_MIN, INFO_SERVIDOR, PAISES, SERVIDORES } from "@/lib/dominio";
import { BlocoCodigo, ExemploCodigo, ProvedorLinguagem } from "./exemplo-codigo";
import { exemplosFluxoCompleto, exemplosWebhook, gerarExemplos } from "./exemplos";

export const metadata: Metadata = {
  title: "Documentação da API",
  description:
    "API REST para comprar números virtuais e receber SMS de verificação: autenticação, limites, erros, idempotência e exemplos em cURL, Node.js e Python.",
  alternates: { canonical: "/docs" },
};

/* ------------------------------------------------------------------ dados de exemplo */
// Os exemplos de resposta passam pelos MESMOS serializadores das rotas: se o
// formato mudar no código, a documentação muda junto.

const T0 = new Date("2026-12-23T14:30:00.000Z");
const mais = (s: number) => new Date(T0.getTime() + s * 1000);

const PEDIDO_EXEMPLO = {
  id: "cmj4x8k2p0001qz3l5v7h9a1b",
  usuarioId: "cmj0000000000000000000000",
  tipo: "NUMERO_VIRTUAL",
  meusmsId: null,
  produto: "whatsapp",
  servidor: 1,
  pais: "brazil",
  operadora: "tim",
  ddd: null,
  telefone: "5511987654321",
  quantidade: 1,
  custoCentavos: 0,
  vendaCentavos: 289,
  status: "AGUARDANDO",
  mensagens: [],
  recebeuSms: false,
  detalhes: {},
  estornadoEm: null,
  motivoEstorno: null,
  smsRecebidoEm: null,
  origem: "api",
  chaveApiId: null,
  erroCodigo: null,
  falhasNaoEncontrado: 0,
  expiraEm: mais(20 * 60),
  cancelarAutoEm: null,
  sincronizadoEm: T0,
  criadoEm: T0,
  atualizadoEm: T0,
} satisfies Pedido;

const PEDIDO_RECEBIDO: Pedido = {
  ...PEDIDO_EXEMPLO,
  status: "CONCLUIDO",
  recebeuSms: true,
  mensagens: [
    {
      code: "482913",
      text: "Seu código do WhatsApp: 482-913. Não compartilhe.",
      sender: "WhatsApp",
      received_at: mais(41).toISOString(),
    },
  ],
  smsRecebidoEm: mais(41),
  atualizadoEm: mais(42),
};

const PEDIDO_CONCLUIDO: Pedido = { ...PEDIDO_RECEBIDO, status: "CONCLUIDO", atualizadoEm: mais(70) };

const LANCAMENTOS_EXEMPLO: Lancamento[] = [
  {
    id: "cmj4x8k2p0002qz3l1c2d3e4f",
    usuarioId: PEDIDO_EXEMPLO.usuarioId,
    tipo: "COMPRA",
    centavos: -289,
    saldoDepoisCentavos: 4711,
    descricao: "Número de WhatsApp",
    pedidoId: PEDIDO_EXEMPLO.id,
    pagamentoId: null,
    autorId: null,
    criadoEm: T0,
  },
  {
    id: "cmj4w1a9b0000qz3lrecarga01",
    usuarioId: PEDIDO_EXEMPLO.usuarioId,
    tipo: "RECARGA",
    centavos: 5000,
    saldoDepoisCentavos: 5000,
    descricao: "Recarga via Pix",
    pedidoId: null,
    pagamentoId: "cmj4w1a9b0000qz3lpagto001",
    autorId: null,
    criadoEm: mais(-3600),
  },
];

const json = (v: unknown) => JSON.stringify(v, null, 2);
const ok = (data: unknown, extra?: object) => json({ ok: true, data, ...extra });

/* ------------------------------------------------------------------ textos de referência */

const DESCRICAO_STATUS: Record<(typeof STATUS_NUMERO)[number], string> = {
  CRIANDO:
    "Reservando o número. Normalmente dura segundos; numa instabilidade pode levar até 5 minutos e resolve sozinho (vira AGUARDANDO com o número, ou FALHOU com o valor devolvido).",
  AGUARDANDO: "Número entregue em `telefone`. Use-o no aplicativo e aguarde o SMS.",
  RECEBIDO: "Transitório: o código chegou e o número está sendo concluído. Na prática você verá direto `CONCLUIDO`.",
  CONCLUIDO: "O código chegou (está em `mensagens`) e o número foi concluído automaticamente. Estado final, sem estorno.",
  CANCELADO: "Cancelado (por você ou pela rede). Se nenhum SMS chegou, o valor foi devolvido. Estado final.",
  EXPIRADO: "O prazo do número acabou. Se nenhum SMS chegou, o valor foi devolvido. Estado final.",
  REPORTADO: "Número reportado com problema (`ban`). Se nenhum SMS chegou, o valor foi devolvido. Estado final.",
  FALHOU: "A compra não foi concluída. O valor foi devolvido. Estado final.",
};

const DESCRICAO_MOTIVO: Record<MotivoEstornoPublico, string> = {
  falha_na_compra: "A reserva do número não foi concluída.",
  sem_sms: "O pedido terminou sem nenhum SMS.",
  cancelado: "Cancelado antes de chegar SMS.",
  expirado: "Expirou sem SMS.",
  reportado: "Reportado (`ban`) antes de chegar SMS.",
  numero_indisponivel: "O número deixou de estar disponível na rede.",
  manual: "Devolução feita pelo nosso suporte.",
  outro: "Outro motivo.",
};

const DESCRICAO_ACAO: Record<(typeof ACOES_NUMERO)[number], { titulo: string; regra: string }> = {
  finish: {
    titulo: "Concluir",
    regra: "Opcional: o número já é concluído sozinho quando o código chega. Com código, responde 200 com o número CONCLUIDO; sem código, 409.",
  },
  cancel: {
    titulo: "Cancelar",
    regra:
      "Enquanto o pedido está ativo e nenhum SMS chegou, a partir de `cancelavel_em` (veja Cancelamento). O valor volta para o saldo.",
  },
  ban: {
    titulo: "Reportar",
    regra:
      "Antes do código, quando o aplicativo recusa o número (já cadastrado, bloqueado…). Segue a mesma espera do cancelamento e o valor volta.",
  },
  resend: {
    titulo: "Pedir outro SMS (descontinuado)",
    regra: "Sempre responde 409: o número é concluído quando o primeiro código chega. Para outro código, compre um novo número.",
  },
};

const ERROS_POR_ENDPOINT: Record<string, CodigoErroApi[]> = {
  comprar: [
    "saldo_insuficiente",
    "conta_suspensa",
    "sem_estoque",
    "preco_alterado",
    "produto_indisponivel",
    "limite_conta",
    "idempotencia_conflito",
    "requisicao_em_andamento",
    "indisponivel_temporariamente",
  ],
};

/* ------------------------------------------------------------------ componentes */

const INDICE = [
  { id: "introducao", titulo: "Introdução" },
  { id: "inicio-rapido", titulo: "Início rápido" },
  { id: "autenticacao", titulo: "Autenticação" },
  { id: "formato", titulo: "Formato das respostas" },
  { id: "erros", titulo: "Erros" },
  { id: "limites", titulo: "Limites" },
  { id: "idempotencia", titulo: "Idempotência" },
  { id: "paginacao", titulo: "Paginação" },
  { id: "ciclo-de-vida", titulo: "Ciclo de vida do número" },
  { id: "cancelamento", titulo: "Cancelamento" },
  { id: "sandbox", titulo: "Ambiente de testes" },
  { id: "permissoes", titulo: "Permissões e segurança" },
  { id: "webhooks", titulo: "Webhooks" },
  { id: "sdks", titulo: "SDKs" },
  { id: "endpoints", titulo: "Endpoints", filhos: true },
  { id: "get-saldo", titulo: "GET /saldo", nivel: 2 },
  { id: "get-extrato", titulo: "GET /extrato", nivel: 2 },
  { id: "get-catalogo", titulo: "GET /catalogo", nivel: 2 },
  { id: "post-numeros", titulo: "POST /numeros", nivel: 2 },
  { id: "get-numero", titulo: "GET /numeros/:id", nivel: 2 },
  { id: "post-acoes", titulo: "POST /numeros/:id/acoes", nivel: 2 },
  { id: "get-numeros", titulo: "GET /numeros", nivel: 2 },
  { id: "objeto-numero", titulo: "Objeto Número" },
  { id: "rotas-e-paises", titulo: "Servidores e países" },
];

function Codigo({ children }: { children: React.ReactNode }) {
  return <code className="mono text-[0.8em] rounded-md bg-surface-secondary px-1.5 py-0.5 break-words">{children}</code>;
}

/** Texto com `crases` vira <Codigo>. */
function Rico({ texto }: { texto: string }) {
  const partes = texto.split(/(`[^`]+`)/g);
  return (
    <>
      {partes.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") ? <Codigo key={i}>{p.slice(1, -1)}</Codigo> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

function Secao({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4">
      <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
        <a href={`#${id}`} className="hover:underline decoration-border underline-offset-4">
          {titulo}
        </a>
      </h2>
      {children}
    </section>
  );
}

function Tabela({ cabecalho, linhas }: { cabecalho: string[]; linhas: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="bg-surface-secondary text-left">
          <tr>
            {cabecalho.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {linhas.map((l, i) => (
            <tr key={i} className="align-top">
              {l.map((c, j) => (
                <td key={j} className={`px-3 py-2 ${j === 0 ? "whitespace-nowrap" : "text-muted"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Parametros({
  titulo,
  itens,
}: {
  titulo: string;
  itens: { nome: string; tipo: string; obrigatorio?: boolean; descricao: string }[];
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">{titulo}</h4>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {itens.map((p) => (
          <li key={p.nome} className="px-3 py-2.5 text-sm space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Codigo>{p.nome}</Codigo>
              <span className="text-xs text-muted">{p.tipo}</span>
              {p.obrigatorio && (
                <Chip size="sm" variant="soft" color="warning">
                  obrigatório
                </Chip>
              )}
            </div>
            <p className="text-muted">
              <Rico texto={p.descricao} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Endpoint({
  id,
  metodo,
  caminho,
  titulo,
  limite,
  children,
}: {
  id: string;
  metodo: "GET" | "POST";
  caminho: string;
  titulo: string;
  limite: { max: number; janelaMs: number };
  children: React.ReactNode;
}) {
  return (
    <article id={id} className="scroll-mt-24 rounded-2xl border border-border p-4 sm:p-6 space-y-4">
      <header className="space-y-2">
        <h3 className="text-lg font-semibold">{titulo}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Chip size="sm" variant="soft" color={metodo === "POST" ? "success" : "accent"}>
            {metodo}
          </Chip>
          <code className="mono text-sm break-all">{new URL(urlApi()).pathname}{caminho}</code>
          <span className="text-xs text-muted">
            · {limite.max} req/{Math.round(limite.janelaMs / 1000)} s
          </span>
        </div>
      </header>
      {children}
    </article>
  );
}

/* ------------------------------------------------------------------ página */

export default async function DocsPage() {
  // A URL pública vem do ambiente de execução (APP_URL), não do build.
  await connection();
  const base = urlApi();

  const s1 = INFO_SERVIDOR[1];
  const exemploCatalogo = ok({
    servidor: 1,
    servidor_nome: s1.rotulo,
    pais: "brazil",
    moeda: "BRL",
    opcoes: { operadoras: s1.operadoras, aceita_ddd: s1.permiteDdd, acrescimo_ddd_pct: null },
    itens: [
      {
        produto: "whatsapp",
        nome: "WhatsApp",
        preco_centavos: 289,
        moeda: "BRL",
        estoque: 1840,
        aceita_operadora: true,
        paises: ["brazil", "usa", "colombia"],
      },
      {
        produto: "telegram",
        nome: "Telegram",
        preco_centavos: 199,
        moeda: "BRL",
        estoque: 932,
        aceita_operadora: false,
        paises: ["brazil"],
      },
    ],
  });

  const exemploErro = json({
    ok: false,
    erro: {
      codigo: "saldo_insuficiente",
      mensagem: ERROS_API.saldo_insuficiente.mensagem,
      request_id: "req_Q2xX9mVt1kz8bP0a",
    },
  });

  const exemploErroCampo = json({
    ok: false,
    erro: {
      codigo: "parametro_invalido",
      mensagem: "servidor deve ser 1, 2 ou 3.",
      campo: "servidor",
      request_id: "req_7HcV0q2LmN4sT8wE",
    },
  });

  const camposNumero: { nome: string; tipo: string; descricao: string }[] = [
    { nome: "id", tipo: "string", descricao: "Identificador do número. Use nas consultas e ações." },
    { nome: "produto", tipo: "string", descricao: "Código do serviço (ex.: `whatsapp`)." },
    { nome: "produto_nome", tipo: "string", descricao: "Nome do serviço para exibição." },
    { nome: "servidor", tipo: "integer", descricao: "Servidor da compra (1, 2 ou 3)." },
    { nome: "servidor_nome", tipo: "string", descricao: "Nome comercial do servidor." },
    { nome: "pais", tipo: "string", descricao: "Código do país do número." },
    { nome: "operadora", tipo: "string | null", descricao: "Operadora, quando escolhida ou informada pela rede." },
    { nome: "ddd", tipo: "integer | null", descricao: "DDD escolhido, quando houver." },
    {
      nome: "telefone",
      tipo: "string | null",
      descricao: "Número com DDI, só dígitos (ex.: `5511987654321`). `null` enquanto `status` é `CRIANDO`.",
    },
    { nome: "status", tipo: "enum", descricao: "Veja o ciclo de vida." },
    { nome: "ativo", tipo: "boolean", descricao: "`true` em `AGUARDANDO` e `RECEBIDO`." },
    { nome: "encerrado", tipo: "boolean", descricao: "Estado final: o pedido não muda mais. Pare de consultar." },
    { nome: "recebeu_sms", tipo: "boolean", descricao: "Chegou pelo menos um SMS." },
    {
      nome: "mensagens",
      tipo: "array",
      descricao:
        "SMS recebidos, do mais antigo para o mais recente: `codigo` (código extraído), `texto`, `remetente`, `recebida_em`.",
    },
    { nome: "valor_centavos", tipo: "integer", descricao: "Quanto foi cobrado, em centavos." },
    { nome: "moeda", tipo: "string", descricao: "Sempre `BRL`." },
    { nome: "estornado", tipo: "boolean", descricao: "`true` se o valor foi devolvido ao saldo." },
    { nome: "estornado_em", tipo: "string | null", descricao: "Quando foi devolvido." },
    { nome: "motivo_estorno", tipo: "enum | null", descricao: "Por que foi devolvido (tabela no ciclo de vida)." },
    { nome: "origem", tipo: "string", descricao: "`api` ou `web` (comprado pelo painel)." },
    { nome: "criado_em", tipo: "string", descricao: "Data da compra." },
    { nome: "expira_em", tipo: "string | null", descricao: "Até quando o número recebe SMS." },
    {
      nome: "cancelavel_em",
      tipo: "string | null",
      descricao: "A partir de quando `cancel` (e `ban` sem SMS) é aceito. Igual a `criado_em` nas rotas de cancelamento imediato.",
    },
    {
      nome: "cancelamento_automatico_em",
      tipo: "string | null",
      descricao: "Quando o número será cancelado sozinho se nenhum SMS chegar (preferência da conta). `null` se desligado.",
    },
    { nome: "sms_recebido_em", tipo: "string | null", descricao: "Quando chegou o primeiro SMS." },
    {
      nome: "atualizado_em",
      tipo: "string",
      descricao: "Última atualização do registro. Em instabilidade da rede, a consulta devolve o último estado conhecido.",
    },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <IconesPainel />
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <NextLink href="/" className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- svg estático */}
            <img src="/logo-icone.svg" alt="" className="size-7 rounded-lg" />
            <span className="font-semibold truncate">{MARCA}</span>
            <span className="hidden sm:inline text-muted text-sm">· Documentação da API</span>
          </NextLink>
          <nav className="flex items-center gap-2" aria-label="Atalhos">
            <a
              href={`${base}/openapi.json`}
              className="hidden sm:inline-flex button button--ghost button--sm"
              target="_blank"
              rel="noreferrer"
            >
              OpenAPI
            </a>
            <NextLink href="/app/api" className="button button--primary button--sm">
              Minhas chaves
            </NextLink>
          </nav>
        </div>
      </header>

      <ProvedorLinguagem>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
          {/* Índice */}
          <aside className="mb-8 lg:mb-0">
            <details className="lg:hidden rounded-xl border border-border p-3">
              <summary className="cursor-pointer text-sm font-medium">Nesta página</summary>
              <Indice />
            </details>
            <div className="hidden lg:block sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto">
              <p className="text-xs uppercase tracking-wide text-muted font-medium mb-2">Nesta página</p>
              <Indice />
            </div>
          </aside>

          <main className="min-w-0 space-y-14">
            {/* Introdução */}
            <section id="introducao" className="scroll-mt-24 space-y-4">
              <Chip size="sm" variant="soft">
                API v1
              </Chip>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
                Documentação da API
              </h1>
              <p className="text-muted max-w-2xl">
                Compre números virtuais e receba os códigos de verificação direto no seu sistema. A API usa a mesma
                carteira do painel: o que você recarrega lá vale aqui, e todo número que não recebe SMS tem o valor
                devolvido automaticamente.
              </p>
              <div className="rounded-xl border border-border p-4 space-y-1">
                <p className="text-xs text-muted">URL base</p>
                <code className="mono text-sm break-all">{base}</code>
              </div>
              <p className="text-sm text-muted">
                Prefere importar no Postman, Insomnia ou gerar um cliente? Use a especificação{" "}
                <a className="underline" href={`${base}/openapi.json`} target="_blank" rel="noreferrer">
                  OpenAPI 3.1
                </a>
                .
              </p>
            </section>

            <Secao id="inicio-rapido" titulo="Início rápido">
              <ol className="list-decimal pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  Gere uma chave em{" "}
                  <NextLink href="/app/api" className="underline">
                    Minha API
                  </NextLink>{" "}
                  e guarde-a numa variável de ambiente (<Codigo>API_KEY</Codigo>).
                </li>
                <li>
                  Consulte o <a href="#get-catalogo" className="underline">catálogo</a> para ver serviços e preços.
                </li>
                <li>
                  <a href="#post-numeros" className="underline">Compre um número</a> com uma{" "}
                  <a href="#idempotencia" className="underline">Idempotency-Key</a>.
                </li>
                <li>
                  <a href="#get-numero" className="underline">Consulte o número</a> a cada 5 segundos até{" "}
                  <Codigo>recebeu_sms</Codigo> ser <Codigo>true</Codigo> (ou <Codigo>encerrado</Codigo>).
                </li>
                <li>
                  Use o código e <a href="#post-acoes" className="underline">conclua</a> o pedido.
                </li>
              </ol>
              <ExemploCodigo exemplos={exemplosFluxoCompleto(base)} />
            </Secao>

            <Secao id="autenticacao" titulo="Autenticação">
              <p className="text-sm text-muted">
                Envie sua chave no header <Codigo>X-Api-Key</Codigo> em todas as chamadas (também aceitamos{" "}
                <Codigo>Authorization: Bearer &lt;chave&gt;</Codigo>). As chaves começam com{" "}
                <Codigo>hyd_live_</Codigo> (produção) ou <Codigo>hyd_test_</Codigo> (
                <a href="#sandbox" className="underline">ambiente de testes</a>), aparecem uma única vez ao serem
                geradas e podem ser revogadas a qualquer momento. Cada conta pode ter até {MAX_CHAVES_ATIVAS} chaves ativas — use uma por sistema.
              </p>
              <ExemploCodigo exemplos={gerarExemplos({ base, metodo: "GET", caminho: "/saldo" })} />
              <div className="rounded-xl border border-warning/50 bg-warning/5 p-4 text-sm">
                <p className="font-medium">Mantenha a chave no servidor</p>
                <p className="text-muted">
                  Quem tem a chave gasta o seu saldo. Nunca a coloque em aplicativo, site ou repositório público. Se
                  vazar, revogue-a em Minha API e gere outra.
                </p>
              </div>
            </Secao>

            <Secao id="formato" titulo="Formato das respostas">
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  JSON com campos em <Codigo>snake_case</Codigo>. Sucesso:{" "}
                  <Codigo>{`{ "ok": true, "data": … }`}</Codigo>; listas trazem também{" "}
                  <Codigo>paginacao</Codigo>.
                </li>
                <li>
                  Valores sempre em <strong>centavos</strong> (inteiros) com <Codigo>moeda: &quot;BRL&quot;</Codigo>{" "}
                  — <Codigo>289</Codigo> é R$ 2,89.
                </li>
                <li>
                  Datas em ISO 8601, UTC (ex.: <Codigo>2026-12-23T14:30:00.000Z</Codigo>).
                </li>
                <li>
                  Toda resposta traz o header <Codigo>X-Request-Id</Codigo>. Informe-o ao suporte se precisar de ajuda
                  com uma chamada.
                </li>
                <li>Novos campos podem ser adicionados sem aviso; campos existentes não mudam de significado na v1.</li>
              </ul>
            </Secao>

            <Secao id="erros" titulo="Erros">
              <p className="text-sm text-muted">
                Erros usam o status HTTP adequado e sempre o mesmo envelope. Ramifique pelo <Codigo>codigo</Codigo>{" "}
                (estável); a <Codigo>mensagem</Codigo> é texto em português pronto para exibir e pode mudar. Quando o
                erro é de um parâmetro, <Codigo>campo</Codigo> diz qual.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <BlocoCodigo rotulo="402 Payment Required" codigo={exemploErro} />
                <BlocoCodigo rotulo="422 Unprocessable Content" codigo={exemploErroCampo} />
              </div>
              <Tabela
                cabecalho={["HTTP", "codigo", "Quando acontece"]}
                linhas={(Object.keys(ERROS_API) as CodigoErroApi[]).map((c) => [
                  <span key="s" className="mono">
                    {ERROS_API[c].status}
                  </span>,
                  <Codigo key="c">{c}</Codigo>,
                  <Rico key="d" texto={ERROS_API[c].descricao} />,
                ])}
              />
              <p className="text-sm text-muted">
                Em <Codigo>500</Codigo> e <Codigo>503</Codigo>, tente de novo com espera crescente (1 s, 2 s, 4 s…).
                Numa compra, repita com a <strong>mesma</strong> Idempotency-Key para nunca comprar duas vezes.
              </p>
            </Secao>

            <Secao id="limites" titulo="Limites">
              <p className="text-sm text-muted">
                Cada rota tem um limite por conta, numa janela fixa de 1 minuto. Toda resposta autenticada informa o
                consumo nos headers <Codigo>X-RateLimit-Limit</Codigo>, <Codigo>X-RateLimit-Remaining</Codigo> e{" "}
                <Codigo>X-RateLimit-Reset</Codigo> (epoch, em segundos). Ao exceder, você recebe{" "}
                <Codigo>429 limite_requisicoes</Codigo> com <Codigo>Retry-After</Codigo> em segundos.
              </p>
              <Tabela
                cabecalho={["Rota", "Limite"]}
                linhas={Object.values(LIMITES_API).map((l) => [
                  <Codigo key="r">{l.rota}</Codigo>,
                  `${l.max} requisições / ${Math.round(l.janelaMs / 1000)} s`,
                ])}
              />
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  Por endereço IP, somando todas as rotas: {LIMITE_POR_IP.max} requisições /{" "}
                  {Math.round(LIMITE_POR_IP.janelaMs / 1000)} s.
                </li>
                <li>
                  Após {LIMITE_FALHAS_AUTH.max} tentativas com chave inválida em{" "}
                  {Math.round(LIMITE_FALHAS_AUTH.janelaMs / 60_000)} minutos, o IP é bloqueado temporariamente.
                </li>
                <li>
                  Além dos limites de requisição, a conta tem limites antifraude (números ativos ao mesmo tempo e
                  compras por dia) — ao atingir, a compra responde <Codigo>429 limite_conta</Codigo>.
                </li>
              </ul>
            </Secao>

            <Secao id="idempotencia" titulo="Idempotência">
              <p className="text-sm text-muted">
                Rede cai, timeout acontece. Para repetir uma compra sem risco de pagar duas vezes, envie o header{" "}
                <Codigo>Idempotency-Key</Codigo> com um valor único por compra (um UUID, por exemplo; até 255
                caracteres visíveis) em <Codigo>POST /numeros</Codigo>.
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  Repetir com a mesma chave e o mesmo corpo devolve a resposta original (mesmo status e corpo), com o
                  header <Codigo>Idempotent-Replayed: true</Codigo>. Nenhuma compra nova é feita.
                </li>
                <li>
                  A resposta fica guardada por {VALIDADE_IDEMPOTENCIA_MS / 3_600_000} horas quando a compra foi feita
                  (<Codigo>201</Codigo>) ou quando o resultado é incerto (<Codigo>500</Codigo> — confira em{" "}
                  <Codigo>GET /numeros</Codigo> antes de tentar com outra chave).
                </li>
                <li>
                  Erros em que nada foi cobrado (saldo, estoque, preço, limite, instabilidade) liberam a chave: você
                  pode repetir a mesma tentativa depois.
                </li>
                <li>
                  Mesma chave com corpo diferente → <Codigo>422 idempotencia_conflito</Codigo>. Repetição enquanto a
                  primeira ainda processa → <Codigo>409 requisicao_em_andamento</Codigo> (aguarde e repita).
                </li>
              </ul>
            </Secao>

            <Secao id="paginacao" titulo="Paginação">
              <p className="text-sm text-muted">
                Listas são ordenadas do mais recente para o mais antigo e paginadas por cursor. Use{" "}
                <Codigo>limite</Codigo> (1–{LIMITE_PAGINA_MAX}, padrão {LIMITE_PAGINA_PADRAO}) e, para a próxima
                página, passe <Codigo>cursor</Codigo> com o valor de <Codigo>paginacao.proximo_cursor</Codigo>. Quando{" "}
                <Codigo>tem_mais</Codigo> for <Codigo>false</Codigo>, acabou.
              </p>
              <BlocoCodigo
                codigo={json({ paginacao: { limite: 20, tem_mais: true, proximo_cursor: "eyJ0IjoiMjAyNi0xMi0yM1Q…" } })}
              />
              <p className="text-sm text-muted">
                Filtros de data (<Codigo>desde</Codigo>, <Codigo>ate</Codigo>) aceitam{" "}
                <Codigo>2026-12-01</Codigo> (dia no horário de Brasília) ou data e hora com fuso, como{" "}
                <Codigo>2026-12-01T10:00:00-03:00</Codigo>. <Codigo>desde</Codigo> é inclusivo;{" "}
                <Codigo>ate</Codigo> é exclusivo, e uma data sem hora inclui o dia inteiro.
              </p>
            </Secao>

            <Secao id="ciclo-de-vida" titulo="Ciclo de vida do número">
              <div className="rounded-xl border border-border p-4 text-sm overflow-x-auto">
                <p className="mono whitespace-nowrap">
                  CRIANDO → AGUARDANDO → CONCLUIDO (código recebido)
                </p>
                <p className="mono whitespace-nowrap text-muted mt-1">
                  {"           ↘ CANCELADO · EXPIRADO · REPORTADO · FALHOU"}
                </p>
              </div>
              <Tabela
                cabecalho={["status", "Significado"]}
                linhas={STATUS_NUMERO.map((s) => [<Codigo key="s">{s}</Codigo>, <Rico key="d" texto={DESCRICAO_STATUS[s]} />])}
              />
              <h3 className="text-base font-semibold pt-2">Devolução automática</h3>
              <p className="text-sm text-muted">
                Se o pedido termina sem nenhum SMS — cancelado, expirado, reportado ou com falha na reserva — o valor
                volta para o saldo automaticamente, sem você fazer nada. O <Codigo>status</Codigo> continua mostrando
                como o pedido terminou; a devolução aparece em <Codigo>estornado: true</Codigo>,{" "}
                <Codigo>estornado_em</Codigo> e <Codigo>motivo_estorno</Codigo>, e no{" "}
                <a href="#get-extrato" className="underline">extrato</a> como lançamento <Codigo>estorno</Codigo>.
                Pedido que recebeu SMS não é devolvido.
              </p>
              <Tabela
                cabecalho={["motivo_estorno", "Significado"]}
                linhas={MOTIVOS_ESTORNO.map((m) => [<Codigo key="m">{m}</Codigo>, <Rico key="d" texto={DESCRICAO_MOTIVO[m]} />])}
              />
              <h3 className="text-base font-semibold pt-2">Como acompanhar</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  Consulte <Codigo>GET /numeros/:id</Codigo> a cada <strong>5 segundos</strong>. Intervalos menores não
                  trazem o código mais rápido e consomem seu limite.
                </li>
                <li>
                  Pare quando <Codigo>recebeu_sms</Codigo> for <Codigo>true</Codigo> (o código está em{" "}
                  <Codigo>mensagens[].codigo</Codigo>) ou quando <Codigo>encerrado</Codigo> for <Codigo>true</Codigo>.
                </li>
                <li>
                  Se a compra voltar com <Codigo>status: &quot;CRIANDO&quot;</Codigo> e <Codigo>telefone: null</Codigo>,
                  continue consultando: em até 5 minutos o número é entregue ou o valor é devolvido.
                </li>
                <li>O número costuma valer cerca de 20 minutos (veja <Codigo>expira_em</Codigo>).</li>
              </ul>
            </Secao>

            <Secao id="cancelamento" titulo="Cancelamento">
              <p className="text-sm text-muted">
                Cancelar (<Codigo>cancel</Codigo>) só vale enquanto nenhum SMS chegou e devolve o valor na hora. Depois
                do código, use <Codigo>finish</Codigo>. Cada servidor tem sua regra de quando o cancelamento é liberado:
              </p>
              <Tabela
                cabecalho={["servidor", "Nome", "Cancelar sem SMS", "Recusar (ban) sem SMS"]}
                linhas={SERVIDORES.map((s) => {
                  const espera = INFO_SERVIDOR[s].esperaCancelamentoMs;
                  const regra = espera === 0 ? "Imediato" : `${Math.round(espera / 60_000)} min após a compra`;
                  return [
                    <span key="s" className="mono">
                      {s}
                    </span>,
                    INFO_SERVIDOR[s].rotulo,
                    regra,
                    regra,
                  ];
                })}
              />
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  O campo <Codigo>cancelavel_em</Codigo> do número diz exatamente a partir de quando dá para cancelar.
                  Antes disso, a resposta é <Codigo>409 acao_nao_permitida</Codigo> com os segundos que faltam em{" "}
                  <Codigo>mensagem</Codigo>.
                </li>
                <li>
                  Quando o código chega, o número é <strong>concluído automaticamente</strong> (status{" "}
                  <Codigo>CONCLUIDO</Codigo>). A partir daí não dá para cancelar nem recusar, e não há estorno.
                </li>
                <li>
                  Se você não cancelar, o número expira sozinho em <Codigo>expira_em</Codigo> e, sem SMS, o valor também
                  volta.
                </li>
              </ul>
              <h3 className="text-base font-semibold pt-2">Cancelamento automático</h3>
              <p className="text-sm text-muted">
                Em <strong>Minha conta → Cancelamento automático</strong>, escolha depois de quantos minutos ({CANCELAR_AUTO_MIN} a{" "}
                {CANCELAR_AUTO_MAX}) um número sem SMS deve ser cancelado sozinho. A preferência vale para compras pelo painel e
                pela API, sem nenhum parâmetro extra.
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  O horário fica gravado no número na hora da compra, em <Codigo>cancelamento_automatico_em</Codigo>. Mudar a
                  preferência depois só afeta as próximas compras.
                </li>
                <li>
                  Nunca acontece antes de a rota liberar o cancelamento: com 2 min na {INFO_SERVIDOR[1].rotulo}, por exemplo,
                  vale o maior dos dois tempos.
                </li>
                <li>
                  É executado em até 1 minuto após o horário. Se o SMS chegar antes, nada é cancelado. Quando cancela, o
                  valor volta, o status vira <Codigo>CANCELADO</Codigo> com <Codigo>motivo_estorno: &quot;cancelado&quot;</Codigo>{" "}
                  e os webhooks <Codigo>numero.estornado</Codigo> e <Codigo>numero.encerrado</Codigo> disparam.
                </li>
                <li>Você continua podendo cancelar manualmente antes do horário.</li>
              </ul>
            </Secao>

            <Secao id="sandbox" titulo="Ambiente de testes (sandbox)">
              <p className="text-sm text-muted">
                Gere uma chave do tipo <strong>Teste</strong> em Minha API (ela começa com <Codigo>hyd_test_</Codigo>) e
                use exatamente os mesmos endpoints. Nada é cobrado, nenhum número real é reservado e os pedidos de teste
                não aparecem nos números de produção. As respostas trazem o header <Codigo>Hydra-Mode: teste</Codigo>.
              </p>
              <Tabela
                cabecalho={["Situação", "Como provocar", "O que acontece"]}
                linhas={[
                  ["SMS chega", <span key="a">qualquer produto do catálogo</span>, "O código 123456 chega cerca de 10 s após a compra e o número é concluído na hora."],
                  ["SMS não chega", <Codigo key="b">produto: &quot;teste_sem_sms&quot;</Codigo>, "Nenhum SMS. Em 2 min expira, estornado = true, e os webhooks numero.estornado e numero.encerrado disparam."],
                  ["Sem estoque", <Codigo key="c">produto: &quot;teste_sem_estoque&quot;</Codigo>, "A compra responde 409 sem_estoque."],
                  ["Sem saldo", <Codigo key="d">produto: &quot;teste_saldo_insuficiente&quot;</Codigo>, "A compra responde 402 saldo_insuficiente."],
                ]}
              />
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>
                  <Codigo>GET /saldo</Codigo> devolve sempre R$ 1.000,00 e <Codigo>GET /extrato</Codigo> vem vazio.
                </li>
                <li>Os preços seguem o catálogo real, para você validar a lógica de preço máximo.</li>
                <li>
                  As ações (<Codigo>finish</Codigo>, <Codigo>cancel</Codigo>, <Codigo>ban</Codigo>,{" "}
                  <Codigo>resend</Codigo>) seguem as mesmas regras de estado da produção.
                </li>
                <li>
                  A espera de cancelamento de cada servidor e o cancelamento automático da conta também valem no sandbox.
                  Com o cancelamento automático ligado, <Codigo>teste_sem_sms</Codigo> passa a valer 20 min, para você ver
                  o cancelamento acontecer no tempo escolhido.
                </li>
                <li>
                  Webhooks de teste vão só para endpoints cadastrados como <strong>Teste</strong>. Sem nenhuma consulta, o
                  estado avança em até 1 minuto.
                </li>
              </ul>
            </Secao>

            <Secao id="permissoes" titulo="Permissões e segurança das chaves">
              <p className="text-sm text-muted">
                Ao gerar a chave, em “Permissões e restrições”, você pode limitar o que ela faz. Assim, uma chave vazada
                causa o menor estrago possível.
              </p>
              <Tabela
                cabecalho={["Restrição", "Efeito", "Erro quando barra"]}
                linhas={[
                  ["Só leitura", "Saldo, catálogo, extrato e consultas. Compras e ações são recusadas.", <Codigo key="a">403 permissao_negada</Codigo>],
                  ["Limite de gasto por dia", "Soma das compras de hoje (horário de Brasília) feitas com a chave, sem contar estornos. Renova à meia-noite.", <Codigo key="b">429 limite_diario_atingido</Codigo>],
                  ["IPs permitidos", "A chave só funciona a partir dos IPs/faixas informados (IPv4, CIDR ou IPv6).", <Codigo key="c">403 ip_nao_permitido</Codigo>],
                ]}
              />
            </Secao>

            <Secao id="webhooks" titulo="Webhooks">
              <p className="text-sm text-muted">
                Cadastre a URL do seu servidor em Minha API e receba um <Codigo>POST</Codigo> no momento em que algo
                acontece, sem precisar consultar o pedido de tempos em tempos.
              </p>
              <Tabela
                cabecalho={["Evento", "Quando", "data"]}
                linhas={[
                  [<Codigo key="a">numero.sms_recebido</Codigo>, "O primeiro SMS chegou.", <span key="a2">{"{ numero }"} (o mesmo objeto de GET /numeros/:id)</span>],
                  [<Codigo key="b">numero.estornado</Codigo>, "O valor voltou para o saldo (sem SMS, cancelado, falha).", <span key="b2">{"{ numero }"}</span>],
                  [<Codigo key="c">numero.encerrado</Codigo>, "O número chegou a um estado final.", <span key="c2">{"{ numero }"}</span>],
                  [<Codigo key="d">carteira.recarga_confirmada</Codigo>, "Uma recarga foi paga.", <span key="d2">{"{ valor_centavos, saldo_centavos, moeda }"}</span>],
                  [<Codigo key="e">webhook.teste</Codigo>, "Botão “Testar” em Minha API.", <span key="e2">{"{ mensagem }"}</span>],
                ]}
              />
              <h3 className="text-base font-semibold pt-2">Formato da chamada</h3>
              <pre className="mono text-xs bg-surface-secondary rounded-xl p-3 overflow-x-auto">{`POST https://seu-sistema.com/webhooks/hydra
Content-Type: application/json
Hydra-Event: numero.sms_recebido
Hydra-Delivery: <id da entrega>
Hydra-Signature: t=1766500000,v1=5f2b…

{
  "id": "evt_8sK2…",
  "tipo": "numero.sms_recebido",
  "criado_em": "2026-12-23T14:30:10.000Z",
  "modo": "live",
  "data": { "numero": { "id": "…", "status": "CONCLUIDO", "mensagens": [{ "codigo": "482913", … }], … } }
}`}</pre>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>Responda com qualquer status 2xx em até 10 segundos. Processe o evento em segundo plano.</li>
                <li>
                  Sem 2xx, reenviamos com intervalos crescentes (1 min, 5 min, 30 min, 2 h, 6 h e 12 h). Depois de 50
                  falhas seguidas, o webhook é pausado; reative em Minha API.
                </li>
                <li>
                  A entrega é “pelo menos uma vez”: o mesmo evento pode chegar mais de uma vez. Use o <Codigo>id</Codigo>{" "}
                  do evento para ignorar repetidos.
                </li>
                <li>Só aceitamos URLs https públicas.</li>
              </ul>
              <h3 className="text-base font-semibold pt-2">Conferindo a assinatura</h3>
              <p className="text-sm text-muted">
                Calcule o HMAC-SHA256 de <Codigo>{"<t>.<corpo bruto>"}</Codigo> com o segredo do webhook (
                <Codigo>whsec_…</Codigo>) e compare com <Codigo>v1</Codigo> em tempo constante. Recuse se{" "}
                <Codigo>t</Codigo> tiver mais de 5 minutos, para evitar reenvio malicioso.
              </p>
              <ExemploCodigo exemplos={exemplosWebhook()} />
            </Secao>

            <Secao id="sdks" titulo="SDKs">
              <p className="text-sm text-muted">
                Bibliotecas oficiais, sem dependências, com tipos, novas tentativas automáticas,{" "}
                <Codigo>Idempotency-Key</Codigo> gerada sozinha, espera pelo SMS e conferência de assinatura de webhook.
                O código fica na pasta <Codigo>sdks/</Codigo> do repositório; a publicação no npm e no PyPI vem em breve.
              </p>
              <pre className="mono text-xs bg-surface-secondary rounded-xl p-3 overflow-x-auto">{`// JavaScript / TypeScript
import { Hydra } from "@hydra/sms";
const hydra = new Hydra({ apiKey: process.env.HYDRA_API_KEY });
const numero = await hydra.numeros.comprar({ produto: "whatsapp", servidor: 1 });
const comSms = await hydra.numeros.aguardarSms(numero.id);

# Python
from hydra_sms import Hydra
hydra = Hydra(api_key=os.environ["HYDRA_API_KEY"])
numero = hydra.numeros.comprar(produto="whatsapp", servidor=1)
com_sms = hydra.numeros.aguardar_sms(numero["id"])`}</pre>
              <p className="text-sm text-muted">
                Disponibilidade da API e incidentes em tempo real:{" "}
                <NextLink href="/status" className="underline">
                  página de status
                </NextLink>
                .
              </p>
            </Secao>

            <Secao id="endpoints" titulo="Endpoints">
              <div className="space-y-6">
                <Endpoint id="get-saldo" metodo="GET" caminho="/saldo" titulo="Consultar saldo" limite={LIMITES_API.saldo}>
                  <p className="text-sm text-muted">Saldo atual da carteira.</p>
                  <ExemploCodigo exemplos={gerarExemplos({ base, metodo: "GET", caminho: "/saldo" })} />
                  <BlocoCodigo rotulo="Resposta 200" codigo={ok({ saldo_centavos: 4711, moeda: "BRL" })} />
                </Endpoint>

                <Endpoint
                  id="get-extrato"
                  metodo="GET"
                  caminho="/extrato"
                  titulo="Extrato da carteira"
                  limite={LIMITES_API.extrato}
                >
                  <p className="text-sm text-muted">
                    Lançamentos da carteira: recargas, compras (valor negativo), estornos e ajustes.
                  </p>
                  <Parametros
                    titulo="Query"
                    itens={[
                      { nome: "limite", tipo: "integer", descricao: `1–${LIMITE_PAGINA_MAX}, padrão ${LIMITE_PAGINA_PADRAO}.` },
                      { nome: "cursor", tipo: "string", descricao: "Próxima página." },
                      {
                        nome: "tipo",
                        tipo: "string",
                        descricao: `Um ou mais, separados por vírgula: ${TIPOS_LANCAMENTO.map((t) => `\`${t}\``).join(", ")}.`,
                      },
                      { nome: "desde", tipo: "data", descricao: "Início (inclusivo)." },
                      { nome: "ate", tipo: "data", descricao: "Fim (exclusivo)." },
                    ]}
                  />
                  <ExemploCodigo
                    exemplos={gerarExemplos({ base, metodo: "GET", caminho: "/extrato", query: { tipo: "compra,estorno", limite: "50" } })}
                  />
                  <BlocoCodigo
                    rotulo="Resposta 200"
                    codigo={ok(LANCAMENTOS_EXEMPLO.map(serializarLancamento), {
                      paginacao: { limite: 50, tem_mais: false, proximo_cursor: null },
                    })}
                  />
                </Endpoint>

                <Endpoint
                  id="get-catalogo"
                  metodo="GET"
                  caminho="/catalogo"
                  titulo="Catálogo: serviços, preços e estoque"
                  limite={LIMITES_API.catalogo}
                >
                  <p className="text-sm text-muted">
                    Sem <Codigo>produto</Codigo>, lista tudo que está à venda no servidor, com preço para números do
                    Brasil. Com <Codigo>produto</Codigo>, devolve a cotação exata usada na compra — inclusive para
                    outro país. Os preços acompanham o mercado e podem variar ao longo do dia; use{" "}
                    <Codigo>preco_maximo_centavos</Codigo> na compra para se proteger.
                  </p>
                  <Parametros
                    titulo="Query"
                    itens={[
                      { nome: "servidor", tipo: "integer", descricao: "`1`, `2` ou `3` (padrão `1`). Veja Servidores e países." },
                      { nome: "produto", tipo: "string", descricao: "Código do serviço. Obrigatório quando `pais` não é `brazil`." },
                      { nome: "pais", tipo: "string", descricao: "Código do país (padrão `brazil`)." },
                    ]}
                  />
                  <ExemploCodigo exemplos={gerarExemplos({ base, metodo: "GET", caminho: "/catalogo", query: { servidor: "1" } })} />
                  <BlocoCodigo rotulo="Resposta 200" codigo={exemploCatalogo} />
                  <p className="text-sm text-muted">
                    <Codigo>paises</Codigo> lista onde o serviço também está disponível nesse servidor.{" "}
                    <Codigo>aceita_operadora</Codigo> indica se dá para escolher <Codigo>operadora</Codigo> (valores em{" "}
                    <Codigo>opcoes.operadoras</Codigo>). Com <Codigo>opcoes.aceita_ddd</Codigo>, escolher DDD acrescenta{" "}
                    {Math.round(ACRESCIMO_DDD * 100)}% ao preço.
                  </p>
                </Endpoint>

                <Endpoint id="post-numeros" metodo="POST" caminho="/numeros" titulo="Comprar número" limite={LIMITES_API.comprarNumero}>
                  <p className="text-sm text-muted">
                    Debita o valor da carteira e reserva um número. Responde <Codigo>201</Codigo> com o{" "}
                    <a href="#objeto-numero" className="underline">objeto Número</a> e o header{" "}
                    <Codigo>Location</Codigo>. Envie sempre uma <a href="#idempotencia" className="underline">Idempotency-Key</a>.
                  </p>
                  <Parametros
                    titulo="Corpo (JSON)"
                    itens={[
                      { nome: "produto", tipo: "string", obrigatorio: true, descricao: "Código do serviço, como no catálogo (ex.: `whatsapp`)." },
                      { nome: "servidor", tipo: "integer", obrigatorio: true, descricao: "`1`, `2` ou `3`." },
                      { nome: "pais", tipo: "string", descricao: "Código do país (padrão `brazil`)." },
                      { nome: "operadora", tipo: "string", descricao: "Só quando `aceita_operadora` é `true` no catálogo." },
                      { nome: "ddd", tipo: "integer", descricao: "11–99. Só nos servidores com `aceita_ddd`." },
                      {
                        nome: "preco_maximo_centavos",
                        tipo: "integer",
                        descricao: "Teto de preço. Se o preço atual for maior, a compra é recusada com `preco_alterado` e nada é cobrado.",
                      },
                    ]}
                  />
                  <ExemploCodigo
                    exemplos={gerarExemplos({
                      base,
                      metodo: "POST",
                      caminho: "/numeros",
                      corpo: { produto: "whatsapp", servidor: 1, preco_maximo_centavos: 500 },
                      idempotencia: true,
                    })}
                  />
                  <BlocoCodigo rotulo="Resposta 201" codigo={ok(serializarNumero(PEDIDO_EXEMPLO))} />
                  <p className="text-sm text-muted">
                    Campos desconhecidos no corpo são recusados (<Codigo>422</Codigo>) para pegar erros de digitação.
                    Erros específicos desta rota:{" "}
                    {ERROS_POR_ENDPOINT.comprar.map((c, i) => (
                      <span key={c}>
                        {i > 0 && ", "}
                        <Codigo>{c}</Codigo>
                      </span>
                    ))}
                    . Com a conta suspensa, só compras são bloqueadas — consultas e ações continuam funcionando.
                  </p>
                </Endpoint>

                <Endpoint
                  id="get-numero"
                  metodo="GET"
                  caminho="/numeros/:id"
                  titulo="Consultar número e SMS"
                  limite={LIMITES_API.consultarNumero}
                >
                  <p className="text-sm text-muted">
                    Estado atual do número, com os SMS recebidos. Pedidos em andamento são atualizados em tempo real; se
                    a rede estiver instável, você recebe o último estado conhecido (nunca um erro por isso). Número de
                    outra conta responde <Codigo>404</Codigo>.
                  </p>
                  <ExemploCodigo exemplos={gerarExemplos({ base, metodo: "GET", caminho: `/numeros/${PEDIDO_EXEMPLO.id}` })} />
                  <BlocoCodigo rotulo="Resposta 200" codigo={ok(serializarNumero(PEDIDO_RECEBIDO))} />
                </Endpoint>

                <Endpoint
                  id="post-acoes"
                  metodo="POST"
                  caminho="/numeros/:id/acoes"
                  titulo="Cancelar ou reportar um número"
                  limite={LIMITES_API.acaoNumero}
                >
                  <Tabela
                    cabecalho={["acao", "O que faz e quando"]}
                    linhas={ACOES_NUMERO.map((a) => [
                      <span key="a" className="space-x-2">
                        <Codigo>{a}</Codigo>
                        <span className="text-xs text-muted">{DESCRICAO_ACAO[a].titulo}</span>
                      </span>,
                      <Rico key="r" texto={DESCRICAO_ACAO[a].regra} />,
                    ])}
                  />
                  <p className="text-sm text-muted">
                    Fora dessas condições, a resposta é <Codigo>409 acao_nao_permitida</Codigo> com o motivo em{" "}
                    <Codigo>mensagem</Codigo>. As regras de espera por servidor estão em{" "}
                    <a href="#cancelamento" className="underline">Cancelamento</a>. Responde com o objeto Número
                    atualizado.
                  </p>
                  <ExemploCodigo
                    exemplos={gerarExemplos({
                      base,
                      metodo: "POST",
                      caminho: `/numeros/${PEDIDO_EXEMPLO.id}/acoes`,
                      corpo: { acao: "finish" },
                    })}
                  />
                  <BlocoCodigo rotulo="Resposta 200" codigo={ok(serializarNumero(PEDIDO_CONCLUIDO))} />
                </Endpoint>

                <Endpoint id="get-numeros" metodo="GET" caminho="/numeros" titulo="Listar números" limite={LIMITES_API.listarNumeros}>
                  <p className="text-sm text-muted">
                    Seus números, do mais recente para o mais antigo (inclui os comprados pelo painel). Mostra o último
                    estado registrado; para o estado em tempo real de um número, use <Codigo>GET /numeros/:id</Codigo>.
                  </p>
                  <Parametros
                    titulo="Query"
                    itens={[
                      { nome: "limite", tipo: "integer", descricao: `1–${LIMITE_PAGINA_MAX}, padrão ${LIMITE_PAGINA_PADRAO}.` },
                      { nome: "cursor", tipo: "string", descricao: "Próxima página." },
                      { nome: "status", tipo: "string", descricao: "Um ou mais status separados por vírgula (ex.: `AGUARDANDO,RECEBIDO`)." },
                      { nome: "produto", tipo: "string", descricao: "Filtra por serviço." },
                      { nome: "desde", tipo: "data", descricao: "Início (inclusivo)." },
                      { nome: "ate", tipo: "data", descricao: "Fim (exclusivo)." },
                    ]}
                  />
                  <ExemploCodigo
                    exemplos={gerarExemplos({ base, metodo: "GET", caminho: "/numeros", query: { status: "AGUARDANDO,RECEBIDO" } })}
                  />
                  <BlocoCodigo
                    rotulo="Resposta 200"
                    codigo={ok([serializarNumero(PEDIDO_EXEMPLO)], {
                      paginacao: { limite: 20, tem_mais: false, proximo_cursor: null },
                    })}
                  />
                </Endpoint>
              </div>
            </Secao>

            <Secao id="objeto-numero" titulo="Objeto Número">
              <Tabela
                cabecalho={["Campo", "Tipo", "Descrição"]}
                linhas={camposNumero.map((c) => [
                  <Codigo key="n">{c.nome}</Codigo>,
                  <span key="t" className="mono text-xs whitespace-nowrap">
                    {c.tipo}
                  </span>,
                  <Rico key="d" texto={c.descricao} />,
                ])}
              />
            </Secao>

            <Secao id="rotas-e-paises" titulo="Servidores e países">
              <p className="text-sm text-muted">
                O parâmetro <Codigo>servidor</Codigo> escolhe a rota de números. Preço, estoque e opções variam entre
                elas — consulte o catálogo de cada uma.
              </p>
              <Tabela
                cabecalho={["servidor", "Nome", "Características", "Operadoras", "DDD"]}
                linhas={SERVIDORES.map((s) => {
                  const i = INFO_SERVIDOR[s];
                  return [
                    <span key="s" className="mono">
                      {s}
                    </span>,
                    i.rotulo,
                    i.resumo,
                    <span key="o" className="mono text-xs">
                      {i.operadoras.join(", ")}
                    </span>,
                    i.permiteDdd ? "Sim" : "Não",
                  ];
                })}
              />
              <h3 className="text-base font-semibold pt-2">Códigos de país</h3>
              <div className="flex flex-wrap gap-2">
                {PAISES.map((p) => (
                  <span key={p.codigo} className="rounded-lg border border-border px-2 py-1 text-xs">
                    <span className="mono">{p.codigo}</span> <span className="text-muted">· {p.nome}</span>
                  </span>
                ))}
              </div>
              <p className="text-sm text-muted">
                Nem todo serviço está disponível em todos os países: confira <Codigo>paises</Codigo> no catálogo.
              </p>
            </Secao>

            <footer className="border-t border-border pt-6 text-sm text-muted flex flex-wrap gap-x-4 gap-y-2">
              <span>
                {MARCA} · API v1
              </span>
              <NextLink href="/app/api" className="underline">
                Minhas chaves
              </NextLink>
              <NextLink href="/app/suporte" className="underline">
                Suporte
              </NextLink>
            </footer>
          </main>
        </div>
      </ProvedorLinguagem>
    </div>
  );
}

function Indice() {
  return (
    <nav aria-label="Índice da documentação">
      <ul className="mt-2 space-y-1 text-sm">
        {INDICE.map((item) => (
          <li key={item.id} className={item.nivel === 2 ? "pl-3" : ""}>
            <a
              href={`#${item.id}`}
              className={`block rounded-md px-2 py-1 hover:bg-surface-secondary ${
                item.nivel === 2 ? "mono text-xs text-muted" : ""
              }`}
            >
              {item.titulo}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
