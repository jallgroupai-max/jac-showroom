import sharp from "sharp";

// Derivados de la panorámica de interior (plan §1.4): original capada a 8192
// px + variante mobile (≤4096px, límite de textura de GPU móvil). Compartido
// por la subida del wizard (/vehicles/[id]/interior-panorama) y la importación
// de paquetes — un solo lugar para calidad y tamaños.
const MOBILE_MAX_WIDTH = 4096;
const DESKTOP_MAX_WIDTH = 8192;

/** `width` = ancho original (ya validado 2:1). */
export async function deriveInteriorPanorama(buffer: Buffer, width: number) {
  const desktopWidth = Math.min(width, DESKTOP_MAX_WIDTH);
  // Las panorámicas recortadas (ventanas transparentes) se aplanan sobre blanco:
  // el visor 360° ignora el alfa y pinta el RGB oculto, que el encoder WebP
  // rellena con bloques blancos → "cuadritos" en los bordes de las ventanas.
  const desktop = await sharp(buffer).flatten({ background: "#fff" }).resize({ width: desktopWidth }).webp({ quality: 80 }).toBuffer();
  const mobile = await sharp(buffer)
    .flatten({ background: "#fff" })
    .resize({ width: Math.min(width, MOBILE_MAX_WIDTH) })
    .webp({ quality: 78 })
    .toBuffer();
  return { desktop, mobile, desktopWidth, desktopHeight: desktopWidth / 2 };
}
