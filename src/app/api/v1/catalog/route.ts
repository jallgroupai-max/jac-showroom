import { prisma } from "@/lib/prisma";
import { authenticateApiKey, apiJson } from "@/lib/api-key-auth";
import { IMPORT_LIMITS, PACKAGE_FORMAT, PACKAGE_VERSION } from "@/lib/admin/vehicle-package/format";

// Catálogos que el manifiesto vehicle.json referencia POR NOMBRE (nunca por id,
// que cambia entre entornos): vehicle.category = slug, featureIcons y
// pointsOfInterest[].icon = key, scenarios[].label = label. Si el paquete cita
// una categoría o un ícono que no está aquí, la importación se rechaza; un
// escenario inexistente solo se omite (viene en `skippedScenarios`).
export async function GET(request: Request) {
  const auth = await authenticateApiKey(request, "CATALOG_READ");
  if (auth instanceof Response) return auth;

  const [categories, icons, scenarios] = await Promise.all([
    prisma.category.findMany({ orderBy: { order: "asc" }, select: { slug: true, name: true } }),
    prisma.hotspotIcon.findMany({ orderBy: [{ group: "asc" }, { order: "asc" }], select: { key: true, label: true, group: true } }),
    prisma.scenario.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { label: true } }),
  ]);

  return apiJson({
    categories,
    icons,
    scenarios,
    package: { format: PACKAGE_FORMAT, version: PACKAGE_VERSION, limits: IMPORT_LIMITS },
  });
}
