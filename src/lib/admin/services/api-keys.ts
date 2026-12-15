import { revalidatePath } from "next/cache";
import type { AdminUser } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/admin/audit";
import { generateToken } from "@/lib/api-key";
import { createApiKeySchema } from "@/lib/admin/schemas";
import type { ActionResult } from "@/lib/admin/api-types";

// Llaves de API del panel (plan: integraciones con IA). El token completo se
// devuelve UNA vez, aquí, y no se guarda, loguea ni audita: en la DB solo
// queda su SHA-256. Revocar = revokedAt (borrado lógico) — la bitácora de lo
// que hizo la llave sigue apuntando a ella.

export async function createApiKey(
  user: AdminUser,
  input: unknown,
): Promise<ActionResult & { token?: string }> {
  const parsed = createApiKeySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const expiresAt = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
  if (expiresAt && expiresAt <= new Date()) return { ok: false, error: "La expiración debe ser una fecha futura." };

  const scopes = [...new Set(parsed.data.scopes)];
  const { token, keyPrefix, tokenHash } = generateToken();

  const key = await prisma.$transaction(async (tx) => {
    const created = await tx.apiKey.create({
      data: { name: parsed.data.name, keyPrefix, tokenHash, scopes, expiresAt, createdById: user.id },
    });
    await writeAudit(tx, {
      userId: user.id,
      action: "create",
      entityType: "ApiKey",
      entityId: created.id,
      detail: { name: created.name, keyPrefix, scopes, expiresAt: expiresAt?.toISOString() ?? null },
    });
    return created;
  });

  revalidatePath("/admin/api-keys");
  return { ok: true, id: key.id, token };
}

export async function revokeApiKey(user: AdminUser, apiKeyId: string): Promise<ActionResult> {
  // Condicional: revocar dos veces (o una id ajena) no pisa revokedAt.
  const { count } = await prisma.apiKey.updateMany({
    where: { id: apiKeyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) return { ok: false, error: "La llave no existe o ya estaba revocada." };

  await writeAudit(prisma, { userId: user.id, action: "revoke", entityType: "ApiKey", entityId: apiKeyId });
  revalidatePath("/admin/api-keys");
  return { ok: true, id: apiKeyId };
}
