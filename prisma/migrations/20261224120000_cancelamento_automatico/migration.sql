-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN "cancelarAutoMin" INTEGER;

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN "cancelarAutoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PedidoTeste" ADD COLUMN "cancelarAutoEm" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Pedido_status_cancelarAutoEm_idx" ON "Pedido"("status", "cancelarAutoEm");
