import "server-only";
import { ERROS_API, type CodigoErroApi } from "@/lib/erros-api";
import {
  ACOES_NUMERO,
  LIMITES_API,
  LIMITE_PAGINA_MAX,
  LIMITE_PAGINA_PADRAO,
  MOTIVOS_ESTORNO,
  STATUS_NUMERO,
  TIPOS_LANCAMENTO,
} from "@/lib/api-publica";
import { PAISES } from "@/lib/dominio";
import { VALIDADE_IDEMPOTENCIA_MS } from "@/lib/idempotencia";

/**
 * Especificação OpenAPI 3.1 da API v1. Escrita à mão, mas lendo enums,
 * limites e catálogo de erros dos mesmos módulos que as rotas usam — o que
 * muda no código muda aqui.
 */

type Limite = { rota: string; max: number; janelaMs: number };

function textoLimite(l: Limite) {
  return `Limite: ${l.max} requisições por ${Math.round(l.janelaMs / 1000)} s por conta.`;
}

const ref = (nome: string) => ({ $ref: `#/components/schemas/${nome}` });

function respostaErro(codigos: CodigoErroApi[]) {
  return {
    description: codigos.map((c) => `\`${c}\` — ${ERROS_API[c].descricao}`).join("\n\n"),
    headers: { "X-Request-Id": { $ref: "#/components/headers/XRequestId" } },
    content: { "application/json": { schema: ref("Erro") } },
  };
}

/** Agrupa os códigos de erro por status HTTP para montar `responses`. */
function respostasDeErro(codigos: CodigoErroApi[]) {
  const porStatus = new Map<number, CodigoErroApi[]>();
  for (const c of codigos) {
    const s = ERROS_API[c].status;
    porStatus.set(s, [...(porStatus.get(s) ?? []), c]);
  }
  return Object.fromEntries([...porStatus].map(([s, cs]) => [String(s), respostaErro(cs)]));
}

const ERROS_COMUNS: CodigoErroApi[] = [
  "nao_autenticado",
  "permissao_negada",
  "ip_nao_permitido",
  "limite_requisicoes",
  "erro_interno",
];

const cabecalhosSucesso = {
  "X-Request-Id": { $ref: "#/components/headers/XRequestId" },
  "X-RateLimit-Limit": { $ref: "#/components/headers/XRateLimitLimit" },
  "X-RateLimit-Remaining": { $ref: "#/components/headers/XRateLimitRemaining" },
  "X-RateLimit-Reset": { $ref: "#/components/headers/XRateLimitReset" },
};

function sucesso(descricao: string, schemaData: object, comPaginacao = false) {
  return {
    description: descricao,
    headers: cabecalhosSucesso,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: comPaginacao ? ["ok", "data", "paginacao"] : ["ok", "data"],
          properties: {
            ok: { const: true },
            data: schemaData,
            ...(comPaginacao ? { paginacao: ref("Paginacao") } : {}),
          },
        },
      },
    },
  };
}

const paramLimite = {
  name: "limite",
  in: "query",
  description: `Itens por página (1–${LIMITE_PAGINA_MAX}).`,
  schema: { type: "integer", minimum: 1, maximum: LIMITE_PAGINA_MAX, default: LIMITE_PAGINA_PADRAO },
};
const paramCursor = {
  name: "cursor",
  in: "query",
  description: "Valor de `paginacao.proximo_cursor` da página anterior.",
  schema: { type: "string" },
};
const paramDesde = {
  name: "desde",
  in: "query",
  description:
    "Início (inclusivo). ISO 8601: `2026-12-01` (meia-noite de Brasília) ou `2026-12-01T10:00:00-03:00`.",
  schema: { type: "string" },
};
const paramAte = {
  name: "ate",
  in: "query",
  description: "Fim (exclusivo). Data sem hora inclui o dia inteiro.",
  schema: { type: "string" },
};
const paramId = {
  name: "id",
  in: "path",
  required: true,
  description: "Id do número (campo `id` devolvido na compra).",
  schema: { type: "string" },
};

export function gerarOpenApi(baseUrl: string, apiUrl: string) {
  const codigosPais = PAISES.map((p) => p.codigo);

  return {
    openapi: "3.1.0",
    info: {
      title: "API de números virtuais",
      version: "1.0.0",
      description:
        "Compre números virtuais para receber SMS de verificação e acompanhe o código pela API. " +
        "Valores sempre em centavos de real (`moeda: \"BRL\"`), datas em ISO 8601 (UTC). " +
        "Chaves `hyd_test_` usam o ambiente de testes (sandbox): mesmos endpoints, sem cobrança. " +
        "Eventos em tempo real por webhooks assinados (seção `webhooks`). " +
        `Documentação completa: ${baseUrl}/docs`,
    },
    servers: [{ url: apiUrl }],
    security: [{ ApiKey: [] }],
    tags: [
      { name: "Carteira" },
      { name: "Catálogo" },
      { name: "Números" },
    ],
    paths: {
      "/saldo": {
        get: {
          tags: ["Carteira"],
          operationId: "consultarSaldo",
          summary: "Saldo da carteira",
          description: textoLimite(LIMITES_API.saldo),
          responses: {
            "200": sucesso("Saldo atual.", ref("Saldo")),
            ...respostasDeErro(ERROS_COMUNS),
          },
        },
      },
      "/extrato": {
        get: {
          tags: ["Carteira"],
          operationId: "listarExtrato",
          summary: "Extrato da carteira",
          description: `Lançamentos do mais recente para o mais antigo. ${textoLimite(LIMITES_API.extrato)}`,
          parameters: [
            paramLimite,
            paramCursor,
            {
              name: "tipo",
              in: "query",
              description: "Um ou mais tipos separados por vírgula.",
              schema: { type: "string", examples: ["compra,estorno"] },
            },
            paramDesde,
            paramAte,
          ],
          responses: {
            "200": sucesso("Página de lançamentos.", { type: "array", items: ref("Lancamento") }, true),
            ...respostasDeErro([...ERROS_COMUNS, "parametro_invalido"]),
          },
        },
      },
      "/catalogo": {
        get: {
          tags: ["Catálogo"],
          operationId: "consultarCatalogo",
          summary: "Serviços, preços e estoque",
          description:
            "Sem `produto`, lista tudo que está à venda no servidor com preço do Brasil. Com `produto`, devolve a cotação " +
            "exata usada na compra (inclusive para outro `pais`). " +
            textoLimite(LIMITES_API.catalogo),
          parameters: [
            {
              name: "servidor",
              in: "query",
              schema: { type: "integer", enum: [1, 2, 3], default: 1 },
            },
            {
              name: "produto",
              in: "query",
              description: "Código do serviço (ex.: `whatsapp`). Obrigatório quando `pais` ≠ `brazil`.",
              schema: { type: "string" },
            },
            { name: "pais", in: "query", schema: { type: "string", enum: codigosPais } },
          ],
          responses: {
            "200": sucesso("Catálogo.", ref("Catalogo")),
            ...respostasDeErro([...ERROS_COMUNS, "parametro_invalido", "indisponivel_temporariamente"]),
          },
        },
      },
      "/numeros": {
        get: {
          tags: ["Números"],
          operationId: "listarNumeros",
          summary: "Listar números",
          description:
            "Do mais recente para o mais antigo. Mostra o último estado conhecido; para o estado em tempo real de um " +
            `número use GET /numeros/{id}. ${textoLimite(LIMITES_API.listarNumeros)}`,
          parameters: [
            paramLimite,
            paramCursor,
            {
              name: "status",
              in: "query",
              description: "Um ou mais status separados por vírgula.",
              schema: { type: "string", examples: ["AGUARDANDO,RECEBIDO"] },
            },
            { name: "produto", in: "query", schema: { type: "string" } },
            paramDesde,
            paramAte,
          ],
          responses: {
            "200": sucesso("Página de números.", { type: "array", items: ref("Numero") }, true),
            ...respostasDeErro([...ERROS_COMUNS, "parametro_invalido"]),
          },
        },
        post: {
          tags: ["Números"],
          operationId: "comprarNumero",
          summary: "Comprar número",
          description:
            "Debita o valor da carteira e reserva um número. Envie `Idempotency-Key` para poder repetir a requisição " +
            `com segurança (a resposta fica guardada por ${VALIDADE_IDEMPOTENCIA_MS / 3_600_000} h). ` +
            textoLimite(LIMITES_API.comprarNumero),
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              description: "Valor único por compra (ex.: um UUID). 1–255 caracteres visíveis.",
              schema: { type: "string", maxLength: 255 },
            },
          ],
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("NovaCompra") } },
          },
          responses: {
            "201": {
              ...sucesso("Número reservado.", ref("Numero")),
              headers: {
                ...cabecalhosSucesso,
                Location: { schema: { type: "string" }, description: "URL do número criado." },
                "Idempotent-Replayed": {
                  schema: { type: "string", const: "true" },
                  description: "Presente quando a resposta é a repetição de uma requisição anterior.",
                },
              },
            },
            ...respostasDeErro([
              ...ERROS_COMUNS,
              "corpo_invalido",
              "chave_idempotencia_invalida",
              "saldo_insuficiente",
              "conta_suspensa",
              "sem_estoque",
              "preco_alterado",
              "requisicao_em_andamento",
              "parametro_invalido",
              "produto_indisponivel",
              "idempotencia_conflito",
              "limite_conta",
              "limite_diario_atingido",
              "indisponivel_temporariamente",
            ]),
          },
        },
      },
      "/numeros/{id}": {
        get: {
          tags: ["Números"],
          operationId: "consultarNumero",
          summary: "Consultar número e SMS",
          description:
            "Estado atual e mensagens recebidas. Recomendado: consultar a cada 5 s até `recebeu_sms` ou `encerrado`. " +
            textoLimite(LIMITES_API.consultarNumero),
          parameters: [paramId],
          responses: {
            "200": sucesso("Número.", ref("Numero")),
            ...respostasDeErro([...ERROS_COMUNS, "nao_encontrado"]),
          },
        },
      },
      "/numeros/{id}/acoes": {
        post: {
          tags: ["Números"],
          operationId: "agirNoNumero",
          summary: "Cancelar ou reportar um número",
          description: textoLimite(LIMITES_API.acaoNumero),
          parameters: [paramId],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["acao"],
                  additionalProperties: false,
                  properties: {
                    acao: {
                      type: "string",
                      enum: [...ACOES_NUMERO],
                      description:
                        "`cancel` cancela antes do código (valor devolvido; respeita `cancelavel_em`); `ban` reporta número recusado pelo app antes do código (valor devolvido). O número é concluído automaticamente quando o código chega: `finish` é opcional e `resend` foi descontinuado (sempre 409).",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": sucesso("Número após a ação.", ref("Numero")),
            ...respostasDeErro([
              ...ERROS_COMUNS,
              "corpo_invalido",
              "parametro_invalido",
              "nao_encontrado",
              "acao_nao_permitida",
              "indisponivel_temporariamente",
            ]),
          },
        },
      },
    },
    webhooks: Object.fromEntries(
      (["numero.sms_recebido", "numero.estornado", "numero.encerrado", "carteira.recarga_confirmada"] as const).map((tipo) => [
        tipo,
        {
          post: {
            summary: `Evento ${tipo}`,
            description:
              "Enviado para a URL cadastrada em Minha API. Confira o header Hydra-Signature " +
              "(t=<unix>,v1=<hex HMAC-SHA256(segredo, `<t>.<corpo bruto>`)>) e responda 2xx em até 10 s.",
            parameters: [
              { name: "Hydra-Event", in: "header", required: true, schema: { type: "string", const: tipo } },
              { name: "Hydra-Delivery", in: "header", required: true, schema: { type: "string" } },
              { name: "Hydra-Signature", in: "header", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["id", "tipo", "criado_em", "modo", "data"],
                    properties: {
                      id: { type: "string", description: "Id do evento (use para ignorar repetidos)." },
                      tipo: { type: "string", const: tipo },
                      criado_em: { type: "string", format: "date-time" },
                      modo: { type: "string", enum: ["live", "teste"] },
                      data:
                        tipo === "carteira.recarga_confirmada"
                          ? {
                              type: "object",
                              properties: {
                                valor_centavos: { type: "integer" },
                                saldo_centavos: { type: ["integer", "null"] },
                                moeda: { type: "string", const: "BRL" },
                              },
                            }
                          : { type: "object", properties: { numero: ref("Numero") } },
                    },
                  },
                },
              },
            },
            responses: { "200": { description: "Qualquer 2xx confirma o recebimento." } },
          },
        },
      ]),
    ),
    components: {
      securitySchemes: {
        ApiKey: {
          type: "apiKey",
          in: "header",
          name: "X-Api-Key",
          description: "Chave gerada no painel (Minha API). Também aceita `Authorization: Bearer <chave>`.",
        },
      },
      headers: {
        XRequestId: {
          description: "Identificador da requisição. Informe ao suporte em caso de problema.",
          schema: { type: "string" },
        },
        XRateLimitLimit: { description: "Limite da janela.", schema: { type: "integer" } },
        XRateLimitRemaining: { description: "Requisições restantes na janela.", schema: { type: "integer" } },
        XRateLimitReset: {
          description: "Quando a janela reinicia (epoch em segundos).",
          schema: { type: "integer" },
        },
      },
      schemas: {
        Erro: {
          type: "object",
          required: ["ok", "erro"],
          properties: {
            ok: { const: false },
            erro: {
              type: "object",
              required: ["codigo", "mensagem", "request_id"],
              properties: {
                codigo: { type: "string", enum: Object.keys(ERROS_API) },
                mensagem: { type: "string", description: "Texto em português, pronto para exibir." },
                campo: { type: "string", description: "Parâmetro que causou o erro, quando houver." },
                request_id: { type: "string" },
              },
            },
          },
        },
        Paginacao: {
          type: "object",
          required: ["limite", "tem_mais", "proximo_cursor"],
          properties: {
            limite: { type: "integer" },
            tem_mais: { type: "boolean" },
            proximo_cursor: { type: ["string", "null"] },
          },
        },
        Saldo: {
          type: "object",
          required: ["saldo_centavos", "moeda"],
          properties: {
            saldo_centavos: { type: "integer", examples: [5000] },
            moeda: { const: "BRL" },
          },
        },
        Lancamento: {
          type: "object",
          properties: {
            id: { type: "string" },
            tipo: { type: "string", enum: [...TIPOS_LANCAMENTO] },
            valor_centavos: {
              type: "integer",
              description: "Positivo credita, negativo debita.",
            },
            saldo_depois_centavos: { type: "integer" },
            moeda: { const: "BRL" },
            descricao: { type: "string" },
            numero_id: { type: ["string", "null"] },
            criado_em: { type: "string", format: "date-time" },
          },
        },
        ItemCatalogo: {
          type: "object",
          properties: {
            produto: { type: "string", examples: ["whatsapp"] },
            nome: { type: "string", examples: ["WhatsApp"] },
            preco_centavos: { type: "integer" },
            moeda: { const: "BRL" },
            estoque: { type: "integer" },
            aceita_operadora: { type: "boolean" },
            paises: { type: "array", items: { type: "string" } },
          },
        },
        Catalogo: {
          type: "object",
          properties: {
            servidor: { type: "integer", enum: [1, 2, 3] },
            servidor_nome: { type: "string", examples: ["Rota Global"] },
            pais: { type: "string" },
            moeda: { const: "BRL" },
            opcoes: {
              type: "object",
              properties: {
                operadoras: { type: "array", items: { type: "string" } },
                aceita_ddd: { type: "boolean" },
                acrescimo_ddd_pct: { type: ["integer", "null"] },
              },
            },
            itens: { type: "array", items: ref("ItemCatalogo") },
          },
        },
        NovaCompra: {
          type: "object",
          required: ["produto", "servidor"],
          additionalProperties: false,
          properties: {
            produto: { type: "string", examples: ["whatsapp"] },
            servidor: { type: "integer", enum: [1, 2, 3] },
            pais: { type: "string", enum: codigosPais, default: "brazil" },
            operadora: {
              type: "string",
              description: "Só onde `aceita_operadora` é true; valores em `opcoes.operadoras` do catálogo.",
            },
            ddd: {
              type: "integer",
              minimum: 11,
              maximum: 99,
              description: "Só onde `opcoes.aceita_ddd` é true. Acrescenta `acrescimo_ddd_pct` ao preço.",
            },
            preco_maximo_centavos: {
              type: "integer",
              minimum: 1,
              description: "Se o preço atual passar disso, a compra é recusada com `preco_alterado` e nada é cobrado.",
            },
          },
        },
        Mensagem: {
          type: "object",
          properties: {
            codigo: { type: ["string", "null"], description: "Código extraído do SMS." },
            texto: { type: ["string", "null"] },
            remetente: { type: ["string", "null"] },
            recebida_em: { type: ["string", "null"], format: "date-time" },
          },
        },
        Numero: {
          type: "object",
          properties: {
            id: { type: "string" },
            produto: { type: "string" },
            produto_nome: { type: "string" },
            servidor: { type: ["integer", "null"] },
            servidor_nome: { type: ["string", "null"] },
            pais: { type: "string" },
            operadora: { type: ["string", "null"] },
            ddd: { type: ["integer", "null"] },
            telefone: { type: ["string", "null"], description: "Com DDI, só dígitos." },
            status: { type: "string", enum: [...STATUS_NUMERO] },
            ativo: { type: "boolean", description: "AGUARDANDO ou RECEBIDO." },
            encerrado: { type: "boolean", description: "Estado final; não muda mais." },
            recebeu_sms: { type: "boolean" },
            mensagens: { type: "array", items: ref("Mensagem") },
            valor_centavos: { type: "integer" },
            moeda: { const: "BRL" },
            estornado: { type: "boolean", description: "O valor foi devolvido à carteira." },
            estornado_em: { type: ["string", "null"], format: "date-time" },
            motivo_estorno: { type: ["string", "null"], enum: [...MOTIVOS_ESTORNO, null] },
            origem: { type: "string", enum: ["web", "api"] },
            criado_em: { type: "string", format: "date-time" },
            expira_em: { type: ["string", "null"], format: "date-time" },
            cancelavel_em: {
              type: ["string", "null"],
              format: "date-time",
              description: "A partir de quando cancel (e ban sem SMS) é aceito.",
            },
            cancelamento_automatico_em: {
              type: ["string", "null"],
              format: "date-time",
              description: "Cancelamento automático agendado pela preferência da conta (null se desligado).",
            },
            sms_recebido_em: { type: ["string", "null"], format: "date-time" },
            atualizado_em: { type: "string", format: "date-time" },
          },
        },
      },
    },
  };
}
