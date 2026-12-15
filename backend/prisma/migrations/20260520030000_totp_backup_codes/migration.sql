-- 2FA Backup Codes: fallback si user pierde dispositivo TOTP
CREATE TABLE "totp_backup_codes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "codeHash" TEXT NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "totp_backup_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "totp_backup_codes_codeHash_key" ON "totp_backup_codes"("codeHash");
CREATE INDEX "totp_backup_codes_userId_idx" ON "totp_backup_codes"("userId");

ALTER TABLE "totp_backup_codes" ADD CONSTRAINT "totp_backup_codes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
