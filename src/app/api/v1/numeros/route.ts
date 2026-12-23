import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { ErroApi, erroDaCompra } from "@/lib/erros-api";
import {
  LIMITES_API,
  STATUS_NUMERO,
  comApiPublica,
  decodificarCursor,
  esquemaData,
  esquemaLimitePagina,
  filtroCursor,
  lerJson,
  lerQuery,
  paginar,
  respostaDeErro,
  respostaOk,
  serializarNumero,
  validar,
} from "@/lib/api-publica";
import {
  concluirIdempotencia,
  deveGuardarResposta,
  hashDoCorpo,
  iniciarIdempotencia,
  lerChaveIdempotencia,
  liberarIdempotencia,
} from "@/lib/idempotencia";
import { comprarNumero, cotarNumero } from "@/lib/pedidos";
import { avancarTeste, comprarTeste, serializarTeste } from "@/lib/sandbox";
import { inicioDoDia } from "@/lib/datas";
import { formatarCentavos } from "@/lib/formato";
import type { ChaveAutenticada } from "@/lib/chave-api";
import { produtoAtivo } from "@/lib/produtos";
import { urlApi } from "@/components/marketing/site";
import { PAISES, ehServidor } from "@/lib/dominio";

const CODIGOS_PAIS = new Set(PAISES.map((p) => p.codigo));
const ROTA_COMPRA = "POST /api/v1/numeros";

/* ------------------------------------------------------------------ GET (lista) */

const esquemaLista = z
  .object({
    limite: esquemaLimitePagina,
    cursor: z.string().trim().max(500).optional(),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
      .pipe(
        z.array(
          z.enum(STATUS_NUMERO, {
            error: `status deve ser um ou mais de: ${STATUS_NUMERO.join(", ")} (separados por vírgula).`,
          }),
        ),
      )
      .optional(),
    produto: z.string().trim().toLowerCase().min(1).max(64).optional(),
    desde: esquemaData("desde").optional(),
    ate: esquemaData("ate").optional(),
  })
  .strict();

/**
 * GET /api/v1/numeros — seus números, do mais recente para o mais antigo,
 * paginados por cursor. Estado local (não consulta a rede em tempo real):
 * para o estado atualizado de um pedido, use GET /api/v1/numeros/:id.
 */
export async function GET(req: Request) {
  return comApiPublica(req, LIMITES_API.listarNumeros, async ({ usuario, teste }) => {
    const q = validar(esquemaLista, lerQuery(req));
    const cursor = decodificarCursor(q.cursor);

    if (teste) {
      const itensTeste = await prisma.pedidoTeste.findMany({
        where: {
          usuarioId: usuario.id,
          ...(q.status?.length ? { status: { in: q.status } } : {}),
          ...(q.produto ? { produto: q.produto } : {}),
          ...(q.desde || q.ate
            ? { criadoEm: { ...(q.desde ? { gte: q.desde } : {}), ...(q.ate ? { lt: q.ate } : {}) } }
            : {}),
          AND: [filtroCursor(cursor)],
        },
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        take: q.limite + 1,
      });
      const { pagina, paginacao } = paginar(itensTeste, q.limite);
      const atualizados = await Promise.all(pagina.map((p) => avancarTeste(p)));
      return respostaOk(atualizados.map(serializarTeste), { paginacao });
    }

    const where: Prisma.PedidoWhereInput = {
      usuarioId: usuario.id,
      tipo: "NUMERO_VIRTUAL",
      ...(q.status?.length ? { status: { in: q.status } } : {}),
      ...(q.produto ? { produto: q.produto } : {}),
      ...(q.desde || q.ate
        ? { criadoEm: { ...(q.desde ? { gte: q.desde } : {}), ...(q.ate ? { lt: q.ate } : {}) } }
        : {}),
      AND: [filtroCursor(cursor)],
    };

    const itens = await prisma.pedido.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: q.limite + 1,
    });

    const { pagina, paginacao } = paginar(itens, q.limite);
    return respostaOk(pagina.map(serializarNumero), { paginacao });
  });
}

/* ------------------------------------------------------------------ POST (compra) */

const SERVIDOR_INVALIDO = "servidor deve ser 1, 2 ou 3.";

const esquemaCompra = z
  .object({
    produto: z
      .string({ error: "Informe o produto (ex.: whatsapp)." })
      .trim()
      .toLowerCase()
      .min(1, "Informe o produto (ex.: whatsapp).")
      .max(64, "produto muito longo."),
    servidor: z.preprocess(
      (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : v),
      z
        .number({ error: SERVIDOR_INVALIDO })
        .refine((n) => ehServidor(n), { error: SERVIDOR_INVALIDO }),
    ),
    pais: z
      .string({ error: "pais deve ser um texto (ex.: brazil)." })
      .trim()
      .toLowerCase()
      .refine((p) => CODIGOS_PAIS.has(p), {
        error: "País inválido. Use um código da lista de países da documentação (ex.: brazil, usa).",
      })
      .optional(),
    operadora: z
      .string({ error: "operadora deve ser um texto." })
      .trim()
      .toLowerCase()
      .min(1, "operadora não pode ser vazia.")
      .max(32, "operadora muito longa.")
      .optional(),
    ddd: z
      .number({ error: "ddd deve ser um número entre 11 e 99." })
      .int("ddd deve ser um número inteiro.")
      .min(11, "ddd deve ser um número entre 11 e 99.")
      .max(99, "ddd deve ser um número entre 11 e 99.")
      .optional(),
    preco_maximo_centavos: z
      .number({ error: "preco_maximo_centavos deve ser um inteiro em centavos." })
      .int("preco_maximo_centavos deve ser um inteiro em centavos.")
      .min(1, "preco_maximo_centavos deve ser maior que zero.")
      .optional(),
  })
  .strict();

type Compra = z.output<typeof esquemaCompra>;

/**
 * Teto de gasto diário da chave: soma das compras de hoje (Brasília) feitas
 * com ela que não foram estornadas, mais o preço desta compra.
 */
async function conferirLimiteDiario(chave: ChaveAutenticada, dados: Compra) {
  if (chave.limiteDiarioCentavos === null) return;
  const gasto = await prisma.pedido.aggregate({
    where: { chaveApiId: chave.id, criadoEm: { gte: inicioDoDia() }, estornadoEm: null },
    _sum: { vendaCentavos: true },
  });
  const jaGasto = gasto._sum.vendaCentavos ?? 0;
  const cotacao = await cotarNumero(dados.produto, dados.servidor as number, dados.pais).catch(() => null);
  const preco = cotacao?.vendaCentavos ?? 0;
  if (jaGasto + preco > chave.limiteDiarioCentavos) {
    throw new ErroApi(
      "limite_diario_atingido",
      `Limite diário desta chave: ${formatarCentavos(chave.limiteDiarioCentavos)}. Já gasto hoje: ${formatarCentavos(jaGasto)}.`,
    );
  }
}

async function executarCompra(usuarioId: string, chave: ChaveAutenticada, dados: Compra): Promise<Response> {
  if (chave.modo === "TESTE") {
    const p = await comprarTeste(usuarioId, chave.id, { ...dados, servidor: dados.servidor as number });
    return respostaOk(serializarTeste(p), { status: 201, headers: { Location: `${urlApi()}/numeros/${p.id}` } });
  }
  await conferirLimiteDiario(chave, dados);
  if (!(await produtoAtivo("numeros"))) {
    throw new ErroApi(
      "indisponivel_temporariamente",
      "A venda de números está pausada no momento. Tente de novo mais tarde.",
    );
  }

  const resultado = await comprarNumero({
    usuarioId,
    produto: dados.produto,
    servidor: dados.servidor as number,
    pais: dados.pais,
    operadora: dados.operadora,
    ddd: dados.ddd,
    origem: "api",
    chaveApiId: chave.id,
    precoEsperadoCentavos: dados.preco_maximo_centavos,
  });
  if (!resultado.ok) throw erroDaCompra(resultado.codigo, resultado.erro);

  const pedido = resultado.pedido;
  return respostaOk(serializarNumero(pedido), {
    status: 201,
    headers: { Location: `${urlApi()}/numeros/${pedido.id}` },
  });
}

/**
 * POST /api/v1/numeros — compra um número. Aceita `Idempotency-Key` (fortemente
 * recomendado): repetir a mesma requisição nunca compra duas vezes.
 */
export async function POST(req: Request) {
  return comApiPublica(req, LIMITES_API.comprarNumero, async ({ usuario, requestId, chave, teste }) => {
    const chaveIdem = lerChaveIdempotencia(req);
    const dados = validar(esquemaCompra, await lerJson(req));

    if (usuario.bloqueadoEm && !teste) throw new ErroApi("conta_suspensa");

    let idemId: string | null = null;
    if (chaveIdem) {
      const rota = teste ? `${ROTA_COMPRA} (teste)` : ROTA_COMPRA;
      const estado = await iniciarIdempotencia(usuario.id, chaveIdem, rota, hashDoCorpo(dados));
      if (estado.tipo === "repetida") {
        return Response.json(estado.resposta, {
          status: estado.statusHttp,
          headers: { "Idempotent-Replayed": "true" },
        });
      }
      idemId = estado.id;
    }

    let resposta: Response;
    try {
      resposta = await executarCompra(usuario.id, chave, dados);
    } catch (erro) {
      resposta = respostaDeErro(erro, requestId, { rota: ROTA_COMPRA, usuarioId: usuario.id });
    }

    if (idemId) {
      try {
        if (deveGuardarResposta(resposta.status)) {
          await concluirIdempotencia(idemId, resposta.status, await resposta.clone().json());
        } else {
          await liberarIdempotencia(idemId);
        }
      } catch (erro) {
        log.error("api.idempotencia.gravar_falhou", { request_id: requestId, erro });
      }
    }

    return resposta;
  });
}
