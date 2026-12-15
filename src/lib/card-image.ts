// Foto del vehículo en la card del catálogo — compartido entre el showroom y
// la vista previa del admin para que ambas se vean idénticas.
import type { CSSProperties } from "react";

/** Rango de escala permitido (espejo del CHECK de la DB). 1 = tamaño base. */
export const CARD_IMAGE_SCALE = { min: 0.5, max: 2, step: 0.05, default: 1 } as const;

/** Vehículo grande recortado por el borde derecho de la card (overflow-hidden).
 * El recorte usa la propiedad CSS `translate` (Tailwind v4); la escala va por
 * `scale` inline para no pisarse con él. */
export const CARD_IMAGE_CLASS =
  "pointer-events-none absolute bottom-1 right-0 h-32 w-auto max-w-none translate-x-[45%] object-contain sm:h-36";

/** Crece desde la base de la imagen: hacia arriba y a los lados. */
export function cardImageStyle(scale: number): CSSProperties {
  return { scale, transformOrigin: "50% 100%" };
}
