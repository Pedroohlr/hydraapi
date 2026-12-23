/**
 * Teste de fumaça do núcleo financeiro do SaaS. Não faz compra real no
 * fornecedor — só valida ledger, preço, concorrência e os caminhos de erro.
 */
import { PrismaClient } from "@prisma/client";
import { creditar, debitar, conferirSaldo, SaldoInsuficiente } from "../src/lib/carteira";
import { calcularPreco, escolherRegra } from "../src/lib/precos";
import { comprarNumero, precoDeVenda } from "../src/lib/pedidos";

const prisma = new PrismaClient();

let passou = 0;
let falhou = 0;

function ok(nome: string, condicao: boolean, detalhe?: string) {
  if (condicao) {
    passou++;
    console.log(`  OK   ${nome}`);
  } else {
    falhou++;
    console.log(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`);
  }
}

async function main() {
  const email = `teste-${Date.now()}@exemplo.local`;

  console.log("\n== 1. Carteira e ledger ==");
  const usuario = await prisma.usuario.create({
    data: { email, nome: "Teste", senhaHash: "x", papel: "CLIENTE" },
  });
  ok("usuário criado com saldo zero", usuario.saldoCentavos === 0);

  await creditar({
    usuarioId: usuario.id,
    tipo: "RECARGA",
    centavos: 5000,
    descricao: "Recarga de teste",
  });
  let atual = await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
  ok("crédito de R$50 aplicado", atual.saldoCentavos === 5000, `saldo=${atual.saldoCentavos}`);

  await debitar({
    usuarioId: usuario.id,
    tipo: "COMPRA",
    centavos: 1500,
    descricao: "Compra de teste",
  });
  atual = await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
  ok("débito de R$15 aplicado", atual.saldoCentavos === 3500, `saldo=${atual.saldoCentavos}`);

  const auditoria = await conferirSaldo(usuario.id);
  ok("saldo confere com o ledger", auditoria.confere, JSON.stringify(auditoria));

  console.log("\n== 2. Saldo nunca fica negativo ==");
  let recusou = false;
  try {
    await debitar({
      usuarioId: usuario.id,
      tipo: "COMPRA",
      centavos: 999999,
      descricao: "Deve falhar",
    });
  } catch (e) {
    recusou = e instanceof SaldoInsuficiente;
  }
  ok("débito acima do saldo é recusado", recusou);
  atual = await prisma.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
  ok("saldo intacto depois da recusa", atual.saldoCentavos === 3500, `saldo=${atual.saldoCentavos}`);

  console.log("\n== 3. Concorrência: 5 débitos simultâneos com saldo para 3 ==");
  const corrida = await prisma.usuario.create({
    data: { email: `corrida-${Date.now()}@exemplo.local`, nome: "Corrida", senhaHash: "x" },
  });
  await creditar({
    usuarioId: corrida.id,
    tipo: "RECARGA",
    centavos: 300,
    descricao: "Recarga",
  });

  const tentativas = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      debitar({ usuarioId: corrida.id, tipo: "COMPRA", centavos: 100, descricao: "Corrida" }),
    ),
  );
  const aceitos = tentativas.filter((t) => t.status === "fulfilled").length;
  const finalCorrida = await prisma.usuario.findUniqueOrThrow({ where: { id: corrida.id } });
  ok("exatamente 3 débitos passaram", aceitos === 3, `aceitos=${aceitos}`);
  ok("saldo final é zero, não negativo", finalCorrida.saldoCentavos === 0, `saldo=${finalCorrida.saldoCentavos}`);
  const auditoriaCorrida = await conferirSaldo(corrida.id);
  ok("ledger da corrida confere", auditoriaCorrida.confere, JSON.stringify(auditoriaCorrida));

  console.log("\n== 4. Cálculo de preço ==");
  const regraMarkup = {
    id: "r1",
    produto: "google",
    servidor: null,
    markupPct: null,
    precoFixoCentavos: null,
    minimoCentavos: null,
    ativo: true,
    criadoEm: new Date(),
    atualizadoEm: new Date(),
  };
  const p1 = calcularPreco("0.33", regraMarkup as never, 60);
  ok("markup 60% sobre R$0,33 = R$0,53 (arredonda pra cima)", p1?.vendaCentavos === 53, JSON.stringify(p1));
  ok("margem calculada", p1?.margemCentavos === 20, JSON.stringify(p1));

  const p2 = calcularPreco("0.33", { ...regraMarkup, minimoCentavos: 100 } as never, 60);
  ok("piso de preço respeitado", p2?.vendaCentavos === 100, JSON.stringify(p2));

  const p3 = calcularPreco("0.33", { ...regraMarkup, precoFixoCentavos: 150 } as never, 60);
  ok("preço fixo ignora markup", p3?.vendaCentavos === 150 && p3?.origem === "preco_fixo");

  const p4 = calcularPreco("0.33", { ...regraMarkup, ativo: false } as never, 60);
  ok("regra inativa não vende", p4 === null);

  const p5 = calcularPreco("0.33", null, 60);
  ok("sem regra não vende", p5 === null);

  console.log("\n== 5. Prioridade de regra (servidor específico > geral) ==");
  const regras = [
    { ...regraMarkup, id: "geral", servidor: null, markupPct: 50 },
    { ...regraMarkup, id: "srv3", servidor: 3, markupPct: 200 },
  ];
  const escolhida3 = escolherRegra(regras as never, "google", 3);
  const escolhida1 = escolherRegra(regras as never, "google", 1);
  ok("servidor 3 usa a regra específica", escolhida3?.id === "srv3");
  ok("servidor 1 cai na regra geral", escolhida1?.id === "geral");

  console.log("\n== 6. Compra recusada sem regra de preço ==");
  const semRegra = await comprarNumero({
    usuarioId: usuario.id,
    produto: "servico_que_nao_existe_xyz",
    servidor: 1,
  });
  ok(
    "serviço sem regra é recusado",
    !semRegra.ok && semRegra.codigo === "indisponivel",
    JSON.stringify(semRegra),
  );

  console.log("\n== 7. Compra recusada por saldo insuficiente ==");
  // Precisa de um produto que exista no fornecedor, para ter custo real. Como
  // isso grava uma regra de preco de verdade, a original e guardada e devolvida
  // na limpeza: rodar o teste nao pode mexer na sua tabela de precos.
  const regraOriginal = await prisma.precoServico.findFirst({
    where: { produto: "google", servidor: 1 },
  });
  await prisma.precoServico.upsert({
    where: { tipo_produto_servidor: { tipo: "NUMERO_VIRTUAL", produto: "google", servidor: 1 } },
    create: { produto: "google", servidor: 1, markupPct: 60, ativo: true },
    update: { markupPct: 60, ativo: true, precoFixoCentavos: null, minimoCentavos: null },
  });

  const preco = await precoDeVenda("google", 1);
  console.log(`  (preço de venda do google no servidor 1: ${JSON.stringify(preco)})`);
  ok("preço de venda calculado a partir do custo real", preco !== null && preco.vendaCentavos > 0);

  const pobre = await prisma.usuario.create({
    data: { email: `pobre-${Date.now()}@exemplo.local`, nome: "Sem saldo", senhaHash: "x" },
  });
  const semSaldo = await comprarNumero({ usuarioId: pobre.id, produto: "google", servidor: 1 });
  ok(
    "compra sem saldo é recusada antes de chamar o fornecedor",
    !semSaldo.ok && semSaldo.codigo === "saldo",
    JSON.stringify(semSaldo),
  );
  const pedidosDoPobre = await prisma.pedido.count({ where: { usuarioId: pobre.id } });
  ok("nenhum pedido órfão criado na recusa", pedidosDoPobre === 0, `pedidos=${pedidosDoPobre}`);

  console.log("\n== 8. Regras do fornecedor validadas localmente ==");
  const dddErrado = await comprarNumero({
    usuarioId: usuario.id,
    produto: "google",
    servidor: 1,
    ddd: 11,
  });
  ok("DDD fora do servidor 3 é recusado", !dddErrado.ok && dddErrado.codigo === "regra");

  const operadoraErrada = await comprarNumero({
    usuarioId: usuario.id,
    produto: "google",
    servidor: 1,
    operadora: "vivo",
  });
  ok(
    "operadora em serviço que não aceita é recusada",
    !operadoraErrada.ok && operadoraErrada.codigo === "regra",
    JSON.stringify(operadoraErrada),
  );

  console.log("\n== limpeza ==");
  await prisma.usuario.deleteMany({
    where: { email: { in: [usuario.email, corrida.email, pobre.email] } },
  });
  if (regraOriginal) {
    await prisma.precoServico.update({
      where: { id: regraOriginal.id },
      data: {
        markupPct: regraOriginal.markupPct,
        precoFixoCentavos: regraOriginal.precoFixoCentavos,
        minimoCentavos: regraOriginal.minimoCentavos,
        ativo: regraOriginal.ativo,
      },
    });
    console.log("  regra de preco original restaurada");
  } else {
    await prisma.precoServico.deleteMany({ where: { produto: "google", servidor: 1 } });
  }
  console.log("  dados de teste removidos");

  console.log(`\n===== ${passou} passaram, ${falhou} falharam =====\n`);
  process.exit(falhou > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("ERRO FATAL", e);
  process.exit(1);
});
