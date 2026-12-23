-- CreateEnum
CREATE TYPE "TipoProduto" AS ENUM ('NUMERO_VIRTUAL', 'PROXY');

-- CreateEnum
CREATE TYPE "TipoToken" AS ENUM ('VERIFICAR_EMAIL', 'RECUPERAR_SENHA');

-- CreateEnum
CREATE TYPE "StatusTicket" AS ENUM ('ABERTO', 'FECHADO');

-- DropForeignKey
ALTER TABLE "Lancamento" DROP CONSTRAINT "Lancamento_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "Pagamento" DROP CONSTRAINT "Pagamento_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_usuarioId_fkey";

-- DropIndex
DROP INDEX "PrecoServico_produto_servidor_key";

-- DropIndex
DROP INDEX "Usuario_stripeCustomerId_key";

-- DropIndex
DROP INDEX "Usuario_tokenVerificacao_key";

-- AlterTable
ALTER TABLE "Pagamento" ADD COLUMN     "disputaEm" TIMESTAMP(3),
ADD COLUMN     "disputaStatus" TEXT,
ADD COLUMN     "metodo" TEXT,
ADD COLUMN     "reembolsadoCentavos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "taxaCentavos" INTEGER;

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "detalhes" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "erroCodigo" TEXT,
ADD COLUMN     "falhasNaoEncontrado" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "motivoEstorno" TEXT,
ADD COLUMN     "origem" TEXT NOT NULL DEFAULT 'web',
ADD COLUMN     "quantidade" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "smsRecebidoEm" TIMESTAMP(3),
ADD COLUMN     "tipo" "TipoProduto" NOT NULL DEFAULT 'NUMERO_VIRTUAL',
ALTER COLUMN "servidor" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PrecoServico" ADD COLUMN     "custoManualCentavos" INTEGER,
ADD COLUMN     "tipo" "TipoProduto" NOT NULL DEFAULT 'NUMERO_VIRTUAL';

-- AlterTable
ALTER TABLE "Usuario" DROP COLUMN "stripeCustomerId",
DROP COLUMN "tokenVerificacao",
ADD COLUMN     "dono" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ipCadastro" TEXT,
ADD COLUMN     "referrer" TEXT,
ADD COLUMN     "sessaoVersao" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ultimoIp" TEXT,
ADD COLUMN     "ultimoLoginEm" TIMESTAMP(3),
ADD COLUMN     "utmCampaign" TEXT,
ADD COLUMN     "utmMedium" TEXT,
ADD COLUMN     "utmSource" TEXT;

-- CreateTable
CREATE TABLE "TokenUsuario" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" "TipoToken" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "usadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenUsuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InteresseProduto" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "produto" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InteresseProduto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditoriaAdmin" (
    "id" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "alvoTipo" TEXT NOT NULL,
    "alvoId" TEXT,
    "detalhes" JSONB NOT NULL DEFAULT '{}',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditoriaAdmin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotenciaApi" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "rota" TEXT NOT NULL,
    "hashCorpo" TEXT NOT NULL,
    "statusHttp" INTEGER,
    "resposta" JSONB,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotenciaApi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LimiteTaxa" (
    "chave" TEXT NOT NULL,
    "contagem" INTEGER NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LimiteTaxa_pkey" PRIMARY KEY ("chave")
);

-- CreateTable
CREATE TABLE "ChaveApi" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chaveHash" TEXT NOT NULL,
    "prefixo" TEXT NOT NULL,
    "nome" TEXT NOT NULL DEFAULT 'Chave padrão',
    "ultimoUsoEm" TIMESTAMP(3),
    "revogadaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChaveApi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsuarioFornecedor" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "referencia" TEXT NOT NULL,
    "detalhes" JSONB NOT NULL DEFAULT '{}',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsuarioFornecedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "status" "StatusTicket" NOT NULL DEFAULT 'ABERTO',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "fechadoEm" TIMESTAMP(3),

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MensagemTicket" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "deAdmin" BOOLEAN NOT NULL DEFAULT false,
    "texto" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MensagemTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TokenUsuario_tokenHash_key" ON "TokenUsuario"("tokenHash");

-- CreateIndex
CREATE INDEX "TokenUsuario_usuarioId_tipo_idx" ON "TokenUsuario"("usuarioId", "tipo");

-- CreateIndex
CREATE INDEX "InteresseProduto_produto_idx" ON "InteresseProduto"("produto");

-- CreateIndex
CREATE UNIQUE INDEX "InteresseProduto_usuarioId_produto_key" ON "InteresseProduto"("usuarioId", "produto");

-- CreateIndex
CREATE INDEX "AuditoriaAdmin_criadoEm_idx" ON "AuditoriaAdmin"("criadoEm");

-- CreateIndex
CREATE INDEX "AuditoriaAdmin_alvoTipo_alvoId_idx" ON "AuditoriaAdmin"("alvoTipo", "alvoId");

-- CreateIndex
CREATE INDEX "AuditoriaAdmin_autorId_criadoEm_idx" ON "AuditoriaAdmin"("autorId", "criadoEm");

-- CreateIndex
CREATE INDEX "IdempotenciaApi_criadoEm_idx" ON "IdempotenciaApi"("criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotenciaApi_usuarioId_chave_key" ON "IdempotenciaApi"("usuarioId", "chave");

-- CreateIndex
CREATE INDEX "LimiteTaxa_expiraEm_idx" ON "LimiteTaxa"("expiraEm");

-- CreateIndex
CREATE UNIQUE INDEX "ChaveApi_chaveHash_key" ON "ChaveApi"("chaveHash");

-- CreateIndex
CREATE INDEX "ChaveApi_usuarioId_idx" ON "ChaveApi"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "UsuarioFornecedor_usuarioId_fornecedor_key" ON "UsuarioFornecedor"("usuarioId", "fornecedor");

-- CreateIndex
CREATE INDEX "Ticket_usuarioId_criadoEm_idx" ON "Ticket"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "Ticket_status_atualizadoEm_idx" ON "Ticket"("status", "atualizadoEm");

-- CreateIndex
CREATE INDEX "MensagemTicket_ticketId_criadoEm_idx" ON "MensagemTicket"("ticketId", "criadoEm");

-- CreateIndex
CREATE INDEX "Lancamento_pedidoId_idx" ON "Lancamento"("pedidoId");

-- CreateIndex
CREATE INDEX "Lancamento_pagamentoId_idx" ON "Lancamento"("pagamentoId");

-- CreateIndex
CREATE INDEX "Pagamento_status_pagoEm_idx" ON "Pagamento"("status", "pagoEm");

-- CreateIndex
CREATE INDEX "Pedido_criadoEm_idx" ON "Pedido"("criadoEm");

-- CreateIndex
CREATE INDEX "Pedido_tipo_status_criadoEm_idx" ON "Pedido"("tipo", "status", "criadoEm");

-- CreateIndex
CREATE INDEX "Pedido_produto_servidor_criadoEm_idx" ON "Pedido"("produto", "servidor", "criadoEm");

-- CreateIndex
-- NULLS NOT DISTINCT (Postgres 15+): sem isso, duas regras gerais (servidor NULL)
-- para o mesmo produto passariam pelo unique.
CREATE UNIQUE INDEX "PrecoServico_tipo_produto_servidor_key" ON "PrecoServico"("tipo", "produto", "servidor") NULLS NOT DISTINCT;

-- CreateIndex
CREATE INDEX "Usuario_papel_criadoEm_idx" ON "Usuario"("papel", "criadoEm");

-- AddForeignKey
ALTER TABLE "TokenUsuario" ADD CONSTRAINT "TokenUsuario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InteresseProduto" ADD CONSTRAINT "InteresseProduto_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChaveApi" ADD CONSTRAINT "ChaveApi_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lancamento" ADD CONSTRAINT "Lancamento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioFornecedor" ADD CONSTRAINT "UsuarioFornecedor_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MensagemTicket" ADD CONSTRAINT "MensagemTicket_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

