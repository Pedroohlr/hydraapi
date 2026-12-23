-- CreateEnum
CREATE TYPE "Papel" AS ENUM ('CLIENTE', 'ADMIN');

-- CreateEnum
CREATE TYPE "TipoLancamento" AS ENUM ('RECARGA', 'COMPRA', 'ESTORNO', 'AJUSTE', 'BONUS');

-- CreateEnum
CREATE TYPE "StatusPagamento" AS ENUM ('PENDENTE', 'PAGO', 'EXPIRADO', 'FALHOU', 'REEMBOLSADO');

-- CreateEnum
CREATE TYPE "StatusPedido" AS ENUM ('CRIANDO', 'AGUARDANDO', 'RECEBIDO', 'CONCLUIDO', 'CANCELADO', 'EXPIRADO', 'REPORTADO', 'FALHOU');

-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senhaHash" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "papel" "Papel" NOT NULL DEFAULT 'CLIENTE',
    "emailVerificadoEm" TIMESTAMP(3),
    "tokenVerificacao" TEXT,
    "saldoCentavos" INTEGER NOT NULL DEFAULT 0,
    "bloqueadoEm" TIMESTAMP(3),
    "motivoBloqueio" TEXT,
    "stripeCustomerId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lancamento" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" "TipoLancamento" NOT NULL,
    "centavos" INTEGER NOT NULL,
    "saldoDepoisCentavos" INTEGER NOT NULL,
    "descricao" TEXT NOT NULL,
    "pedidoId" TEXT,
    "pagamentoId" TEXT,
    "autorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lancamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pagamento" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "stripeSessionId" TEXT NOT NULL,
    "stripePaymentIntentId" TEXT,
    "centavos" INTEGER NOT NULL,
    "moedaApresentada" TEXT,
    "valorApresentado" INTEGER,
    "status" "StatusPagamento" NOT NULL DEFAULT 'PENDENTE',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pagoEm" TIMESTAMP(3),

    CONSTRAINT "Pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pedido" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "meusmsId" INTEGER,
    "produto" TEXT NOT NULL,
    "servidor" INTEGER NOT NULL,
    "pais" TEXT NOT NULL DEFAULT 'brazil',
    "operadora" TEXT,
    "ddd" INTEGER,
    "telefone" TEXT,
    "custoCentavos" INTEGER NOT NULL,
    "vendaCentavos" INTEGER NOT NULL,
    "status" "StatusPedido" NOT NULL DEFAULT 'CRIANDO',
    "mensagens" JSONB NOT NULL DEFAULT '[]',
    "recebeuSms" BOOLEAN NOT NULL DEFAULT false,
    "estornadoEm" TIMESTAMP(3),
    "expiraEm" TIMESTAMP(3),
    "sincronizadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrecoServico" (
    "id" TEXT NOT NULL,
    "produto" TEXT NOT NULL,
    "servidor" INTEGER,
    "markupPct" DECIMAL(6,2),
    "precoFixoCentavos" INTEGER,
    "minimoCentavos" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrecoServico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Config" (
    "chave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Config_pkey" PRIMARY KEY ("chave")
);

-- CreateTable
CREATE TABLE "EventoStripe" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "processadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoStripe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_tokenVerificacao_key" ON "Usuario"("tokenVerificacao");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_stripeCustomerId_key" ON "Usuario"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "Usuario_criadoEm_idx" ON "Usuario"("criadoEm");

-- CreateIndex
CREATE INDEX "Lancamento_usuarioId_criadoEm_idx" ON "Lancamento"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "Lancamento_tipo_criadoEm_idx" ON "Lancamento"("tipo", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "Pagamento_stripeSessionId_key" ON "Pagamento"("stripeSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Pagamento_stripePaymentIntentId_key" ON "Pagamento"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "Pagamento_usuarioId_criadoEm_idx" ON "Pagamento"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "Pagamento_status_idx" ON "Pagamento"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Pedido_meusmsId_key" ON "Pedido"("meusmsId");

-- CreateIndex
CREATE INDEX "Pedido_usuarioId_criadoEm_idx" ON "Pedido"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "Pedido_status_sincronizadoEm_idx" ON "Pedido"("status", "sincronizadoEm");

-- CreateIndex
CREATE INDEX "PrecoServico_ativo_idx" ON "PrecoServico"("ativo");

-- CreateIndex
CREATE UNIQUE INDEX "PrecoServico_produto_servidor_key" ON "PrecoServico"("produto", "servidor");

-- AddForeignKey
ALTER TABLE "Lancamento" ADD CONSTRAINT "Lancamento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lancamento" ADD CONSTRAINT "Lancamento_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lancamento" ADD CONSTRAINT "Lancamento_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "Pagamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
