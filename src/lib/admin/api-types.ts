import type { ViewerPosition, ViewerPreset } from "@/lib/viewer-position";

// Contrato compartido cliente/servidor del panel. Solo tipos — este módulo no
// tiene runtime, así que lo importan por igual los Route Handlers y el cliente
// (src/lib/admin/api.ts) sin arrastrar Prisma al bundle del navegador.

/** Resultado uniforme de toda mutación del panel. Mismo shape que devolvían
 * las Server Actions, para que los componentes no cambien su lógica. */
export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

/** Archivo viajando dentro de un cuerpo JSON: contenido en base64 más los
 * metadatos que el servidor necesita para validarlo (plan A7 — hotfix WAF:
 * ningún multipart, ningún nombre de campo con "$"). */
export type JsonFile = {
  name: string;
  type: string;
  /** Contenido en base64, SIN el prefijo `data:<mime>;base64,`. */
  data: string;
};

/** Cuerpo de POST /api/admin/vehicles/viewer-positions (campo `positions`),
 * por preset: objeto = guardar (upsert), null = restablecer a default (borra
 * la fila), ausente = no tocar. */
export type ViewerPositionsPatch = Partial<Record<ViewerPreset, ViewerPosition | null>>;

/** Resultado de POST /api/admin/vehicles/import (campos extra sobre ActionResult). */
export type VehicleImportResult =
  | {
      ok: true;
      /** id del vehículo creado (DRAFT). */
      id: string;
      slug: string;
      /** Slug original del paquete cuando hubo que sufijarlo (-2, -3…). */
      requestedSlug: string | null;
      colorsQueued: number;
      /** Un job de procesamiento 360° por color con galería (para consultar su estado). */
      jobs: { id: string; color: string }[];
      /** Escenarios del paquete que no existen en este entorno. */
      skippedScenarios: string[];
      warnings: string[];
    }
  | { ok: false; error: string };
