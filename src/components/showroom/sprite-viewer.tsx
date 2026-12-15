"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Maximize, Minimize, Minus, Plus, RotateCcw, RotateCw, X } from "lucide-react";
import type { MarkerAnchor, PointOfInterest, Quality, SpriteSet } from "@/lib/types";
import { UNAVAILABLE_VEHICLE_IMAGE } from "@/lib/mock-data";
import { FRAME_COUNT, warmDecodedFrames } from "@/lib/sprite-cache";
import { MAX_SCALE, useVehicleViewer } from "@/hooks/use-vehicle-viewer";
import { useSpriteQuality } from "@/hooks/use-sprite-quality";
import { useViewerPreset } from "@/hooks/use-viewer-preset";
import {
  DEFAULT_VIEWER_POSITION,
  viewerLayerProps,
  type ViewerPositions,
} from "@/lib/viewer-position";
import { SceneBackground } from "./scene-background";
import { InteriorPanorama } from "./interior-panorama";
import { cn } from "@/lib/utils";

interface SpriteViewerProps {
  cacheKey: string;
  /** Identidad del VEHÍCULO (slug). Cuando cambia, la transición es un
   * crossfade del vehículo completo (fade out del viejo + fade in del
   * nuevo); el barrido de color queda reservado para cambios de cacheKey
   * con el MISMO vehicleKey (cambio de color/vista del mismo vehículo). */
  vehicleKey?: string;
  spriteSets: SpriteSet[];
  /** Panorámica 360° del INTERIOR (equirectangular). Con esto seteado, el
   * fondo de escena y el vehículo se RETIRAN y en su lugar el visor
   * panorámico (Photo Sphere Viewer) ocupa el espacio del fondo. */
  panoramaUrl?: string;
  /** Vista inicial del panorama (ver InteriorPanorama). */
  panoramaStart?: { x?: number; y?: number; zoom?: number };
  /** Cierra la vista interior (botón "Cerrar" flotante, solo desktop). */
  onClosePanorama?: () => void;
  /** Puntos de interés de INTERIOR (con `panoramaPosition`) a dibujar como
   * íconos flotantes sobre la panorámica — ver InteriorPanorama. Ignorados
   * cuando no hay `panoramaUrl`. */
  interiorPoints?: PointOfInterest[];
  activePoiId?: string | null;
  onSelectPoi?: (id: string, anchor: MarkerAnchor) => void;
  /** Alternativa a `backgroundColor` — foto de escena. */
  backgroundUrl?: string;
  /** Alternativa a `backgroundUrl` — fondo de color sólido. */
  backgroundColor?: string;
  className?: string;
  /** El Header flota fijo/transparente sobre este mismo espacio en ese modo
   * (showroom-app.tsx) — el pod de girar/zoom baja un poco para no quedar
   * debajo de sus botones (solo aplica desde `lg:`, ver más abajo). */
  isFullscreen?: boolean;
  /** Alterna "pantalla completa" (maximiza el héroe ocultando el header y,
   * en mobile, también los controles/CTA — ver showroom-app.tsx). Con esto
   * seteado se agrega un botón dedicado: en el pod de girar/zoom para la
   * vista exterior, y junto a "Cerrar" para el panorama interior — visible
   * en DESKTOP (vía el botón del header, no acá) y en MOBILE/TABLET en
   * horizontal (donde el header no tiene ese botón). */
  onToggleFullscreen?: () => void;
  /** false mientras el selector de catálogo está abierto — oculta el pod de
   * girar/zoom, que no tiene sentido mostrar sobre esa pantalla. */
  showControls?: boolean;
  /** Se dispara UNA sola vez, la primera vez que el usuario rota el vehículo
   * (drag, botones de girar o flechas) — usado por el hint de "360°". */
  onFirstRotate?: () => void;
  /** Frame (1..36) al que girar automáticamente al abrir un punto de interés
   * (showroom-app.tsx) — muestra el vehículo desde el ángulo relevante.
   * Cualquier gesto manual de rotación lo cancela. */
  targetFrame?: number;
  /** Zoom del punto de interés activo (exterior): al TERMINAR de girar a
   * `targetFrame`, la capa del vehículo (no el fondo ni los controles) se
   * acerca hacia el foco; vuelve a escala 1 al girar de nuevo, al cambiar de
   * punto o al cerrarlo. */
  targetZoom?: PointOfInterest["zoom"];
  /** Encuadre guardado del 360° exterior por preset de pantalla (panel).
   * Mobile/tablet vertical: el preset que elige useViewerPreset. Escritorio:
   * el de ancho más cercano, resuelto por media queries. Sin fila para el
   * preset del dispositivo (o sin esta prop) = encuadre por defecto de siempre. */
  viewerPositions?: ViewerPositions;
  /** Calidad de los frames que se están mostrando (null en interior/panorama). */
  onQualityChange?: (quality: Quality | null) => void;
  /** Pantalla de carga del vehículo: con esto seteado el vehículo se OCULTA
   * y en su lugar (centrado donde se dibuja) se muestra este contenido. El
   * fondo de escena y el resto de la interfaz siguen visibles. */
  loading?: ReactNode;
}

/** Línea de contacto de las ruedas de UN frame: y = a + b·u (fracciones del
 * alto y del ancho del frame), más la proporción alto/ancho del frame. */
type FloorContact = { a: number; b: number; cMin: number; cMax: number; aspect: number };

const floorCache = new Map<string, Promise<(FloorContact | null)[]>>();

/** Mide la línea de contacto de un frame: en el tercio izquierdo y en el
 * derecho de la silueta opaca busca la fila más baja con píxeles opacos (la
 * rueda de cada lado) y traza la recta entre ambos puntos. En vista 3/4 las
 * ruedas delanteras y traseras apoyan a alturas distintas: un espejo
 * horizontal plano solo pegaría una de ellas. */
function measureFrameContact(url: string): Promise<FloorContact | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const w = 300;
        const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        // >= 250: llanta/carrocería (alfa 255). La sombra horneada bajo el carro
        // nunca pasa de ~240 — con un umbral menor se tomaba la sombra como
        // piso y el reflejo quedaba despegado de las ruedas.
        const opaque = (x: number, y: number) => data[(y * w + x) * 4 + 3] >= 250;
        let xMin = w;
        let xMax = -1;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            if (opaque(x, y)) {
              if (x < xMin) xMin = x;
              if (x > xMax) xMax = x;
            }
        if (xMax <= xMin) return resolve(null);
        const zone = Math.max(2, Math.round((xMax - xMin) * 0.35));
        const lowest = (x0: number, x1: number) => {
          for (let y = h - 1; y >= 0; y--) {
            let n = 0;
            let sum = 0;
            for (let x = x0; x <= x1; x++)
              if (opaque(x, y)) {
                n++;
                sum += x;
              }
            if (n >= 2) return { u: sum / n / w, c: (y + 1) / h };
          }
          return null;
        };
        const left = lowest(xMin, xMin + zone);
        const right = lowest(xMax - zone, xMax);
        if (!left || !right) return resolve(null);
        const du = right.u - left.u;
        const b = Math.abs(du) > 0.02 ? (right.c - left.c) / du : 0;
        const a = b === 0 ? Math.max(left.c, right.c) : left.c - b * left.u;
        resolve({
          a,
          b,
          cMin: Math.min(left.c, right.c),
          cMax: Math.max(left.c, right.c),
          aspect: img.naturalHeight / img.naturalWidth,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Contactos de los 36 frames de un set (una vez por set y sesión). */
function measureSetContacts(set: SpriteSet): Promise<(FloorContact | null)[]> {
  const key = set.frameUrl(1);
  let p = floorCache.get(key);
  if (!p) {
    p = (async () => {
      const out: (FloorContact | null)[] = [];
      for (let n = 1; n <= FRAME_COUNT; n++) out.push(await measureFrameContact(set.frameUrl(n)));
      return out;
    })();
    floorCache.set(key, p);
  }
  return p;
}

/** Espejo del frame sobre su línea de contacto: (x, y) → (x, 2·c(x) − y).
 * Con origen arriba-izquierda: scaleY(-1), luego skewY (pendiente 2b en
 * unidades del frame) y translateY(2a). */
function reflectionTransform(c: FloorContact): string {
  const skew = Math.atan(2 * c.b * c.aspect);
  return `translateY(${2 * c.a * 100}%) skewY(${skew}rad) scaleY(-1)`;
}

const ROTATE_STEP = 3; // frames por clic (~30°) en los botones manuales

type FrameBox = { w: number; h: number; aspect: number };

/**
 * Transform (scale + traslación en % de la caja) que acerca `zoom.scale` veces
 * manteniendo FIJO en pantalla el foco del destacado. Equivale a
 * `transform-origin` en el foco, pero con origen centrado para que framer
 * pueda animar de un foco a otro sin saltos.
 *
 * El foco viene normalizado sobre el FOTOGRAMA, pero la caja del sprite puede
 * ser más grande que la imagen (object-contain deja bandas arriba/abajo o a
 * los lados según el viewport) — por eso se corrige con la proporción real.
 */
function zoomTransform(zoom: NonNullable<PointOfInterest["zoom"]>, box: FrameBox | null) {
  let fx = zoom.x;
  let fy = zoom.y;
  if (box && box.aspect > 0 && box.w > 0 && box.h > 0) {
    if (box.w / box.h > box.aspect) {
      const contentW = box.h * box.aspect;
      fx = ((box.w - contentW) / 2 + zoom.x * contentW) / box.w;
    } else {
      const contentH = box.w / box.aspect;
      fy = ((box.h - contentH) / 2 + zoom.y * contentH) / box.h;
    }
  }
  const k = (1 - zoom.scale) * 100;
  return { scale: zoom.scale, x: `${(fx - 0.5) * k}%`, y: `${(fy - 0.5) * k}%` };
}

/**
 * Núcleo del visualizador 360°: compone la Escena (fondo, capa separada) +
 * el sprite del vehículo (fondo transparente) encima, con rotación por
 * drag/teclado sobre el set de 36 frames de la mejor calidad ya cargada, más
 * zoom/pan (rueda, pellizco, doble clic o los botones +/-) — ver
 * docs/TRD.md §4.1-§4.5 y use-vehicle-viewer.ts. El toolbar de puntos de
 * interés y el hint de "360°" viven en showroom-app.tsx, agrupados con
 * VisualizerControls. En mobile/tablet (`<lg`) solo se muestran los
 * botones de girar, abajo a la derecha de la imagen (sin zoom); desde
 * `lg:` se agrega el zoom y el pod se centra arriba del héroe.
 */
export function SpriteViewer({
  cacheKey,
  vehicleKey,
  spriteSets,
  panoramaUrl,
  panoramaStart,
  onClosePanorama,
  interiorPoints,
  activePoiId,
  onSelectPoi,
  backgroundUrl,
  backgroundColor,
  className,
  isFullscreen,
  onToggleFullscreen,
  showControls = true,
  onFirstRotate,
  targetFrame,
  targetZoom,
  viewerPositions,
  onQualityChange,
  loading,
}: SpriteViewerProps) {
  // Barrido de cambio de color en TRES fases: "preload" (esperar el frame
  // visible del set nuevo — nunca barrer hacia una imagen a medio bajar),
  // "sweep" (el color nuevo barre de izquierda a derecha sobre la capa
  // anterior, que queda SÓLIDA debajo) y "fade" (con el color nuevo ya
  // mostrado por completo, la capa saliente se desvanece con un fade de
  // opacidad — nada desaparece de golpe). Mientras la transición exista
  // (wipe !== null) la ROTACIÓN queda bloqueada — drag, botones y flechas —
  // y se libera recién cuando el fade final desmonta la capa saliente.
  const [wipe, setWipe] = useState<{ fromSet: SpriteSet; phase: "preload" | "sweep" | "fade" } | null>(null);

  const {
    frame,
    scale,
    offset,
    isDragging,
    isZoomed,
    isAutoRotating,
    containerRef,
    rotateBy,
    goToFrame,
    zoomIn,
    zoomOut,
    pointerHandlers,
    keyboardHandlers,
  } = useVehicleViewer(1, wipe !== null);
  const { bestQuality } = useSpriteQuality(cacheKey, spriteSets);

  // `targetZoom` en las deps: pasar de un punto SIN zoom a otro CON zoom en el
  // mismo fotograma no cambia `targetFrame`, y sin re-disparar goToFrame no
  // habría "llegada" que active el zoom (el giro de 0 pasos cuesta 1 tick).
  useEffect(() => {
    if (targetFrame != null) goToFrame(targetFrame);
  }, [targetFrame, targetZoom, goToFrame]);

  // Zoom del destacado. `zoomedAt` = frame en el que se activó: el zoom vale
  // SOLO mientras el vehículo siga en él, así cualquier giro (drag, botones,
  // flechas, otro destacado) lo retira sin cablear cada gesto. Se activa al
  // terminar el giro automático hacia `targetFrame` (nunca por pasar de largo
  // por ese frame girando a mano).
  const [zoomedAt, setZoomedAt] = useState<number | null>(null);
  // Ajuste de estado durante el render (no en efectos): ver
  // react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [wasAutoRotating, setWasAutoRotating] = useState(false);
  if (isAutoRotating !== wasAutoRotating) {
    setWasAutoRotating(isAutoRotating);
    if (!isAutoRotating && targetZoom && targetFrame != null && frame === targetFrame) {
      setZoomedAt(frame);
    }
  }
  // Sin esto, al volver a ESE frame girando a mano el zoom reaparecería.
  if (zoomedAt != null && (frame !== zoomedAt || !targetZoom || wipe)) setZoomedAt(null);
  const zoomActive = targetZoom != null && zoomedAt === frame && wipe === null;

  // Caja (y proporción real) del fotograma, para ubicar el foco — ver zoomTransform.
  const spriteRef = useRef<HTMLDivElement>(null);
  const [frameBox, setFrameBox] = useState<FrameBox | null>(null);
  useEffect(() => {
    const el = spriteRef.current;
    if (!el || !targetZoom) return;
    const measure = () => {
      const img = el.querySelector("img");
      const aspect = img && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 0;
      const next = { w: el.clientWidth, h: el.clientHeight, aspect };
      setFrameBox((prev) =>
        prev && prev.w === next.w && prev.h === next.h && prev.aspect === next.aspect ? prev : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // `zoomedAt`: re-mide al llegar (los frames ya cargaron y la proporción es fiable).
  }, [targetZoom, wipe, zoomedAt, panoramaUrl]);
  const zoomStyle = targetZoom && zoomActive ? zoomTransform(targetZoom, frameBox) : { scale: 1, x: "0%", y: "0%" };

  // Vehículo sin modelo 360° ({modelo}/{color}/{quality} inexistente):
  // sin sets no hay nada que rotar — silueta compartida + aviso.
  const unavailable = spriteSets.length === 0;

  // Encuadre: el de ESTE preset de pantalla o, si no hay fila, el default del
  // código (nunca el de otro preset). Mobile lo elige el hook; escritorio va
  // por media queries dentro de viewerLayerProps. La silueta de "no
  // disponible" conserva siempre los defaults.
  const preset = useViewerPreset();
  const mobilePosition =
    (!unavailable && preset ? viewerPositions?.[preset] : undefined) ?? DEFAULT_VIEWER_POSITION;
  const layer = viewerLayerProps(mobilePosition, unavailable ? undefined : viewerPositions);

  // El frame arranca en 1: el primer cambio (por drag, botones o teclado)
  // cuenta como "el usuario ya rotó" y se notifica una única vez.
  const firstRotateNotified = useRef(false);
  useEffect(() => {
    if (frame === 1 || firstRotateNotified.current) return;
    firstRotateNotified.current = true;
    onFirstRotate?.();
  }, [frame, onFirstRotate]);

  const activeSet = useMemo(() => {
    if (!bestQuality) return null;
    return spriteSets.find((s) => s.quality === bestQuality) ?? null;
  }, [bestQuality, spriteSets]);
  const frameUrl = activeSet ? activeSet.frameUrl(frame) : null;

  // Líneas de contacto de las ruedas de los 36 frames del set activo, para
  // el reflejo del piso (ver measureSetContacts).
  const [contacts, setContacts] = useState<{ key: string; list: (FloorContact | null)[] } | null>(null);
  useEffect(() => {
    if (!activeSet) return;
    let cancelled = false;
    const key = activeSet.frameUrl(1);
    measureSetContacts(activeSet).then((list) => {
      if (!cancelled) setContacts({ key, list });
    });
    return () => {
      cancelled = true;
    };
  }, [activeSet]);
  const contact =
    activeSet && contacts && contacts.key === activeSet.frameUrl(1) ? (contacts.list[frame - 1] ?? null) : null;

  const shownQuality = panoramaUrl ? null : (activeSet?.quality ?? null);
  useEffect(() => {
    onQualityChange?.(shownQuality);
  }, [shownQuality, onQualityChange]);

  // Pre-decodifica y mantiene vivos los frames del set activo (ver
  // warmDecodedFrames): sin esto, girar re-decodificaba cada frame en el
  // hilo principal — el 360 se sentía pegado y daba saltos al recuperarse.
  useEffect(() => {
    if (activeSet) warmDecodedFrames(`${cacheKey}:${activeSet.quality}`, activeSet);
  }, [activeSet, cacheKey]);

  const prevKeyRef = useRef(cacheKey);
  const prevVehicleRef = useRef(vehicleKey);
  const lastSetRef = useRef<SpriteSet | null>(null);

  useEffect(() => {
    const vehicleChanged = prevVehicleRef.current !== vehicleKey;
    prevVehicleRef.current = vehicleKey;
    if (prevKeyRef.current === cacheKey) return;
    prevKeyRef.current = cacheKey;
    if (vehicleChanged || panoramaUrl) {
      // Cambio de VEHÍCULO: la transición es el crossfade del AnimatePresence
      // de abajo, no el barrido de color — se cancela cualquier barrido en
      // curso para no barrer entre vehículos distintos. Con panorama
      // (Interior) tampoco hay barrido: sin frames que esperar, quedaría
      // colgado en "preload" y dejaría la rotación bloqueada para siempre.
      setWipe(null);
      return;
    }
    if (lastSetRef.current) setWipe({ fromSet: lastSetRef.current, phase: "preload" });
  }, [cacheKey, vehicleKey, panoramaUrl]);

  // Declarado DESPUÉS del efecto de arriba a propósito: ambos corren tras el
  // mismo render y aquel necesita leer todavía el set del render anterior.
  useEffect(() => {
    if (activeSet) lastSetRef.current = activeSet;
  }, [activeSet]);

  useEffect(() => {
    if (!wipe || wipe.phase !== "preload" || !frameUrl) return;
    let cancelled = false;
    const img = new window.Image();
    const done = () => {
      if (!cancelled) setWipe((w) => (w && w.phase === "preload" ? { ...w, phase: "sweep" } : w));
    };
    // Barrer recién con el frame DECODIFICADO — nunca hacia una imagen que
    // todavía se está decodificando (eso era el tirón del cambio de color).
    img.onload = () => img.decode().then(done, done);
    img.onerror = done;
    img.src = frameUrl;
    return () => {
      cancelled = true;
    };
  }, [wipe, frameUrl]);

  // Vista INTERIOR 360°: el visor panorámico ocupa EXACTAMENTE el mismo
  // espacio que el fondo de escena, y fondo + vehículo se RETIRAN mientras
  // esté activo. Va FUERA del contenedor de gestos del sprite: Photo Sphere
  // Viewer maneja sus propios drag/zoom y los handlers del 360 exterior
  // interferirían (la rueda haría zoom por transform sobre el visor).
  if (panoramaUrl) {
    return (
      <div className={cn("relative h-full w-full", className)}>
        {/* Ancho SIEMPRE al 100% (sin espacios a los lados). Alto: 100% del
            héroe en MOBILE (los controles van en flujo normal debajo, no se
            superponen); en DESKTOP se recorta un 25% desde abajo para no
            quedar debajo de los controles flotantes (lg:absolute). */}
        <div className="absolute inset-x-0 top-0 bottom-0 overflow-hidden lg:bottom-[25%]">
          <InteriorPanorama
            imageUrl={panoramaUrl}
            points={interiorPoints ?? []}
            activeId={activePoiId ?? null}
            onSelectPoint={onSelectPoi ?? (() => {})}
            startX={panoramaStart?.x}
            startY={panoramaStart?.y}
            startZoom={panoramaStart?.zoom}
          />
        </div>

        {/* "Cerrar" flotante — pastilla negra como el resto de los CTA, con
            la X a la IZQUIERDA del texto. Semitransparente en reposo y
            opaca al pasar el mouse. Vuelve a la vista Exterior. Visible en
            DESKTOP y en MOBILE/TABLET horizontal (ahí no hay otra forma de
            salir del panorama si los controles quedan ocultos por
            "pantalla completa" — ver showroom-app.tsx). */}
        {onClosePanorama && (
          <button
            type="button"
            onClick={onClosePanorama}
            className="absolute left-1/2 top-6 z-20 hidden -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-[#111318] px-5 py-2.5 text-sm font-semibold text-white opacity-50 shadow-lg transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none max-lg:landscape:flex lg:flex"
          >
            <X className="h-4 w-4" /> Cerrar
          </button>
        )}

        {/* "Pantalla completa" — mismo estilo/reglas de visibilidad que
            Cerrar, del lado derecho. En desktop el botón real vive en el
            Header (ver header.tsx); acá solo hace falta en mobile/tablet
            horizontal, donde el header no tiene ese botón. */}
        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
            title={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
            className="absolute right-4 top-6 z-20 hidden h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#111318] text-white opacity-50 shadow-lg transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none max-lg:landscape:flex"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Rotar y hacer zoom sobre el vehículo. Arrastra para rotar, usa la rueda del mouse o pellizca para acercar, y arrastra con zoom aplicado para desplazar la vista."
      aria-valuemin={1}
      aria-valuemax={36}
      aria-valuenow={frame}
      tabIndex={0}
      className={cn(
        "relative h-full w-full touch-none select-none outline-none",
        isDragging ? "cursor-grabbing" : "cursor-grab",
        className
      )}
      {...pointerHandlers}
      {...keyboardHandlers}
    >
      <motion.div
        className="absolute inset-0"
        animate={{ scale, x: offset.x, y: offset.y }}
        transition={{ type: "spring", stiffness: 300, damping: 30, mass: 0.5 }}
      >
        <SceneBackground imageUrl={backgroundUrl} color={backgroundColor} />

        {/* Cambio de VEHÍCULO = crossfade: la capa del vehículo saliente
            (congelada en su último frame) se desvanece mientras la del nuevo
            aparece — el fondo de escena NO participa del fade, solo el
            vehículo (o la silueta de "no disponible").
            Línea de piso: en mobile el vehículo se apoya casi en el borde
            inferior del héroe (default 3%); en desktop queda un 10% por
            encima para no pegarse a los controles flotantes de abajo (a la
            par del fondo en scene-background.tsx). Ambos configurables por
            vehículo y preset desde el panel — ver viewer-position.ts. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={vehicleKey ?? "vehicle"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
            className={cn("absolute inset-x-0 top-0 flex items-end justify-center", layer.floor.className)}
            style={layer.floor.style}
          >
          {/* En mobile el vehículo se AGRANDA con un scale (origen abajo,
              apoyado en la línea de piso) y se desplaza en horizontal: en
              pantallas angostas el frame ya toca el 100% del ancho y
              aumentar solo la altura no lo hacía más grande — el scale sí,
              a costa de un leve recorte lateral que el héroe
              (overflow-hidden) absorbe. En desktop, sin fila guardada, queda 1:1
              sin transform.
              Va en un div PROPIO (no en las capas motion.img del barrido):
              framer-motion pisa el transform de los elementos que anima. */}
          <AnimatePresence>
            {loading && (
              <motion.div
                key="vehicle-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                // Misma caja que el sprite (h-[70%] / lg:h-full, apoyado en
                // la línea de piso): el indicador queda en el centro del
                // vehículo.
                className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex h-[70%] items-center justify-center lg:h-full"
              >
                {loading}
              </motion.div>
            )}
          </AnimatePresence>
          <div
            className={cn(
              "flex h-full w-full items-end justify-center transition-opacity duration-300",
              loading && "opacity-0",
              layer.inner.className
            )}
            style={layer.inner.style}
          >
          {unavailable ? (
            <div className="relative flex h-[70%] max-w-[100%] translate-y-[6%] items-center justify-center lg:h-full lg:max-w-[82%]">
              {/* eslint-disable-next-line @next/next/no-img-element -- silueta compartida servida directo */}
              <img
                src={UNAVAILABLE_VEHICLE_IMAGE}
                alt=""
                aria-hidden
                draggable={false}
                className="pointer-events-none h-[62.5%] w-auto max-w-full object-contain"
              />
              <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xl font-extrabold uppercase tracking-widest text-white sm:text-2xl">
                Vehículo no disponible
              </p>
            </div>
          ) : activeSet && frameUrl ? (
            wipe ? (
              <>
                {/* Capa saliente (color anterior): SÓLIDA mientras el barrido
                    la cubre, congelada en el frame vigente (la rotación queda
                    bloqueada durante toda la transición). Al terminar el
                    barrido, con el color nuevo ya mostrado por completo, se
                    desvanece con un fade de opacidad y recién al completarlo
                    se desmonta todo — ahí se libera la rotación. */}
                <motion.img
                  src={wipe.fromSet.frameUrl(frame)}
                  alt="Vista del vehículo"
                  draggable={false}
                  initial={false}
                  animate={{ opacity: wipe.phase === "fade" ? 0 : 1 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  onAnimationComplete={() => {
                    if (wipe.phase === "fade") setWipe(null);
                  }}
                  className="sprite-edge-fade pointer-events-none h-[70%] max-w-[100%] object-contain drop-shadow-2xl lg:h-full lg:max-w-[82%]"
                />
                {/* El color nuevo entra con barrido + fade 0 -> 1 sobre la
                    capa saliente: la zona ya barrida se va solidificando
                    mientras el resto conserva el color anterior intacto. */}
                <motion.img
                  key={cacheKey}
                  src={frameUrl}
                  alt=""
                  aria-hidden
                  draggable={false}
                  initial={{ "--wipe-x": "100%", opacity: 0 }}
                  animate={
                    wipe.phase === "preload"
                      ? { "--wipe-x": "100%", opacity: 0 }
                      : { "--wipe-x": "0%", opacity: 1 }
                  }
                  transition={{ duration: 0.85, ease: "easeInOut" }}
                  onAnimationComplete={() => {
                    if (wipe.phase === "sweep") setWipe((w) => (w ? { ...w, phase: "fade" } : w));
                  }}
                  className="sprite-wipe pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-[70%] max-w-[100%] object-contain drop-shadow-2xl lg:h-full lg:max-w-[82%]"
                />
              </>
            ) : (
              // Sin transición en curso: los 36 frames del set activo viven
              // APILADOS en el DOM y girar solo alterna cuál es visible —
              // swapear el src de un único <img> obligaba al navegador a
              // re-decodificar la imagen en cada frame, y ese lag hacía que
              // el 360 se sintiera pegado y luego saltara varios frames de
              // golpe al ponerse al día.
              // El zoom del destacado va en ESTE div (la capa del vehículo: ni
              // fondo ni controles) y compone con lo demás por anidación: el
              // encuadre/boost mobile lo aplica el div padre (`layer.inner`) y
              // la máscara `sprite-edge-fade` escala junto con el sprite.
              <>
              {/* Reflejo en piso pulido: el MISMO frame invertido, en espejo
                  sobre la línea de contacto de las ruedas (no el borde de la
                  imagen: los frames traen margen transparente debajo). Va
                  como hermano del sprite — dentro, la máscara de bordes del
                  sprite lo recortaría. Se retira con el zoom de destacado. */}
              {contact && !zoomActive && (
                <div
                  aria-hidden
                  className={cn(
                    "vehicle-reflection pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2",
                    layer.sprite.className.replace("sprite-edge-fade", "")
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- frame 360 servido directo */}
                  <img
                    src={activeSet.frameUrl(frame)}
                    alt=""
                    draggable={false}
                    className="h-full w-auto max-w-full object-contain"
                    style={{
                      transformOrigin: "0 0",
                      transform: reflectionTransform(contact),
                      // En coordenadas del frame (antes del espejo): visible
                      // desde la línea de contacto hacia arriba, desvanecido a
                      // un 30% del alto; lo de debajo (sombra) se descarta.
                      maskImage: `linear-gradient(to bottom, transparent ${(contact.cMin - 0.3) * 100}%, #000 ${contact.cMin * 100}%, #000 ${contact.cMax * 100}%, transparent ${(contact.cMax + 0.005) * 100}%)`,
                    }}
                  />
                </div>
              )}
              <motion.div
                ref={spriteRef}
                initial={false}
                animate={zoomStyle}
                transition={{ duration: 0.6, ease: "easeInOut" }}
                className={cn("pointer-events-none relative drop-shadow-2xl", layer.sprite.className)}
              >
                {Array.from({ length: FRAME_COUNT }, (_, i) => i + 1).map((n) => (
                  // eslint-disable-next-line @next/next/no-img-element -- secuencia de frames servida directo, no encaja con next/image
                  <img
                    key={n}
                    src={activeSet.frameUrl(n)}
                    alt={n === frame ? "Vista del vehículo" : ""}
                    aria-hidden={n !== frame}
                    draggable={false}
                    className={cn(
                      // El frame 1 fluye normal y le da su tamaño al
                      // contenedor; el resto se apila encima ocupándolo por
                      // completo (todos los frames de un set comparten
                      // dimensiones).
                      n === 1
                        ? "h-full w-auto max-w-full object-contain"
                        : "absolute inset-0 h-full w-full object-contain",
                      n !== frame && "invisible"
                    )}
                  />
                ))}
              </motion.div>
              </>
            )
          ) : (
            <div className="h-16 w-16 animate-pulse rounded-full bg-white/40" aria-hidden />
          )}
          </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {showControls && !unavailable && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className={cn(
              "absolute bottom-3 right-3 z-10 flex flex-col items-end gap-2 transition-[top] duration-300 ease-in-out lg:bottom-auto lg:right-auto lg:inset-x-0 lg:mx-auto lg:w-full lg:max-w-6xl",
              isFullscreen ? "lg:top-20" : "lg:top-4"
            )}
          >
            <div className="flex gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  rotateBy(-ROTATE_STEP);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                disabled={wipe !== null}
                aria-label="Girar a la izquierda"
                title="Girar a la izquierda"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#12141A] shadow-md backdrop-blur transition-all hover:scale-105 hover:bg-[#111318] hover:text-white focus-visible:bg-[#111318] focus-visible:text-white focus-visible:outline-none disabled:opacity-40 disabled:hover:scale-100 disabled:hover:bg-white/90 disabled:hover:text-[#12141A]"
              >
                <RotateCcw className="h-4 w-4 -rotate-12" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  rotateBy(ROTATE_STEP);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                disabled={wipe !== null}
                aria-label="Girar a la derecha"
                title="Girar a la derecha"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#12141A] shadow-md backdrop-blur transition-all hover:scale-105 hover:bg-[#111318] hover:text-white focus-visible:bg-[#111318] focus-visible:text-white focus-visible:outline-none disabled:opacity-40 disabled:hover:scale-100 disabled:hover:bg-white/90 disabled:hover:text-[#12141A]"
              >
                <RotateCw className="h-4 w-4 rotate-12" />
              </button>
            </div>

            <div className="hidden gap-2 lg:flex">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  zoomIn();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                disabled={scale >= MAX_SCALE}
                aria-label="Acercar"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#12141A] shadow-md backdrop-blur transition-all hover:scale-105 hover:bg-[#111318] hover:text-white focus-visible:bg-[#111318] focus-visible:text-white focus-visible:outline-none disabled:opacity-40 disabled:hover:scale-100 disabled:hover:bg-white/90 disabled:hover:text-[#12141A]"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  zoomOut();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                disabled={!isZoomed}
                aria-label="Alejar"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#12141A] shadow-md backdrop-blur transition-all hover:scale-105 hover:bg-[#111318] hover:text-white focus-visible:bg-[#111318] focus-visible:text-white focus-visible:outline-none disabled:opacity-40 disabled:hover:scale-100 disabled:hover:bg-white/90 disabled:hover:text-[#12141A]"
              >
                <Minus className="h-4 w-4" />
              </button>
            </div>

            {/* "Pantalla completa" — SOLO mobile/tablet horizontal: en
                desktop el botón real vive en el Header (ver header.tsx); en
                mobile portrait no aplica (pedido explícito: solo desktop u
                horizontal). Mismo estilo que el resto del pod. */}
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFullscreen();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
                title={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
                className="hidden h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#12141A] shadow-md backdrop-blur transition-all hover:scale-105 hover:bg-[#111318] hover:text-white focus-visible:bg-[#111318] focus-visible:text-white focus-visible:outline-none max-lg:landscape:flex"
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
