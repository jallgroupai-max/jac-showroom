"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import useEmblaCarousel from "embla-carousel-react";
import { Ban, Pencil } from "lucide-react";
import type { Scene, Vehicle, ViewMode } from "@/lib/types";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface VisualizerControlsProps {
  vehicle: Vehicle;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  activeVariantId: string;
  onVariantChange: (variantId: string) => void;
  scenes: Scene[];
  /** Fondos personalizados — se eligen desde el modal del lápiz. */
  customScenes: Scene[];
  activeSceneId: Scene["id"];
  onSceneChange: (sceneId: Scene["id"]) => void;
  onChangeVehicle: () => void;
}

// Botones de escena como muestras de color sólido (fiel al Figma) — la foto
// real de la escena solo se aplica al fondo del visualizador, nunca al
// botón: Claro es blanco sólido y Oscuro es negro sólido.
const SCENE_SWATCHES: Record<string, string> = {
  light: "#FFFFFF",
  dark: "#111318",
};

// Azul oscuro del borde/check de la escena activa (mismo tono en mobile y
// desktop).
const ACTIVE_SCENE_BLUE = "#1E3A8A";

// El loop nativo de Embla solo funciona si el contenido "de respaldo" (todas
// las copias salvo la que hace de punto de envoltura) alcanza a cubrir el
// viewport — con pocos colores Embla desactiva el loop en silencio. Se repite
// el set las veces necesarias para garantizar ese margen (mismo criterio que
// el carrusel de vehículos en CatalogPanel).
const MIN_LOOP_SLIDES = 10;

/**
 * Barra inferior del visualizador — recursos/diseño-ux/Home-2.0.0-*.png.
 * En modo Interior, color/escena quedan DESHABILITADOS (no ocultos) — ver
 * docs/APP-FLOW.md §3.5.
 *
 * Selector de color en DESKTOP (≥lg) estático (fiel al Figma): cada color
 * del vehículo se muestra UNA sola vez, en orden fijo — sin carrusel, sin
 * copias y SIN reordenar al seleccionar (las muestras nunca cambian de
 * posición). Las muestras inactivas se ven más chicas y con opacidad mínima,
 * sin fondo propio; la activa hace un pop con keyframes de rebote explícitos
 * (crece de más, rebota, se asienta) y queda a mayor escala que las demás.
 *
 * Selector de color en MOBILE/TABLET (<lg, fiel al Figma mobile): carrusel
 * Embla full-bleed (rompe el ancho del panel hasta los bordes de la
 * PANTALLA) con align center — el color activo queda centrado y con gran
 * zoom, y los vecinos apenas asoman recortados por los bordes; se desliza
 * con el dedo y al asentarse el snap centrado pasa a ser el color activo
 * (también se puede tocar una miniatura lateral para centrarla).
 *
 * En mobile/tablet el orden visual además cambia — Escena primero, después
 * Cambiar vehículo (ancho completo), Exterior/Interior (ancho completo,
 * 50/50) y por último los colores — resuelto con `order-*` responsive; el
 * carrusel mobile y la fila desktop son dos hijos hermanos con el mismo
 * `order`, visibles uno por breakpoint (lg:hidden / hidden lg:flex).
 */
export function VisualizerControls({
  vehicle,
  viewMode,
  onViewModeChange,
  activeVariantId,
  onVariantChange,
  scenes,
  customScenes,
  activeSceneId,
  onSceneChange,
  onChangeVehicle,
}: VisualizerControlsProps) {
  const disabled = viewMode === "interior";
  const [hoveredSceneId, setHoveredSceneId] = useState<string | null>(null);
  // Modal del lápiz (fondos personalizados). Con uno activo, Claro/Oscuro
  // quedan SIN selección — volver a Claro restaura el comportamiento normal.
  const [customSceneModalOpen, setCustomSceneModalOpen] = useState(false);
  const isCustomSceneActive = customScenes.some((s) => s.id === activeSceneId);

  // Solo escenas de imagen (Claro/Oscuro) — las de color sólido ya no
  // existen como opción (se retiró el botón de color personalizado).
  const imageScenes = scenes.filter((s) => !s.color);

  // ——— Carrusel de colores mobile (<lg) ———
  // Infinito (loop): así el color seleccionado siempre puede quedar
  // centrado, incluso siendo el primero o el último de la lista — sin loop
  // esos extremos se quedaban sin vecino de un lado y no centraban bien.
  const variantsCount = vehicle.variants.length;
  const activeVariantIndex = Math.max(0, vehicle.variants.findIndex((v) => v.id === activeVariantId));
  const colorRepeatCount = variantsCount === 0 ? 0 : Math.max(2, Math.ceil(MIN_LOOP_SLIDES / variantsCount));
  const loopVariants = Array.from({ length: colorRepeatCount }, () => vehicle.variants).flat();

  // startIndex capturado UNA sola vez (al montar): si se recalculara con
  // cada selección, embla detectaría el cambio de opciones y se
  // reinicializaría en cada tap de color — cortando en seco la animación de
  // scroll con un salto instantáneo (mismo criterio que CatalogPanel).
  const [initialVariantIndex] = useState(activeVariantIndex);
  const [colorEmblaRef, colorEmblaApi] = useEmblaCarousel({
    loop: true,
    align: "center",
    startIndex: initialVariantIndex,
  });
  // Índice del slide centrado (dentro de loopVariants) — manda sobre el
  // zoom de la miniatura.
  const [centeredVariantIndex, setCenteredVariantIndex] = useState(initialVariantIndex);

  useEffect(() => {
    if (!colorEmblaApi) return;
    // Snap centrado = color activo: al soltar el dedo (o al tocar una
    // miniatura lateral) el color del vehículo cambia al del centro. El
    // índice de Embla cae dentro de loopVariants — se vuelve a la variante
    // real con el módulo del largo original.
    const onSelect = () => {
      const idx = colorEmblaApi.selectedScrollSnap();
      setCenteredVariantIndex(idx);
      const centered = vehicle.variants[idx % variantsCount];
      if (centered && centered.id !== activeVariantId) onVariantChange(centered.id);
    };
    // Cambio de vehículo = otro set de variantes (watchSlides reinicializa):
    // salto instantáneo al color activo del vehículo nuevo, sin animación.
    const onReInit = () => {
      const idx = Math.max(0, vehicle.variants.findIndex((v) => v.id === activeVariantId));
      colorEmblaApi.scrollTo(idx, true);
      setCenteredVariantIndex(idx);
    };
    colorEmblaApi.on("select", onSelect);
    colorEmblaApi.on("reInit", onReInit);
    return () => {
      colorEmblaApi.off("select", onSelect);
      colorEmblaApi.off("reInit", onReInit);
    };
  }, [colorEmblaApi, vehicle, activeVariantId, variantsCount, onVariantChange]);

  // Cambio de variante desde afuera (p. ej. selector desktop tras un resize):
  // el carrusel se re-centra en el color activo, en la copia más cercana a
  // donde esté parado (con loop, saltar siempre a la primera copia daría un
  // recorrido más largo de lo necesario).
  useEffect(() => {
    if (!colorEmblaApi || variantsCount === 0) return;
    const current = colorEmblaApi.selectedScrollSnap();
    if (current % variantsCount === activeVariantIndex) return;
    const nearestIndex = Math.floor(current / variantsCount) * variantsCount + activeVariantIndex;
    colorEmblaApi.scrollTo(nearestIndex);
  }, [colorEmblaApi, activeVariantIndex, variantsCount]);

  // Las muestras de color mantienen SIEMPRE su posición (orden fijo del
  // vehículo, sin reordenar ni desplazar): al seleccionar, solo la muestra
  // activa aumenta su escala.

  return (
    <div className="flex w-full flex-col gap-3 p-4 max-lg:gap-2 max-lg:pb-2 max-lg:pt-2 lg:flex-row lg:items-center lg:gap-4 lg:rounded-[50px] lg:bg-white lg:py-2 lg:px-6 lg:shadow-lg">
      <button
        type="button"
        onClick={onChangeVehicle}
        className="order-2 flex w-full items-center justify-center gap-2 rounded-full border border-black/10 px-4 py-2.5 text-sm font-semibold text-[#12141A] transition-colors hover:bg-[#F4F6F9] lg:order-1 lg:w-auto"
      >
        <span aria-hidden>⇄</span> Cambiar vehículo
      </button>

      <div className="order-3 hidden h-8 w-px bg-black/10 lg:order-2 lg:block" />

      <div className="order-4 flex w-full items-center gap-1 rounded-full bg-[#F4F6F9] p-1 lg:order-3 lg:w-auto">
        {(["exterior", "interior"] as ViewMode[]).map((mode) => {
          // Interior habilitado solo si el vehículo tiene vista interior
          // (sprites 360° o foto única — hoy solo ÉLITE la tiene).
          const interiorAvailable =
            vehicle.interior.sprites.length > 0 || Boolean(vehicle.interior.imageUrl);
          const modeDisabled = mode === "interior" && !interiorAvailable;
          return (
            <button
              key={mode}
              type="button"
              disabled={modeDisabled}
              onClick={() => onViewModeChange(mode)}
              className={cn(
                "flex-1 rounded-full px-4 py-2 text-center text-sm font-semibold capitalize transition-colors lg:flex-none",
                viewMode === mode
                  // Mobile: píldora activa BLANCA con texto negro; el
                  // ring + sombra sutiles la separan del riel gris
                  // (#F4F6F9) donde el blanco solo no alcanza. Desktop
                  // conserva el negro/blanco de siempre.
                  ? "bg-white text-[#111318] shadow-sm ring-1 ring-black/10 lg:bg-[#111318] lg:text-white lg:shadow-none lg:ring-0"
                  : "text-[#6B7280]",
                modeDisabled && "cursor-not-allowed opacity-40"
              )}
            >
              {mode === "exterior" ? "Exterior" : "Interior"}
            </button>
          );
        })}
      </div>

      {/* Carrusel de colores MOBILE — full-bleed: w-screen + margen negativo
          para romper el padding del panel y de la página (el contenedor
          padre está centrado en el viewport, así que 50% - 50vw cae justo en
          el borde izquierdo de la pantalla). Los vecinos quedan recortados
          por los bordes — apenas asoman, como en el Figma. */}
      <div
        className={cn(
          "order-5 ml-[calc(50%-50vw)] w-screen lg:hidden",
          disabled && "pointer-events-none opacity-40"
        )}
        aria-disabled={disabled}
      >
        {variantsCount === 1 ? (
          // Un solo color: sin carrusel (no hay nada que deslizar). El carro
          // atenuado con el aviso encima, mismo alto que el slide centrado.
          <div className="relative flex items-center justify-center pt-4 sm:pt-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- miniatura de sprite, mismo criterio que el carrusel */}
            <img
              src={vehicle.variants[0].thumbnailUrl}
              alt={vehicle.variants[0].colorName}
              draggable={false}
              className="h-36 w-auto max-w-none object-contain opacity-35 sm:h-40"
            />
            <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 pt-4 text-center text-sm font-semibold text-[#12141A] sm:pt-5">
              Sin variación de color
            </p>
          </div>
        ) : (
        <div ref={colorEmblaRef} className="cursor-grab overflow-hidden active:cursor-grabbing">
          <div className="flex items-center pt-4 sm:pt-5">
            {loopVariants.map((variant, i) => {
              const isCentered = i === centeredVariantIndex;
              return (
                <div
                  key={`${variant.id}-${i}`}
                  // z-index en el SLIDE, no en la imagen: con loop, Embla pone
                  // transform a cada slide y eso atrapa el z de sus hijos.
                  className={cn(
                    "relative flex min-w-0 shrink-0 grow-0 basis-[30vw] items-center justify-center sm:basis-[170px]",
                    isCentered ? "z-10" : "z-0"
                  )}
                >
                  <motion.img
                    src={variant.thumbnailUrl}
                    alt={variant.colorName}
                    title={variant.colorName}
                    draggable={false}
                    onClick={() => colorEmblaApi?.scrollTo(i)}
                    animate={{ scale: isCentered ? 1.3 : 0.65 }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                    // max-w-none: el zoom del centro puede desbordar su slide
                    // (los vecinos se solapan visualmente, fiel al mockup).
                    className="h-28 w-auto max-w-none object-contain sm:h-32"
                  />
                </div>
              );
            })}
          </div>
        </div>
        )}
      </div>

      <div
        className={cn(
          "order-5 hidden min-w-0 flex-1 items-center justify-center gap-3 py-2 lg:order-4 lg:flex",
          disabled && "pointer-events-none opacity-40"
        )}
        aria-disabled={disabled}
      >
        {vehicle.variants.map((variant) => {
          const isActive = variant.id === activeVariantId;
          return (
            <button
              key={variant.id}
              type="button"
              disabled={disabled}
              onClick={() => onVariantChange(variant.id)}
              title={variant.colorName}
              className={cn(
                "relative flex h-12 w-20 shrink-0 items-center justify-center",
                // La activa por encima: su imagen escalada desborda el botón
                // (zoom por transform, sin tocar el tamaño del botón).
                isActive ? "z-20" : "z-10"
              )}
            >
              <motion.img
                src={variant.thumbnailUrl}
                alt={variant.colorName}
                draggable={false}
                animate={
                  isActive
                    ? { scale: [1.1, 2.0, 1.7, 1.85, 1.8], opacity: 1 }
                    : { scale: 1.1, opacity: 0.35 }
                }
                transition={
                  isActive
                    ? { duration: 0.55, times: [0, 0.3, 0.55, 0.8, 1], ease: "easeOut" }
                    : { duration: 0.25, ease: "easeOut" }
                }
                whileHover={isActive ? undefined : { opacity: 0.7 }}
                className="h-full w-full object-contain"
              />
            </button>
          );
        })}
      </div>

      {/* Mismo separador (grosor h-8/w-px) que el de antes de Exterior/
          Interior — solo cambian los `order-*` para caer antes de Escena. */}
      <div className="order-6 hidden h-8 w-px bg-black/10 lg:order-5 lg:block" />

      <div
        className={cn(
          // Mobile: etiqueta y muestras en UNA fila (ahorra ~24px de alto
          // para el héroe); desktop sin cambios.
          "order-1 flex flex-row items-center justify-center gap-3 lg:order-5 lg:gap-2",
          disabled && "pointer-events-none opacity-40"
        )}
        aria-disabled={disabled}
      >
        <span className="text-xs font-semibold tracking-wide text-[#6B7280]">Escena</span>
        <div className="flex items-center gap-2">
          {imageScenes.map((scene) => (
            <div key={scene.id} className="relative">
              <AnimatePresence>
                {hoveredSceneId === scene.id && (
                  <motion.span
                    role="tooltip"
                    initial={{ opacity: 0, y: 4, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.9 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#111318] px-2 py-1 text-xs font-medium text-white shadow-lg"
                  >
                    {scene.label}
                    <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-[#111318]" />
                  </motion.span>
                )}
              </AnimatePresence>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSceneChange(scene.id)}
                onMouseEnter={() => setHoveredSceneId(scene.id)}
                onMouseLeave={() => setHoveredSceneId(null)}
                onFocus={() => setHoveredSceneId(scene.id)}
                onBlur={() => setHoveredSceneId(null)}
                aria-label={scene.label}
                className={cn(
                  // 25% más grande en mobile/tablet (35px vs 28px); en
                  // desktop conserva el tamaño original. El borde SIEMPRE
                  // mide 2px (solo cambia de color al activarse) para que la
                  // escena activa no crezca respecto a la inactiva.
                  "relative h-[35px] w-[35px] rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2 lg:h-7 lg:w-7",
                  scene.id === activeSceneId ? "scale-110" : "border-black/10"
                )}
                style={{
                  background: SCENE_SWATCHES[scene.id] ?? scene.color ?? "#EEF0F3",
                  borderColor: scene.id === activeSceneId ? ACTIVE_SCENE_BLUE : undefined,
                }}
              >
                {scene.id === activeSceneId && (
                  <span
                    aria-hidden
                    className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white"
                    style={{ background: ACTIVE_SCENE_BLUE }}
                  >
                    <svg viewBox="0 0 12 12" className="h-2 w-2" fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 6.5L5 9L9.5 3.5" />
                    </svg>
                  </span>
                )}
              </button>
            </div>
          ))}

          {/* Fondo PERSONALIZADO — botón con lápiz al lado de Claro/Oscuro:
              abre el modal de fondos. Mismo tamaño/anillo que las escenas;
              se marca activo (borde azul) cuando el fondo vigente es uno
              personalizado. */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCustomSceneModalOpen(true)}
            aria-label="Fondo personalizado"
            title="Fondo personalizado"
            className={cn(
              "relative flex h-[35px] w-[35px] cursor-pointer items-center justify-center rounded-full border-2 bg-white text-[#12141A] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2 lg:h-7 lg:w-7",
              isCustomSceneActive ? "scale-110" : "border-black/10"
            )}
            style={{ borderColor: isCustomSceneActive ? ACTIVE_SCENE_BLUE : undefined }}
          >
            <Pencil className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
          </button>
        </div>
      </div>

      {/* Panel LATERAL de fondos (estilo fondos de Google Meet): se desliza
          desde la derecha, una fila por fondo con la imagen a todo el ancho
          y el nombre centrado SOBRE la imagen. La primera fila es "Sin
          fondo personalizado" (ícono de negación): vuelve al default Claro
          y con eso Claro/Oscuro recuperan su selección normal. */}
      <Sheet open={customSceneModalOpen} onOpenChange={setCustomSceneModalOpen}>
        <SheetContent side="right" className="w-[85vw] gap-0 bg-white sm:max-w-sm">
          <SheetHeader className="p-5 pb-3">
            <SheetTitle className="text-base font-extrabold text-[#12141A]">
              Fondo del escenario
            </SheetTitle>
            <SheetDescription className="text-xs text-[#6B7280]">
              Elige el escenario donde quieres ver tu vehículo.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 overflow-y-auto p-5 pt-1">
            {/* Sin fondo personalizado — activo cuando NO hay fondo custom. */}
            <button
              type="button"
              onClick={() => {
                onSceneChange("light");
                setCustomSceneModalOpen(false);
              }}
              className={cn(
                "flex h-24 w-full shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#F4F6F9] text-[#6B7280] transition-all hover:bg-[#ECEEF2]",
                !isCustomSceneActive && "ring-2 ring-[#1E3A8A] ring-offset-2"
              )}
            >
              <Ban className="h-6 w-6" />
              <span className="text-xs font-semibold">Sin fondo personalizado</span>
            </button>

            {customScenes.map((scene) => {
              const isActive = scene.id === activeSceneId;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    onSceneChange(scene.id);
                    setCustomSceneModalOpen(false);
                  }}
                  className={cn(
                    "relative h-28 w-full shrink-0 cursor-pointer overflow-hidden rounded-2xl transition-all hover:scale-[1.01]",
                    isActive && "ring-2 ring-[#1E3A8A] ring-offset-2"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- fondo servido directo desde /public */}
                  <img
                    src={scene.imageUrl}
                    alt=""
                    aria-hidden
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  {/* Velo oscuro sutil para que el nombre siempre se lea. */}
                  <span aria-hidden className="absolute inset-0 bg-black/25 transition-colors hover:bg-black/15" />
                  <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm font-bold text-white drop-shadow-md">
                    {scene.label}
                  </span>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
