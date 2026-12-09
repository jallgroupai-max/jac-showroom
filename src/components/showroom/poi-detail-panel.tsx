"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { MarkerAnchor, PointOfInterest } from "@/lib/types";
import { poiImageAssetUrl } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

interface PoiDetailPanelProps {
  poi: PointOfInterest;
  onClose: () => void;
  /** Distancia en px desde el borde inferior del viewport hasta el borde
   * inferior de la card — SOLO desktop EXTERIOR. Calculado en
   * showroom-app.tsx como `window.innerHeight - toolbar.getBoundingClientRect().top + 20`,
   * así la card queda siempre a exactamente 20px por encima de la toolbar
   * de puntos de interés, sin importar cuánto mida esa toolbar. */
  desktopBottomOffset?: number;
  /** Posición/tamaño (viewport) del marker de INTERIOR clickeado — SOLO
   * desktop. Con esto seteado la card se ancla justo al lado de ese punto
   * de la panorámica (pedido explícito: "la modal debe abrirse justo sobre
   * el punto de interés") en vez de una posición fija, con flip automático
   * al lado izquierdo si no entra a la derecha. Ignorado en mobile — ahí
   * sigue la hoja fija de siempre (anclar una hoja de ancho completo a un
   * punto de la imagen no tiene sentido de layout). */
  anchorRect?: MarkerAnchor;
}

const DESKTOP_QUERY = "(min-width: 1024px)";
const ANCHOR_GAP = 16;
const ANCHOR_MARGIN = 16;

/**
 * Panel de detalle de un punto de interés — reemplaza al tooltip chico de
 * PointsOfInterest. Mismo componente resuelve tres casos vía props:
 * - Mobile/tablet (<lg): hoja fija anclada abajo, como el formulario "Me
 *   interesa", pero topeada en `top-[45%]` (pedido explícito) en vez de
 *   subir a pantalla completa. Ocupa el 45% inferior de la pantalla (top +
 *   bottom:0 fijan el alto, `h-full` en la card lo hereda) con scroll
 *   propio si el contenido no entra. Mismo layout en AMBOS modos — anclar
 *   una hoja de ancho completo a un punto de la imagen no tiene sentido.
 * - Desktop EXTERIOR (`desktopBottomOffset`): card flotante SOBRE el fondo
 *   del héroe (el vehículo NO se mueve) — pegada abajo a la izquierda, a
 *   20px justo ENCIMA de la toolbar de puntos de interés.
 * - Desktop INTERIOR (`anchorRect`): card anclada al lado del marker
 *   clickeado en la panorámica — medida en un `useLayoutEffect` (se
 *   necesita el tamaño real de la card para centrarla y decidir el flip)
 *   en vez de asumir un ancho/alto fijo.
 */
export function PoiDetailPanel({ poi, onClose, desktopBottomOffset, anchorRect }: PoiDetailPanelProps) {
  // Imagen de la card: 16:9 (imageMobile, o `image` de fallback) arriba en
  // todos los viewports; con cardLayout "side" en DESKTOP pasa a ser el
  // recorte vertical `image` a la izquierda. Sin `image` no hay recorte
  // vertical, así que "side" cae al estilo normal (nunca una imagen horizontal
  // aplastada en una columna angosta).
  const topImage = poi.imageMobile ?? poi.image;
  const side = poi.cardLayout === "side" && !!poi.image;
  const cardRef = useRef<HTMLDivElement>(null);
  const [anchoredPos, setAnchoredPos] = useState<{ left: number; top: number } | null>(null);
  // Cambia al cargar la imagen (alto natural, desconocido al montar) para
  // volver a medir la card anclada.
  const [imageLoads, setImageLoads] = useState(0);

  useLayoutEffect(() => {
    // Envuelta en una función nombrada (no `setAnchoredPos` directo) para
    // seguir el mismo patrón que headerHeight/heroHeight más arriba en
    // showroom-app.tsx — mide el DOM real y recién ahí fija el estado.
    const apply = (pos: { left: number; top: number } | null) => setAnchoredPos(pos);
    if (!anchorRect || !window.matchMedia(DESKTOP_QUERY).matches) {
      apply(null);
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const { width: panelW, height: panelH } = el.getBoundingClientRect();
    const spaceRight = window.innerWidth - (anchorRect.x + anchorRect.width);
    const openLeft = spaceRight < panelW + ANCHOR_GAP + ANCHOR_MARGIN;
    const left = openLeft
      ? Math.max(ANCHOR_MARGIN, anchorRect.x - panelW - ANCHOR_GAP)
      : Math.min(anchorRect.x + anchorRect.width + ANCHOR_GAP, window.innerWidth - panelW - ANCHOR_MARGIN);
    const top = Math.min(
      Math.max(ANCHOR_MARGIN, anchorRect.y + anchorRect.height / 2 - panelH / 2),
      window.innerHeight - panelH - ANCHOR_MARGIN
    );
    apply({ left, top });
  }, [anchorRect, imageLoads]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      style={anchoredPos ?? (desktopBottomOffset != null ? { bottom: desktopBottomOffset } : undefined)}
      className={cn(
        "pointer-events-auto z-30",
        "fixed inset-x-0 top-[45%] bottom-0",
        // En desktop esta caja se estira todo el ancho del héroe (lg:inset-x-0)
        // pero es en su mayoría aire transparente — la posición real la pone
        // el inline style de arriba. Si quedara pointer-events-auto en toda
        // esa franja, tapaba clics sobre la toolbar de puntos de interés que
        // vive más abajo en el mismo héroe (bug reportado: no se podía
        // elegir otro botón con el panel abierto). Solo la card interior
        // (más abajo) vuelve a activar los clics. `lg:top-auto` cancela el
        // `top-[45%]` de mobile: acá el alto lo da el propio contenido.
        anchoredPos
          ? "lg:pointer-events-none lg:inset-auto lg:bg-transparent"
          : "lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-auto lg:bg-transparent lg:pb-4 lg:pl-8"
      )}
    >
      <div
        ref={cardRef}
        className={cn(
          "relative flex h-full w-full flex-col overflow-x-hidden overflow-y-auto rounded-t-3xl bg-white text-left shadow-2xl lg:pointer-events-auto lg:h-auto lg:rounded-3xl",
          // "side" ensancha la card para que el texto respire junto a la imagen.
          side ? "lg:max-w-2xl lg:flex-row" : "lg:max-w-md"
        )}
      >
        <button
          type="button"
          aria-label="Cerrar"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-[#6B7280] shadow-sm backdrop-blur transition-colors hover:bg-[#F4F6F9] hover:text-[#12141A]"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        {topImage && (
          // Borde a borde de la card (pedido explícito): sin padding, alto
          // natural — se ve COMPLETA, sin recorte ni bandas. El padding vive
          // solo en el bloque de texto. En "side" la columna mide w-56 y, en
          // desktop, <picture> cambia al recorte vertical (9:16 → ~400px de
          // alto, acotado por el ancho); el redondeo lo da el overflow de la
          // card. h-full + object-cover solo es red de seguridad si el texto
          // fuera más alto que la imagen. Como el alto se conoce al cargar,
          // onLoad re-dispara el anclaje de interior (que mide la card).
          <div className={cn("shrink-0", side && "lg:max-h-[30rem] lg:w-56 lg:overflow-hidden")}>
            <picture className="contents">
              {side && <source media={DESKTOP_QUERY} srcSet={poiImageAssetUrl(poi.image!)} />}
              <img
                src={poiImageAssetUrl(topImage)}
                alt=""
                aria-hidden
                onLoad={() => setImageLoads((n) => n + 1)}
                className={cn("block h-auto w-full", side && "lg:h-full lg:object-cover")}
              />
            </picture>
          </div>
        )}
        {/* pr-14: el botón cerrar (absolute arriba-derecha) queda sobre este
            bloque cuando no hay imagen arriba, y no debe tapar el título. */}
        <div
          className={cn(
            "shrink-0 p-5 lg:p-6",
            !topImage && "pr-14 lg:pr-14",
            side && "lg:min-w-0 lg:flex-1 lg:shrink lg:pr-14"
          )}
        >
          <p className="text-base font-bold text-[#12141A] lg:text-xl">{poi.title}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280] lg:mt-3 lg:text-sm">{poi.description}</p>
        </div>
      </div>
    </motion.div>
  );
}
