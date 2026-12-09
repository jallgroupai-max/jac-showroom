import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { getCatalogDTO } from "@/lib/data/catalog";
import { readUpload } from "@/lib/storage";

// Preview al compartir la URL de un vehículo (WhatsApp, Facebook, X, Google…):
// el carro en su frame 3/4 sobre el fondo claro del showroom + logo JAC.
// JPEG y no WebP: varios scrapers (WhatsApp sobre todo) no muestran WebP, y un
// PNG con la transparencia del frame se vería con fondo negro.
// Solo vehículos PUBLICADOS: un borrador no debe filtrarse por la preview.

export const alt = "Vehículo JAC en el showroom virtual 360°";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";
export const dynamic = "force-dynamic";

const BG = "#F4F6F9";

/** Lee un asset por su URL pública: /uploads/* del storage, el resto de public/. */
async function readAsset(url: string): Promise<Buffer | null> {
  if (url.startsWith("/uploads/")) {
    const asset = await readUpload(url.slice("/uploads/".length));
    return asset ? Buffer.from(await new Response(asset.stream).arrayBuffer()) : null;
  }
  if (!url.startsWith("/") || url.includes("..")) return null;
  return readFile(path.join(process.cwd(), "public", url)).catch(() => null);
}

export default async function Image({ params }: { params: Promise<{ vehicleSlug: string }> }) {
  const { vehicleSlug } = await params;
  const catalog = await getCatalogDTO();
  const vehicle = catalog.vehicles.find((v) => v.slug === vehicleSlug);

  // Frame 3/4 en alta (los thumbnails apuntan a /low/); si no hay, el low o la card.
  const thumb = vehicle?.variants[0]?.thumbnailUrl;
  const candidates = [thumb?.replace("/low/", "/high/"), thumb, vehicle?.cardImageUrl].filter(
    (u): u is string => Boolean(u),
  );
  let car: Buffer | null = null;
  for (const url of candidates) {
    car = await readAsset(url);
    if (car) break;
  }

  const layers: OverlayOptions[] = [];
  if (car) {
    // trim() quita el margen transparente del frame: así el carro llena la preview.
    const { data, info } = await sharp(car)
      .trim()
      .resize({ width: 1040, height: 460, fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // La sombra del render viene cortada en recto y queda justo en el borde
    // del recorte. Se desvanecen los lados (12%) y abajo (18%), pero SOLO en
    // píxeles semitransparentes (sombra): la carrocería es opaca y no se toca
    // aunque llegue al borde (pasa con carros sin margen, como elite).
    const { width: w, height: h } = info;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4 + 3;
        if (data[i] >= 160) continue;
        const f = Math.min(1, x / (w * 0.12), (w - 1 - x) / (w * 0.12), (h - 1 - y) / (h * 0.18));
        data[i] = Math.round(data[i] * f);
      }
    }
    const fitted = {
      data: await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(),
      info: { width: w, height: h },
    };
    layers.push({
      input: fitted.data,
      left: Math.round((size.width - fitted.info.width) / 2),
      top: Math.round(130 + (460 - fitted.info.height) / 2),
    });
  }
  const logo = await readAsset("/assets/logo.webp");
  if (logo) layers.push({ input: await sharp(logo).resize({ height: 48 }).toBuffer(), left: 64, top: 52 });

  const jpeg = await sharp({ create: { ...size, channels: 3, background: BG } })
    .composite(layers)
    .jpeg({ quality: 85 })
    .toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=3600" },
  });
}
