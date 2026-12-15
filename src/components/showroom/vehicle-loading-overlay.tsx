"use client";

import { useEffect, useState } from "react";
import type { Quality, Vehicle } from "@/lib/types";
import { FRAME_COUNT } from "@/lib/sprite-cache";

interface VehicleLoadingOverlayProps {
  vehicle: Vehicle;
  /** 0..1 — frames listos de todos los colores. */
  progress: number;
  /** Calidad que se está precargando — la que se previsualiza. */
  quality: Quality;
}

/**
 * Indicador de carga que ocupa el lugar del vehículo (SpriteViewer oculta el
 * vehículo mientras se muestra) mientras se precargan TODOS sus colores: solo
 * una barra negra chica, sin número. Por debajo, cada color gira por sus 36
 * frames (casi invisible) para dejarlos decodificados antes de mostrarlos.
 */
export function VehicleLoadingOverlay({
  vehicle,
  progress,
  quality,
}: VehicleLoadingOverlayProps) {
  const [frame, setFrame] = useState(1);
  useEffect(() => {
    const id = window.setInterval(
      () => setFrame((f) => (f % FRAME_COUNT) + 1),
      60,
    );
    return () => window.clearInterval(id);
  }, []);

  const sets = vehicle.variants
    .map(
      (v) =>
        v.exteriorSprites.find((s) => s.quality === quality) ??
        v.exteriorSprites[0],
    )
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div className="relative">
      <div
        role="progressbar"
        aria-label="Cargando colores del vehículo"
        aria-valuenow={Math.round(progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative h-2 w-40 overflow-hidden rounded-full border border-[#111318] bg-white/80"
      >
        <div
          className="h-full rounded-full bg-[#111318] transition-[width] duration-300 ease-out"
          style={{ width: `${Math.max(4, progress * 100)}%` }}
        />
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 flex opacity-[0.01]"
      >
        {sets.map((set) => (
          // eslint-disable-next-line @next/next/no-img-element -- frames 360 servidos directo
          <img
            key={set.frameUrl(1)}
            src={set.frameUrl(frame)}
            alt=""
            className="h-4 w-auto"
          />
        ))}
      </div>
    </div>
  );
}
