// Vista inicial del interior 360°: dónde mira el usuario al entrar y con qué
// zoom. Se guarda como punto NORMALIZADO 0–1 sobre la textura (mismo criterio
// que PointOfInterest.textureX/Y) + el zoomLvl nativo de Photo Sphere Viewer
// (0–100). Compartido por el visor público y el editor del panel para que la
// conversión sea idéntica en ambos lados.

/** Zoom por defecto cuando el vehículo no define uno (el valor histórico). */
export const DEFAULT_INTERIOR_ZOOM = 75;

/** Límite de Y en la UI del panel: cerca de los polos la imagen equirectangular
 * se deforma al máximo y una vista inicial ahí desorienta. */
export const INTERIOR_START_Y_RANGE = { min: 0.15, max: 0.85 } as const;

export interface InteriorStartView {
  /** Punto normalizado 0–1 sobre la textura. Ambos o ninguno. */
  x?: number;
  y?: number;
  /** zoomLvl de PSV, 0–100. */
  zoom?: number;
}

/** x/y normalizados → yaw/pitch (radianes) de PSV. Sin punto = centro. */
export function startViewToAngles(view: InteriorStartView): { yaw: number; pitch: number } {
  if (view.x === undefined || view.y === undefined) return { yaw: 0, pitch: 0 };
  return { yaw: (view.x - 0.5) * 2 * Math.PI, pitch: (0.5 - view.y) * Math.PI };
}

/** yaw/pitch de PSV → x/y normalizados. El yaw de PSV puede venir fuera de
 * ±π (da vueltas), así que x se envuelve a [0, 1); y se limita al rango de
 * la UI. */
export function anglesToStartPoint(yaw: number, pitch: number): { x: number; y: number } {
  const x = yaw / (2 * Math.PI) + 0.5;
  const y = 0.5 - pitch / Math.PI;
  return {
    x: ((x % 1) + 1) % 1,
    y: Math.min(INTERIOR_START_Y_RANGE.max, Math.max(INTERIOR_START_Y_RANGE.min, y)),
  };
}
