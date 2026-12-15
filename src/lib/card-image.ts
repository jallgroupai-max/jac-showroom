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

/** Desplazamiento máximo (espejo del CHECK de la DB), en fracción del tamaño
 * de la imagen. */
export const CARD_IMAGE_OFFSET_MAX = 1;

/** Escala desde la base de la imagen (hacia arriba y a los lados) y desplaza
 * `x`/`y` veces su tamaño. `transform` compone DESPUÉS de `scale`, así el
 * desplazamiento queda en fracción del tamaño YA escalado — lo mismo que mide
 * el arrastre del admin con getBoundingClientRect. */
export function cardImageStyle(scale: number, x = 0, y = 0): CSSProperties {
  return {
    scale,
    transformOrigin: "50% 100%",
    transform: x || y ? `translate(${x * 100}%, ${y * 100}%)` : undefined,
  };
}
