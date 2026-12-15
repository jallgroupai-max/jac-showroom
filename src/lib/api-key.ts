import { createHash, randomBytes } from "node:crypto";

// Llaves de API (integraciones, p. ej. un agente de IA que importa vehículos).
// Módulo PURO — solo node:crypto, sin imports del proyecto — para que lo cargue
// tal cual scripts/check-api-key.mjs. Contrato en el modelo ApiKey del schema.
//
// Token: `jsk_<keyPrefix>_<secreto>`. keyPrefix (8 hex) es lo único que la UI
// vuelve a mostrar; el secreto (32 bytes → 43 chars base64url) tiene entropía
// de sobra, por eso se guarda un SHA-256 directo y no un KDF lento.

export const TOKEN_PATTERN = /^jsk_[0-9a-f]{8}_[A-Za-z0-9_-]{43}$/;

/** lastUsedAt se refresca solo si es null o más viejo que esto (evita un UPDATE por request). */
export const LAST_USED_REFRESH_MS = 5 * 60_000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Token nuevo + lo que se guarda en la DB. `token` se muestra UNA vez y no se persiste ni se loguea. */
export function generateToken(): { token: string; keyPrefix: string; tokenHash: string } {
  const keyPrefix = randomBytes(4).toString("hex");
  const token = `jsk_${keyPrefix}_${randomBytes(32).toString("base64url")}`;
  return { token, keyPrefix, tokenHash: hashToken(token) };
}

/** Token de un header `Authorization: Bearer <token>`, o null si falta o no tiene la forma exacta. */
export function parseBearerToken(header: string | null): string | null {
  const match = /^Bearer ([^\s]+)$/i.exec(header?.trim() ?? "");
  return match && TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}
