"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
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
 * Pantalla de carga sobre el héroe mientras se precargan TODOS los colores
 * del vehículo. Por debajo, cada color gira por sus 36 frames: pintarlos
 * deja los bitmaps decodificados, así el primer giro/cambio de color no
 * espera. Solo una barra negra chica, sin número.
 */
export function VehicleLoadingOverlay({ vehicle, progress, quality }: VehicleLoadingOverlayProps) {
  const [frame, setFrame] = useState(1);
  useEffect(() => {
    const id = window.setInterval(() => setFrame((f) => (f % FRAME_COUNT) + 1), 60);
    return () => window.clearInterval(id);
  }, []);

  const sets = vehicle.variants
    .map((v) => v.exteriorSprites.find((s) => s.quality === quality) ?? v.exteriorSprites[0])
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="absolute inset-0 z-30"
      role="progressbar"
      aria-label="Cargando colores del vehículo"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Previsualización de todos los colores girando, debajo del velo. */}
      <div aria-hidden className="absolute inset-0 flex items-center justify-center gap-2 overflow-hidden">
        {sets.map((set) => (
          // eslint-disable-next-line @next/next/no-img-element -- frames 360 servidos directo
          <img key={set.frameUrl(1)} src={set.frameUrl(frame)} alt="" className="h-24 w-auto" />
        ))}
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-[#F4F6F9]">
        <div className="h-1 w-40 overflow-hidden rounded-full bg-[#E3E5EA]">
          <div
            className="h-full rounded-full bg-[#111318] transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, progress * 100)}%` }}
          />
        </div>
      </div>
    </motion.div>
  );
}
