import { z } from "zod";
import { authenticateApiKey, apiError } from "@/lib/api-key-auth";
import { importUpload } from "@/lib/api-import";
import { MAX_PARTS } from "@/lib/admin/vehicle-package/chunked-upload";

const bodySchema = z.object({
  uploadId: z.string().min(1).max(64),
  /** Cantidad total de partes subidas (0..parts-1). */
  parts: z.number().int().min(1).max(MAX_PARTS),
});

// POST /api/v1/vehicles/import/finalize  { "uploadId": "<uuid>", "parts": N }
// Concatena las partes subidas, importa el paquete y responde 201 con el
// VehicleImportResult. El vehículo queda en DRAFT.
export async function POST(request: Request) {
  const auth = await authenticateApiKey(request, "VEHICLES_IMPORT");
  if (auth instanceof Response) return auth;

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return apiError(400, "invalid_request", `Cuerpo inválido: se espera { "uploadId": "<uuid>", "parts": 1..${MAX_PARTS} }.`);
  }
  return importUpload(auth, body.data.uploadId, body.data.parts);
}
