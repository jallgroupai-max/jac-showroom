import { prisma } from "@/lib/prisma";
import { authenticateApiKey, apiError, apiJson } from "@/lib/api-key-auth";
import { queuePositionOf } from "@/lib/admin/job-status";

// Estado de un job de procesamiento 360° (un color). Solo los de vehículos que
// ESTA llave importó: se decide por la bitácora (AuditLog "import-vehicle" con
// apiKeyId = la llave y entityId = el vehículo del job). Cualquier otro caso
// — job inexistente, de otro vehículo o de otra llave — es el mismo 404, para
// no confirmar qué ids existen.
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await authenticateApiKey(request, "VEHICLES_IMPORT");
  if (auth instanceof Response) return auth;

  const { id } = await ctx.params;
  const job = await prisma.uploadJob.findUnique({
    where: { id },
    include: { vehicleColor: { select: { colorSlug: true } } },
  });
  const owned =
    job?.vehicleId &&
    (await prisma.auditLog.findFirst({
      where: { apiKeyId: auth.key.id, action: "import-vehicle", entityType: "Vehicle", entityId: job.vehicleId },
      select: { id: true },
    }));
  if (!job || !owned) return apiError(404, "not_found", "El trabajo no existe.");

  return apiJson({
    id: job.id,
    vehicleId: job.vehicleId,
    color: job.vehicleColor?.colorSlug ?? null,
    status: job.status,
    progress: job.progress,
    errorMessage: job.errorMessage,
    errorKind: job.errorKind,
    attempts: job.attempts,
    queuePosition: await queuePositionOf(job),
  });
}
