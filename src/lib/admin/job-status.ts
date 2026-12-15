import type { UploadJob } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Posición en cola (1 = el siguiente) de un job QUEUED; null en cualquier otro estado.
 * Compartido por el polling del wizard (/api/admin/jobs/[id]) y /api/v1/jobs/{id}. */
export async function queuePositionOf(job: Pick<UploadJob, "status" | "createdAt">): Promise<number | null> {
  if (job.status !== "QUEUED") return null;
  return (await prisma.uploadJob.count({ where: { status: "QUEUED", createdAt: { lt: job.createdAt } } })) + 1;
}
