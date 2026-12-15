import type { AdminUser, ApiKey, ApiKeyScope } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { hashToken, parseBearerToken, LAST_USED_REFRESH_MS } from "@/lib/api-key";

// Autenticación de /api/v1 con llave de API (Authorization: Bearer jsk_…).
// Ajena a la sesión del panel: src/proxy.ts solo cubre /admin y /api/admin, así
// que estas rutas no pasan por él. Cada handler llama a authenticateApiKey()
// como PRIMERA línea y devuelve la Response si viene una.

export type ApiKeyContext = {
  key: ApiKey;
  /** Creador de la llave: el actor al que se atribuyen sus acciones (AuditLog.userId). */
  user: AdminUser;
};

const NO_STORE = { "Cache-Control": "no-store" };

/** Error uniforme de la API: `{ error: { code, message } }`. Nunca se cachea. */
export function apiError(status: number, code: string, message: string, headers?: Record<string, string>) {
  return Response.json({ error: { code, message } }, { status, headers: { ...NO_STORE, ...headers } });
}

/** Respuesta JSON correcta de la API. Nunca se cachea. */
export function apiJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

const unauthorized = (code: string, message: string) =>
  apiError(401, code, message, { "WWW-Authenticate": 'Bearer realm="jac-showroom"' });

export async function authenticateApiKey(request: Request, scope: ApiKeyScope): Promise<ApiKeyContext | Response> {
  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    return unauthorized("unauthorized", "Falta la llave de API o su formato es inválido. Envía `Authorization: Bearer <token>`.");
  }

  const key = await prisma.apiKey.findUnique({ where: { tokenHash: hashToken(token) }, include: { createdBy: true } });
  if (!key) {
    // Con 256 bits de secreto adivinar no es viable; el tope solo evita que
    // alguien martille la DB con tokens bien formados pero inexistentes.
    const { allowed } = rateLimit({ key: `apikey-fail:${clientIp(request.headers)}`, limit: 30, windowSeconds: 300 });
    if (!allowed) return apiError(429, "rate_limited", "Demasiados intentos fallidos. Espera unos minutos.", { "Retry-After": "300" });
    return unauthorized("invalid_key", "La llave de API no es válida.");
  }
  if (key.revokedAt) return unauthorized("key_revoked", "La llave de API fue revocada.");
  if (key.expiresAt && key.expiresAt <= new Date()) return unauthorized("key_expired", "La llave de API expiró.");
  if (!key.scopes.includes(scope)) return apiError(403, "forbidden", `La llave no tiene el permiso ${scope}.`);

  const { allowed } = rateLimit({ key: `apikey:${key.id}`, limit: 300, windowSeconds: 60 });
  if (!allowed) return apiError(429, "rate_limited", "Demasiadas solicitudes con esta llave. Espera un momento.", { "Retry-After": "60" });

  // Fire-and-forget: updateMany condicional (solo si es null o viejo) — una
  // ráfaga de requests escribe una vez, y un fallo aquí nunca tumba la llamada.
  void prisma.apiKey
    .updateMany({
      where: {
        id: key.id,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(Date.now() - LAST_USED_REFRESH_MS) } }],
      },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});

  return { key, user: key.createdBy };
}
