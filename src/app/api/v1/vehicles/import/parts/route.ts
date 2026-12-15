import { authenticateApiKey, apiError, apiJson } from "@/lib/api-key-auth";
import { base64DecodeStream } from "@/lib/base64-stream";
import { partErrorResponse, uploadRateLimited } from "@/lib/api-import";
import { savePart } from "@/lib/admin/vehicle-package/chunked-upload";

// PUT /api/v1/vehicles/import/parts?uploadId=<uuid>&part=<n>[&encoding=base64]
// Una parte (≤ 64 MB) del .zip; part empieza en 0. Reintentar la parte N la
// sobrescribe. Se cierra con POST ./finalize. uploadId lo elige el cliente
// (UUID v4 propio por paquete).
export async function PUT(request: Request) {
  const auth = await authenticateApiKey(request, "VEHICLES_IMPORT");
  if (auth instanceof Response) return auth;
  const limited = uploadRateLimited(auth);
  if (limited) return limited;

  if (!request.body) return apiError(400, "empty_body", "Falta el cuerpo de la parte.");
  const params = new URL(request.url).searchParams;
  try {
    await savePart(
      params.get("uploadId") ?? "",
      Number(params.get("part")),
      params.get("encoding") === "base64" ? request.body.pipeThrough(base64DecodeStream()) : request.body,
    );
  } catch (error) {
    return partErrorResponse(error);
  }
  return apiJson({ ok: true });
}
