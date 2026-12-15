import { apiError, apiJson, type ApiKeyContext } from "@/lib/api-key-auth";
import { rateLimit } from "@/lib/rate-limit";
import { importVehiclePackage } from "@/lib/admin/vehicle-package/import";
import { assembleParts, discardUpload, PartError } from "@/lib/admin/vehicle-package/chunked-upload";

// Piezas compartidas por los endpoints de importación de /api/v1: el mismo
// flujo del panel (assembleParts → importVehiclePackage → discardUpload), pero
// con la llave como actor y errores `{ error: { code, message } }`.

/** Mismo tope que /api/admin/uploads: 600 partes/hora por llave. */
export function uploadRateLimited({ key }: ApiKeyContext): Response | null {
  const { allowed } = rateLimit({ key: `apikey-upload:${key.id}`, limit: 600, windowSeconds: 3600 });
  return allowed ? null : apiError(429, "rate_limited", "Demasiadas subidas con esta llave. Espera unos minutos.", { "Retry-After": "300" });
}

export function partErrorResponse(error: unknown): Response {
  if (error instanceof PartError) return apiError(error.status, error.status === 413 ? "payload_too_large" : "invalid_upload", error.message);
  throw error;
}

/** Ensambla las partes de `uploadId`, importa y limpia. Éxito = 201 con el VehicleImportResult. */
export async function importUpload(ctx: ApiKeyContext, uploadId: string, parts: number): Promise<Response> {
  try {
    const zipPath = await assembleParts(uploadId, parts);
    const result = await importVehiclePackage(ctx.user, zipPath, { apiKeyId: ctx.key.id });
    // ponytail: importVehiclePackage no distingue paquete inválido de fallo
    // interno; ambos salen 422. Separarlos exigiría un `kind` en su resultado.
    return result.ok ? apiJson(result, 201) : apiError(422, "import_failed", result.error);
  } catch (error) {
    return partErrorResponse(error);
  } finally {
    await discardUpload(uploadId);
  }
}
