// Zoom de un destacado EXTERIOR — límites compartidos por el panel (slider),
// el servidor (zod) y el visor. Sin imports de servidor: viaja al cliente.
// La BD solo exige >1 y <=4 (CHECK de la migración poi_exterior_zoom); el
// mínimo práctico de 1.2 es del producto: por debajo apenas se nota.
export const POI_ZOOM_LIMITS = { min: 1.2, max: 4, step: 0.1, default: 2 } as const;
