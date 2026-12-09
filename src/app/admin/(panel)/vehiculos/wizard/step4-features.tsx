"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { saveExteriorPoi, deletePoi } from "@/lib/admin/api";
import { getCroppedImageBlob } from "@/lib/admin/crop-image";
import { POI_ZOOM_LIMITS } from "@/lib/poi-zoom";
import { HotspotIconImage } from "./catalog-icon";

// Paso 5 — Destacados del exterior (prototipo "Destacados" + artefacto Req 5),
// MÁS el campo que el prototipo no tenía: el fotograma (1–36) al que rota el
// vehículo al abrir el punto — con vista previa REAL sobre el sprite LOW ya
// procesado (§0.2: por esto el paso 3 va antes).

export type FeatureIconOption = {
  id: string;
  key: string;
  label: string;
  svgPath: string;
  assetName: string | null;
  iconUrl: string | null;
};

export type ExteriorPoi = {
  id: string;
  iconId: string;
  title: string;
  description: string;
  imageUrl: string | null;
  imageMobileUrl: string | null;
  frame: number;
  iconSize: number;
  cardLayout: "IMAGE_TOP" | "IMAGE_SIDE";
  /** null los tres = sin zoom. Foco normalizado 0–1 sobre el fotograma. */
  zoomScale: number | null;
  zoomX: number | null;
  zoomY: number | null;
};

// "Imagen arriba": un solo recorte horizontal 16:9, que se guarda en ambos
// campos (imageUrl e imageMobileUrl); el panel del showroom lo muestra en
// TODOS los viewports. "Imagen al lado": el showroom usa en desktop el recorte
// VERTICAL 9:16 (imageUrl) y en mobile el horizontal (imageMobileUrl), así que
// el editor pide los dos por separado.
const CROP_ASPECT = 16 / 9;
const CROP_ASPECT_VERTICAL = 9 / 16;

type CropKind = "horizontal" | "vertical";

const CARD_LAYOUT_OPTIONS: { value: ExteriorPoi["cardLayout"]; label: string }[] = [
  { value: "IMAGE_TOP", label: "Imagen arriba" },
  { value: "IMAGE_SIDE", label: "Imagen al lado" },
];

type CropState = { crop: Point; zoom: number; pixelArea: Area | null };
const INITIAL_CROP_STATE: CropState = { crop: { x: 0, y: 0 }, zoom: 1, pixelArea: null };

export function Step4Features({
  vehicleId,
  pois,
  icons,
  /** Base LOW del primer color procesado — null si aún no hay galería. */
  framePreviewBase,
}: {
  vehicleId: string;
  pois: ExteriorPoi[];
  icons: FeatureIconOption[];
  framePreviewBase: string | null;
}) {
  const [draftOpen, setDraftOpen] = useState(false);

  return (
    <div className="flex max-w-[1080px] flex-col gap-[30px]">
      <div>
        <h2 className="mb-1.5 text-[26px] font-bold tracking-[-0.025em]">Destacados del exterior</h2>
        <p className="text-sm text-[var(--adm-muted)]">
          Imagen, título y descripción de cada atributo. El fotograma elegido es al que rota
          el vehículo al abrir el punto en el showroom.
        </p>
        {!framePreviewBase ? (
          <p className="mt-2 text-[12.5px] font-semibold text-[#b45309]">
            Aún no hay una galería procesada (paso 3) — el selector de fotograma funcionará a
            ciegas hasta entonces.
          </p>
        ) : null}
      </div>

      <div className="grid gap-[18px] lg:grid-cols-2">
        {pois.map((poi) => (
          <FeatureCard
            key={poi.id}
            vehicleId={vehicleId}
            poi={poi}
            icons={icons}
            framePreviewBase={framePreviewBase}
            onDone={() => undefined}
          />
        ))}

        {draftOpen ? (
          <FeatureCard
            vehicleId={vehicleId}
            poi={null}
            icons={icons}
            framePreviewBase={framePreviewBase}
            onDone={() => setDraftOpen(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setDraftOpen(true)}
            className="flex min-h-[240px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[18px] border-[1.5px] border-dashed border-[#cfcfcf] bg-[var(--adm-surface-soft)] text-black hover:border-black hover:bg-white"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className="text-sm font-semibold">Añadir destacado</span>
            <span className="text-xs text-[var(--adm-faint)]">Imagen + título + descripción + fotograma</span>
          </button>
        )}
      </div>
    </div>
  );
}

function FeatureCard({
  vehicleId,
  poi,
  icons,
  framePreviewBase,
  onDone,
}: {
  vehicleId: string;
  poi: ExteriorPoi | null;
  icons: FeatureIconOption[];
  framePreviewBase: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [frame, setFrame] = useState(poi?.frame ?? 1);
  const [iconSize, setIconSize] = useState(poi?.iconSize ?? 100);
  const [zoomEnabled, setZoomEnabled] = useState(poi?.zoomScale != null);
  const [zoomScale, setZoomScale] = useState(poi?.zoomScale ?? POI_ZOOM_LIMITS.default);
  const [zoomPoint, setZoomPoint] = useState({ x: poi?.zoomX ?? 0.5, y: poi?.zoomY ?? 0.5 });
  const [iconId, setIconId] = useState(poi?.iconId ?? icons[0]?.id ?? "");
  const [cardLayout, setCardLayout] = useState<ExteriorPoi["cardLayout"]>(poi?.cardLayout ?? "IMAGE_TOP");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Recortes confirmados — reemplazan a los guardados solo si el admin elige
  // una foto fuente nueva; si no toca la imagen, el submit no manda archivo
  // y el servidor conserva lo que ya había.
  const [preview, setPreview] = useState<string | null>(poi?.imageMobileUrl ?? poi?.imageUrl ?? null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  // Recorte vertical 9:16 (solo "Imagen al lado"). Sin cambios, imageUrl se
  // conserva tal cual en el servidor.
  const [previewVertical, setPreviewVertical] = useState<string | null>(poi?.imageUrl ?? null);
  const [imageBlobVertical, setImageBlobVertical] = useState<Blob | null>(null);

  const [cropKind, setCropKind] = useState<CropKind>("horizontal");
  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const [cropState, setCropState] = useState<CropState>(INITIAL_CROP_STATE);
  const [cropError, setCropError] = useState<string | null>(null);
  const [applyingCrop, setApplyingCrop] = useState(false);

  function submit(formData: FormData) {
    setError(null);
    setSaved(false);
    formData.set("iconId", iconId);
    formData.set("frame", String(frame));
    formData.set("iconSize", String(iconSize));
    formData.set("cardLayout", cardLayout);
    // Sin zoom = los tres campos vacíos (el servidor los guarda en null).
    formData.set("zoomScale", zoomEnabled ? String(zoomScale) : "");
    formData.set("zoomX", zoomEnabled ? String(zoomPoint.x) : "");
    formData.set("zoomY", zoomEnabled ? String(zoomPoint.y) : "");
    if (poi) formData.set("id", poi.id);
    if (cardLayout === "IMAGE_SIDE") {
      // Cada recorte a su campo. Si aún no hay recorte vertical (ni nuevo ni
      // guardado), el horizontal también ocupa imageUrl para que la card no
      // quede sin imagen en desktop hasta que se suba el vertical.
      if (imageBlob) formData.set("imageMobile", imageBlob, "mobile.webp");
      if (imageBlobVertical) formData.set("imageDesktop", imageBlobVertical, "desktop.webp");
      else if (imageBlob && !poi?.imageUrl) formData.set("imageDesktop", imageBlob, "desktop.webp");
    } else if (imageBlob) {
      formData.set("imageDesktop", imageBlob, "desktop.webp");
      formData.set("imageMobile", imageBlob, "mobile.webp");
    }
    startTransition(async () => {
      const result = await saveExteriorPoi(vehicleId, formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
      setImageBlob(null);
      setImageBlobVertical(null);
      onDone();
      router.refresh();
    });
  }

  function startCrop(file: File, kind: CropKind) {
    setCropKind(kind);
    setCropError(null);
    setCropState(INITIAL_CROP_STATE);
    setRawSrc(URL.createObjectURL(file));
  }

  async function applyCrop() {
    const area = cropState.pixelArea;
    if (!rawSrc || !area) {
      setCropError("Ajusta el recorte antes de aplicar.");
      return;
    }
    setApplyingCrop(true);
    try {
      const blob = await getCroppedImageBlob(rawSrc, area);
      if (cropKind === "vertical") {
        setImageBlobVertical(blob);
        setPreviewVertical(URL.createObjectURL(blob));
      } else {
        setImageBlob(blob);
        setPreview(URL.createObjectURL(blob));
      }
      setRawSrc(null);
    } catch {
      setCropError("No se pudo generar el recorte — probá de nuevo.");
    } finally {
      setApplyingCrop(false);
    }
  }

  function remove() {
    if (!poi) return;
    startTransition(async () => {
      const result = await deletePoi(vehicleId, poi.id);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  const inputClass =
    "rounded-[11px] border border-[var(--adm-border-input)] bg-white px-3.5 text-[14px]";

  return (
    <form
      ref={formRef}
      action={submit}
      className="flex flex-col overflow-hidden rounded-[18px] border border-[var(--adm-line)]"
    >
      {/* Imagen del panel de detalle — recorte horizontal 16:9 (y vertical
          9:16 con "Imagen al lado") */}
      {rawSrc ? (
        <div className="flex flex-col gap-2.5 border-b border-[var(--adm-line)] bg-[var(--adm-surface-soft)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold">
              {cropKind === "vertical" ? "Recorte vertical 9:16" : "Recorte horizontal 16:9"}
            </span>
            <button
              type="button"
              onClick={() => setRawSrc(null)}
              className="h-7 cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-3 text-[11px] font-semibold hover:border-black"
            >
              Cancelar
            </button>
          </div>
          <div className="relative h-64 w-full overflow-hidden rounded-[12px] bg-black">
            <Cropper
              image={rawSrc}
              crop={cropState.crop}
              zoom={cropState.zoom}
              aspect={cropKind === "vertical" ? CROP_ASPECT_VERTICAL : CROP_ASPECT}
              rotation={0}
              onCropChange={(crop) => setCropState((s) => ({ ...s, crop }))}
              onZoomChange={(zoom) => setCropState((s) => ({ ...s, zoom }))}
              onCropComplete={(_area, pixelArea) => setCropState((s) => ({ ...s, pixelArea }))}
            />
          </div>
          {cropError ? <p className="text-xs font-semibold text-[#b42318]">{cropError}</p> : null}
          <button
            type="button"
            disabled={applyingCrop}
            onClick={applyCrop}
            className="h-9 cursor-pointer rounded-full bg-black text-xs font-semibold text-white hover:bg-[var(--adm-hover)] disabled:opacity-60"
          >
            {applyingCrop ? "Generando…" : "Aplicar recorte"}
          </button>
        </div>
      ) : (
        <label className="relative flex aspect-video cursor-pointer items-center justify-center border-b border-[var(--adm-line)] bg-[var(--adm-surface)]">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-[var(--adm-fainter)]">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
                <path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6" />
              </svg>
              <span className="text-xs tracking-[0.04em]">Añadir imagen (recorte horizontal 16:9)</span>
            </div>
          )}
          <span className="absolute left-3 top-3 rounded-full bg-black px-2.5 py-[5px] text-[11px] font-bold tracking-[0.08em] text-white">
            EXTERIOR
          </span>
          {preview && (
            <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-[5px] text-[11px] font-bold text-black">
              Reemplazar imagen
            </span>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) startCrop(file, "horizontal");
              e.target.value = "";
            }}
          />
        </label>
      )}

      {/* Recorte vertical — la card "Imagen al lado" lo muestra en desktop. */}
      {cardLayout === "IMAGE_SIDE" && !rawSrc ? (
        <div className="flex items-center gap-3 border-b border-[var(--adm-line)] bg-[var(--adm-surface-soft)] px-3 py-2.5">
          <label className="relative flex h-[96px] w-[54px] flex-none cursor-pointer items-center justify-center overflow-hidden rounded-[8px] border border-[var(--adm-line)] bg-[var(--adm-surface)] hover:border-black">
            {previewVertical ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewVertical} alt="" className="h-full w-full object-cover" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6" />
              </svg>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) startCrop(file, "vertical");
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-[12px] leading-[1.45] text-[var(--adm-muted)]">
            <span className="font-semibold text-black">Recorte vertical 9:16.</span> Es la imagen
            que se ve a la izquierda en desktop; en mobile se usa el recorte horizontal de arriba.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 p-[18px]">
        <input
          name="title"
          defaultValue={poi?.title ?? ""}
          placeholder="Título — ej. Firma luminosa LED"
          className={`${inputClass} h-11 font-semibold`}
        />
        <textarea
          name="description"
          defaultValue={poi?.description ?? ""}
          rows={3}
          placeholder="Describe el atributo en una o dos líneas."
          className={`${inputClass} resize-y py-3 text-[13.5px] leading-[1.55]`}
        />

        {/* Estilo de la card de detalle en el showroom */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6b6b6b]">
            Estilo de la card
          </span>
          <div className="flex items-center gap-1.5">
            {CARD_LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={cardLayout === opt.value}
                onClick={() => setCardLayout(opt.value)}
                className={`h-8 flex-1 cursor-pointer rounded-full border text-[11.5px] font-semibold ${
                  cardLayout === opt.value
                    ? "border-black bg-black text-white"
                    : "border-[var(--adm-border-input)] bg-white text-black hover:border-black"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {cardLayout === "IMAGE_SIDE" ? (
            <p className="text-[12px] text-[var(--adm-muted)]">
              Solo aplica en desktop; en mobile la imagen siempre va arriba.
            </p>
          ) : null}
        </div>

        {/* Ícono vinculado */}
        <div className="flex flex-wrap gap-1.5">
          {icons.map((icon) => (
            <button
              key={icon.id}
              type="button"
              onClick={() => setIconId(icon.id)}
              title={icon.label}
              className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border p-1.5 ${
                icon.id === iconId
                  ? "border-black bg-black"
                  : "border-[var(--adm-line)] bg-white hover:border-black"
              }`}
            >
              <HotspotIconImage icon={icon} size={20} />
            </button>
          ))}
        </div>

        {/* Fotograma con vista previa real */}
        <div className="flex items-center gap-3 rounded-full border border-[var(--adm-line)] px-4 py-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6b6b6b]">
            Fotograma
          </span>
          <input
            type="range"
            min={1}
            max={36}
            value={frame}
            onChange={(e) => setFrame(Number(e.target.value))}
            className="h-1 flex-1 accent-black"
          />
          <span className="min-w-[52px] text-right text-[13px] font-bold">{frame} / 36</span>
        </div>
        {framePreviewBase && !zoomEnabled ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`${framePreviewBase}/${String(frame).padStart(4, "0")}.webp`}
            alt={`Fotograma ${frame}`}
            className="h-[120px] w-full rounded-[10px] border border-[var(--adm-line)] bg-white object-contain"
          />
        ) : null}

        {/* Zoom: tras llegar al fotograma, el showroom acerca el vehículo
            hacia el punto focal y lo retira al volver a girar. */}
        <div className="flex items-center gap-3 rounded-full border border-[var(--adm-line)] px-4 py-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6b6b6b]">
            Zoom
          </span>
          <label className="flex flex-1 cursor-pointer items-center gap-2 text-[13px] font-semibold">
            <input
              type="checkbox"
              checked={zoomEnabled}
              disabled={!framePreviewBase && !zoomEnabled}
              onChange={(e) => setZoomEnabled(e.target.checked)}
              className="h-4 w-4 accent-black"
            />
            Acercar al abrir el destacado
          </label>
        </div>
        {!framePreviewBase && !zoomEnabled ? (
          <p className="text-[12px] text-[var(--adm-muted)]">
            Para configurar el zoom primero procesa la galería (paso 3): el punto focal se elige
            sobre el fotograma {frame}.
          </p>
        ) : null}
        {zoomEnabled ? (
          <>
            <div className="flex items-center gap-3 rounded-full border border-[var(--adm-line)] px-4 py-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6b6b6b]">
                Nivel
              </span>
              <input
                type="range"
                min={POI_ZOOM_LIMITS.min}
                max={POI_ZOOM_LIMITS.max}
                step={POI_ZOOM_LIMITS.step}
                value={zoomScale}
                onChange={(e) => setZoomScale(Number(e.target.value))}
                className="h-1 flex-1 accent-black"
              />
              <span className="min-w-[42px] text-right text-[13px] font-bold">
                {zoomScale.toFixed(1)}×
              </span>
            </div>
            {framePreviewBase ? (
              <ZoomFocusPicker
                src={`${framePreviewBase}/${String(frame).padStart(4, "0")}.webp`}
                frame={frame}
                point={zoomPoint}
                onChange={setZoomPoint}
              />
            ) : null}
          </>
        ) : null}

        {/* Tamaño del ícono del marcador en el showroom (interior y exterior) */}
        <div className="flex items-center gap-3 rounded-full border border-[var(--adm-line)] px-4 py-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6b6b6b]">
            Tamaño del ícono
          </span>
          <input
            type="range"
            min={50}
            max={200}
            value={iconSize}
            onChange={(e) => setIconSize(Number(e.target.value))}
            className="h-1 flex-1 accent-black"
          />
          <span className="min-w-[42px] text-right text-[13px] font-bold">{iconSize}%</span>
        </div>

        {error ? (
          <p role="alert" className="text-xs font-semibold text-[#b42318]">
            {error}
          </p>
        ) : null}
        {saved ? <p className="text-xs font-semibold text-[#067647]">Guardado.</p> : null}

        <div className="flex items-center justify-between border-t border-[var(--adm-line-soft)] pt-3">
          {poi ? (
            confirmingDelete ? (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={remove}
                  className="h-8 cursor-pointer rounded-full border border-[#b42318] bg-white px-3.5 text-xs font-semibold text-[#b42318]"
                >
                  Sí, eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="h-8 cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-3.5 text-xs font-semibold hover:border-black"
                >
                  Cancelar
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="h-8 cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-3.5 text-xs font-semibold hover:border-black"
              >
                Eliminar
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onDone}
              className="h-8 cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-3.5 text-xs font-semibold hover:border-black"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={isPending || rawSrc !== null}
            className="h-9 cursor-pointer rounded-full bg-black px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--adm-hover)] disabled:opacity-60"
          >
            {isPending ? "Guardando…" : poi ? "Guardar cambios" : "Crear destacado"}
          </button>
        </div>
      </div>
    </form>
  );
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

// Elige el punto focal del zoom haciendo clic sobre el fotograma. El <img> va
// a su tamaño natural (sin object-contain), así que su caja ES el fotograma y
// el clic se normaliza 0–1 directo — el mismo criterio con que el showroom
// ubica el foco. Con el botón enfocado, las flechas lo mueven de a 2%.
function ZoomFocusPicker({
  src,
  frame,
  point,
  onChange,
}: {
  src: string;
  frame: number;
  point: { x: number; y: number };
  onChange: (point: { x: number; y: number }) => void;
}) {
  function pick(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    // Con teclado (Enter/Espacio) el clic llega sin coordenadas: se ignora.
    if (e.clientX === 0 && e.clientY === 0) return;
    onChange({
      x: round4(clamp01((e.clientX - rect.left) / rect.width)),
      y: round4(clamp01((e.clientY - rect.top) / rect.height)),
    });
  }

  function nudge(e: React.KeyboardEvent<HTMLButtonElement>) {
    const step = 0.02;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    onChange({ x: round4(clamp01(point.x + d[0])), y: round4(clamp01(point.y + d[1])) });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={pick}
        onKeyDown={nudge}
        aria-label="Elegir el punto focal del zoom sobre el fotograma"
        className="relative mx-auto block w-fit max-w-full cursor-crosshair rounded-[10px] border border-[var(--adm-line)] bg-white p-0 focus-visible:outline-2 focus-visible:outline-black"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`Fotograma ${frame}`}
          draggable={false}
          className="block h-auto max-h-[240px] w-auto max-w-full rounded-[10px]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/80 shadow-[0_0_0_1.5px_#000]"
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
        />
      </button>
      <p className="text-center text-[12px] text-[var(--adm-muted)]">
        Haz clic sobre el fotograma {frame} para fijar el punto focal.
      </p>
    </div>
  );
}
