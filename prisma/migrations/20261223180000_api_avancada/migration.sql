-- CreateEnum
CREATE TYPE "ModoApi" AS ENUM ('LIVE', 'TESTE');

-- CreateEnum
CREATE TYPE "StatusEntregaWebhook" AS ENUM ('PENDENTE', 'ENTREGUE', 'FALHOU');

-- CreateEnum
CREATE TYPE "StatusIncidente" AS ENUM ('INVESTIGANDO', 'IDENTIFICADO', 'MONITORANDO', 'RESOLVIDO');

-- AlterTable
ALTER TABLE "ChaveApi" ADD COLUMN     "escopos" TEXT[] DEFAULT ARRAY['leitura', 'compra']::TEXT[],
ADD COLUMN     "ipsPermitidos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "limiteDiarioCentavos" INTEGER,
ADD COLUMN     "modo" "ModoApi" NOT NULL DEFAULT 'LIVE';

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "chaveApiId" TEXT;

-- CreateTable
CREATE TABLE "EndpointWebhook" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "descricao" TEXT,
    "eventos" TEXT[],
    "modo" "ModoApi" NOT NULL DEFAULT 'LIVE',
    "segredoCifrado" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "falhasSeguidas" INTEGER NOT NULL DEFAULT 0,
    "desativadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EndpointWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntregaWebhook" (
    "id" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "eventoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "StatusEntregaWebhook" NOT NULL DEFAULT 'PENDENTE',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "proximaTentativaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoStatusHttp" INTEGER,
    "ultimoErro" TEXT,
    "duracaoMs" INTEGER,
    "entregueEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntregaWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PedidoTeste" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chaveApiId" TEXT,
    "produto" TEXT NOT NULL,
    "servidor" INTEGER NOT NULL,
    "pais" TEXT NOT NULL DEFAULT 'brazil',
    "operadora" TEXT,
    "ddd" INTEGER,
    "telefone" TEXT NOT NULL,
    "status" "StatusPedido" NOT NULL DEFAULT 'AGUARDANDO',
    "mensagens" JSONB NOT NULL DEFAULT '[]',
    "recebeuSms" BOOLEAN NOT NULL DEFAULT false,
    "vendaCentavos" INTEGER NOT NULL,
    "estornadoEm" TIMESTAMP(3),
    "motivoEstorno" TEXT,
    "smsRecebidoEm" TIMESTAMP(3),
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PedidoTeste_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificacaoStatus" (
    "id" TEXT NOT NULL,
    "componente" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "latenciaMs" INTEGER,
    "detalhe" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificacaoStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incidente" (
    "id" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "componentes" TEXT[],
    "status" "StatusIncidente" NOT NULL DEFAULT 'INVESTIGANDO',
    "autorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "resolvidoEm" TIMESTAMP(3),

    CONSTRAINT "Incidente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EndpointWebhook_usuarioId_idx" ON "EndpointWebhook"("usuarioId");

-- CreateIndex
CREATE INDEX "EntregaWebhook_status_proximaTentativaEm_idx" ON "EntregaWebhook"("status", "proximaTentativaEm");

-- CreateIndex
CREATE INDEX "EntregaWebhook_endpointId_criadoEm_idx" ON "EntregaWebhook"("endpointId", "criadoEm");

-- CreateIndex
CREATE INDEX "PedidoTeste_usuarioId_criadoEm_idx" ON "PedidoTeste"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "VerificacaoStatus_componente_criadoEm_idx" ON "VerificacaoStatus"("componente", "criadoEm");

-- CreateIndex
CREATE INDEX "VerificacaoStatus_criadoEm_idx" ON "VerificacaoStatus"("criadoEm");

-- CreateIndex
CREATE INDEX "Incidente_criadoEm_idx" ON "Incidente"("criadoEm");

-- AddForeignKey
ALTER TABLE "EndpointWebhook" ADD CONSTRAINT "EndpointWebhook_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaWebhook" ADD CONSTRAINT "EntregaWebhook_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "EndpointWebhook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PedidoTeste" ADD CONSTRAINT "PedidoTeste_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

