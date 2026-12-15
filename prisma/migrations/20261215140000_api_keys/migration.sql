-- CreateEnum
CREATE TYPE "ApiKeyScope" AS ENUM ('VEHICLES_IMPORT', 'CATALOG_READ');

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "apiKeyId" TEXT;

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" "ApiKeyScope"[],
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_tokenHash_key" ON "ApiKey"("tokenHash");

-- CreateIndex
CREATE INDEX "AuditLog_apiKeyId_idx" ON "AuditLog"("apiKeyId");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Invariantes de las llaves de API (contrato en el modelo ApiKey de schema.prisma).
-- tokenHash = sha256 hex del token completo; keyPrefix = 8 hex aleatorios.
-- Una llave sin scopes no sirve para nada: se rechaza en la DB. El coalesce
-- cubre el NULL (Prisma crea las listas sin NOT NULL).
ALTER TABLE "ApiKey"
  ADD CONSTRAINT "ApiKey_name_check" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "ApiKey_keyPrefix_check" CHECK ("keyPrefix" ~ '^[0-9a-f]{8}$'),
  ADD CONSTRAINT "ApiKey_tokenHash_check" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "ApiKey_scopes_check" CHECK (cardinality(coalesce("scopes", '{}')) >= 1),
  ADD CONSTRAINT "ApiKey_expiresAt_check" CHECK ("expiresAt" IS NULL OR "expiresAt" > "createdAt"),
  ADD CONSTRAINT "ApiKey_revokedAt_check" CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt");
