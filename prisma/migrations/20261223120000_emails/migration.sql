-- CreateEnum
CREATE TYPE "StatusEnvioEmail" AS ENUM ('ENVIADO', 'FALHOU', 'SIMULADO');

-- AlterEnum
ALTER TYPE "TipoToken" ADD VALUE 'TROCAR_EMAIL';

-- AlterTable
ALTER TABLE "InteresseProduto" ADD COLUMN     "avisadoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TokenUsuario" ADD COLUMN     "dados" TEXT;

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "alertaSaldoCentavos" INTEGER,
ADD COLUMN     "avisoCheckoutEm" TIMESTAMP(3),
ADD COLUMN     "avisoSaldoBaixoEm" TIMESTAMP(3),
ADD COLUMN     "emailCodigoSms" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "emailMarketing" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "emailMarketingEm" TIMESTAMP(3),
ADD COLUMN     "lembreteVerificacaoEm" TIMESTAMP(3),
ADD COLUMN     "reativacaoEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EnvioEmail" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT,
    "para" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "status" "StatusEnvioEmail" NOT NULL,
    "provedor" TEXT,
    "provedorId" TEXT,
    "erro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvioEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnvioEmail_usuarioId_criadoEm_idx" ON "EnvioEmail"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "EnvioEmail_modelo_criadoEm_idx" ON "EnvioEmail"("modelo", "criadoEm");

-- CreateIndex
CREATE INDEX "EnvioEmail_criadoEm_idx" ON "EnvioEmail"("criadoEm");

-- AddForeignKey
ALTER TABLE "EnvioEmail" ADD CONSTRAINT "EnvioEmail_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

