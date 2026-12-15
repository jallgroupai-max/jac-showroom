import { authenticateApiKey, apiError } from "@/lib/api-key-auth";
import { base64DecodeStream } from "@/lib/base64-stream";
import { importUpload, partErrorResponse, uploadRateLimited } from "@/lib/api-import";
import { savePart, discardUpload } from "@/lib/admin/vehicle-package/chunked-upload";

// Importación en UN request: el cuerpo es el .zip tal cual (application/zip),
// hasta MAX_PART_BYTES (64 MB — savePart responde 413 al pasarse). Para
// paquetes más grandes: partes (./parts) + ./finalize. `?encoding=base64` si
// un WAF bloquea los bytes binarios del zip (ver src/lib/base64-stream.ts).
// Reusa el almacenamiento por partes del panel: una subida de una sola parte.
export async function POST(request: Request) {
  const auth = await authenticateApiKey(request, "VEHICLES_IMPORT");
  if (auth instanceof Response) return auth;
  const limited = uploadRateLimited(auth);
  if (limited) return limited;

  if (!request.body) return apiError(400, "empty_body", "Falta el cuerpo: envía el .zip del paquete.");
  const base64 = new URL(request.url).searchParams.get("encoding") === "base64";

  const uploadId = crypto.randomUUID();
  try {
    await savePart(uploadId, 0, base64 ? request.body.pipeThrough(base64DecodeStream()) : request.body);
  } catch (error) {
    await discardUpload(uploadId);
    return partErrorResponse(error);
  }
  return importUpload(auth, uploadId, 1);
}
