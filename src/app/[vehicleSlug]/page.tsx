import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShowroomApp } from "@/components/showroom/showroom-app";
import { getCatalogDTO } from "@/lib/data/catalog";
import { mockCatalogDTO } from "@/lib/catalog-dto";
import { verifyPreviewToken } from "@/lib/preview-token";

// Deep linking por slug — docs/APP-FLOW.md §3.1: el slug determina QUÉ se
// precarga/activa, pero el usuario siempre pasa por la misma primera vista.
//
// Un vehículo NO publicado responde 404 incluso por URL directa (plan §1.8);
// la única excepción es el token firmado de previsualización del panel.
export const dynamic = "force-dynamic";

// Título/descripción de la preview al compartir; la imagen la pone
// opengraph-image.ts. Solo publicados: un borrador cae al genérico del layout.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ vehicleSlug: string }>;
}): Promise<Metadata> {
  const { vehicleSlug } = await params;
  const vehicle = (await getCatalogDTO()).vehicles.find((v) => v.slug === vehicleSlug);
  if (!vehicle) return {};
  const title = `${vehicle.commercialName} — JAC Showroom Virtual 360°`;
  const description = `Explora el ${vehicle.commercialName} en 360°: colores, interior y especificaciones en el showroom virtual de JAC Motors.`;
  return {
    title,
    description,
    alternates: { canonical: `/${vehicle.slug}` },
    openGraph: { title, description, url: `/${vehicle.slug}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function VehicleDeepLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ vehicleSlug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ vehicleSlug }, { preview }] = await Promise.all([params, searchParams]);

  const previewVehicleId = verifyPreviewToken(preview);
  const catalog = await getCatalogDTO({ previewVehicleId });
  const effective = catalog.vehicles.length > 0 ? catalog : mockCatalogDTO();

  if (!effective.vehicles.some((v) => v.slug === vehicleSlug)) notFound();

  return <ShowroomApp initialVehicleSlug={vehicleSlug} catalog={effective} />;
}
