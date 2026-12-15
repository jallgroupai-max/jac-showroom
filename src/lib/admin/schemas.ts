import { z } from "zod";
import { CARD_IMAGE_OFFSET_MAX, CARD_IMAGE_SCALE } from "@/lib/card-image";
import { VIEWER_LIMITS, VIEWER_PRESETS } from "@/lib/viewer-position";

// Esquemas compartidos cliente (react-hook-form) / servidor (server actions).
// La validación del servidor es la que manda — la del cliente solo acorta el
// ciclo de feedback (plan A7: nunca confiar en el cliente).

export const vehicleBasicsSchema = z.object({
  commercialName: z.string().trim().min(1, "El nombre comercial es obligatorio").max(80),
  technicalName: z.string().trim().min(1, "El nombre técnico es obligatorio").max(80),
  trimLabel: z.string().trim().min(1, "La versión es obligatoria").max(80),
  slug: z
    .string()
    .trim()
    .min(1, "El slug es obligatorio")
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones"),
  categoryId: z.string().min(1, "Elige una categoría"),
  // Texto de la card del catálogo — se autollena `${categoría} · ${versión}`
  // pero es editable: los datos validados pixel-a-pixel lo exigen (§1.9).
  typeTag: z.string().trim().min(1, "La etiqueta de la card es obligatoria").max(60),
  // Íconos de combustible/tracción (HotspotIcon group GENERAL) — los chips
  // que muestra el carrusel "selecciona tu vehículo" del showroom público.
  // Sin .default(): react-hook-form + zodResolver exigen que el tipo de
  // entrada y el de salida coincidan; los defaults los pone defaultValues.
  iconIds: z.array(z.string()),
  // Escala de la foto en la card (1 = base). Sin .default() por la misma razón.
  cardImageScale: z.number().min(CARD_IMAGE_SCALE.min).max(CARD_IMAGE_SCALE.max),
  // Desplazamiento de la foto (fracción del tamaño de la imagen).
  cardImageOffsetX: z.number().min(-CARD_IMAGE_OFFSET_MAX).max(CARD_IMAGE_OFFSET_MAX),
  cardImageOffsetY: z.number().min(-CARD_IMAGE_OFFSET_MAX).max(CARD_IMAGE_OFFSET_MAX),
});

export type VehicleBasicsInput = z.infer<typeof vehicleBasicsSchema>;

export const specItemSchema = z.object({
  label: z.string().trim().min(1, "La etiqueta es obligatoria").max(60),
  value: z.string().trim().min(1, "El valor es obligatorio").max(120),
});

export const vehicleSpecsSchema = z.object({
  warrantyLabel: z.string().trim().max(120),
  title: z.string().trim().min(1, "El título es obligatorio").max(60),
  // Lista libre de fila título+valor — el admin puede seguir agregando
  // filas con "+" (ej. Potencia, Torque, Cilindrada...).
  items: z.array(specItemSchema).min(1, "Agrega al menos una fila a la ficha técnica"),
});

export type SpecItemInput = z.infer<typeof specItemSchema>;
export type VehicleSpecsInput = z.infer<typeof vehicleSpecsSchema>;

// Paso "Posición del vehículo": encuadre del 360° exterior por preset de pantalla.
// Mismos rangos que los CHECK de VehicleViewerPosition (z.number() ya rechaza
// NaN e Infinity). Valores ABSOLUTOS, no deltas sobre el default.
const viewerRange = (limits: { min: number; max: number }, what: string) =>
  z
    .number({ error: `${what} debe ser un número.` })
    .min(limits.min, `${what} debe estar entre ${limits.min} y ${limits.max}.`)
    .max(limits.max, `${what} debe estar entre ${limits.min} y ${limits.max}.`);

export const viewerPositionSchema = z.object({
  offsetX: viewerRange(VIEWER_LIMITS.offsetX, "La posición horizontal"),
  offsetY: viewerRange(VIEWER_LIMITS.offsetY, "La posición vertical"),
  scale: viewerRange(VIEWER_LIMITS.scale, "El tamaño"),
});

// Por preset: objeto = guardar (upsert); null = restablecer a default (borra
// la fila); ausente = no tocar.
export const vehicleViewerPositionsSchema = z.partialRecord(
  z.enum(VIEWER_PRESETS),
  viewerPositionSchema.nullable(),
);

export type VehicleViewerPositionsInput = z.infer<typeof vehicleViewerPositionsSchema>;

// Vista inicial del interior 360° — espejo de los CHECK de Vehicle
// (interiorStartX/Y/Zoom). Por campo: valor = guardar, null = volver al
// default, ausente = no tocar. X e Y viajan juntos (ambos número o ambos
// null); el zoom es independiente. z.number() ya rechaza NaN e Infinity.
const startCoord = (what: string) =>
  z
    .number({ error: `${what} debe ser un número.` })
    .min(0, `${what} debe estar entre 0 y 1.`)
    .max(1, `${what} debe estar entre 0 y 1.`)
    .nullable()
    .optional();

export const interiorStartViewSchema = z
  .object({
    startX: startCoord("La posición horizontal"),
    startY: startCoord("La posición vertical"),
    startZoom: z
      .number({ error: "El zoom debe ser un número." })
      .int("El zoom debe ser un entero entre 0 y 100.")
      .min(0, "El zoom debe ser un entero entre 0 y 100.")
      .max(100, "El zoom debe ser un entero entre 0 y 100.")
      .nullable()
      .optional(),
  })
  .superRefine((v, ctx) => {
    const { startX: x, startY: y, startZoom: zoom } = v;
    if ((x === undefined) !== (y === undefined) || (x === null) !== (y === null)) {
      ctx.addIssue({ code: "custom", message: "La posición inicial necesita X e Y juntos (o ninguno)." });
    } else if (x === undefined && zoom === undefined) {
      ctx.addIssue({ code: "custom", message: "No hay cambios que guardar." });
    }
  });

export type InteriorStartViewInput = z.infer<typeof interiorStartViewSchema>;

// Estilo de la card de detalle de un destacado (enum PoiCardLayout). Opcional
// al guardar: ausente = no tocar el valor guardado (al crear, la BD pone
// IMAGE_TOP). IMAGE_SIDE solo aplica en desktop; en mobile siempre va la
// imagen arriba.
export const poiCardLayoutSchema = z.enum(["IMAGE_TOP", "IMAGE_SIDE"]).optional();

// Llaves de API (integraciones). Espejo del enum ApiKeyScope de Prisma — este
// módulo también lo carga el cliente, que no puede importar @prisma/client.
export const API_KEY_SCOPES = ["VEHICLES_IMPORT", "CATALOG_READ"] as const;

export const createApiKeySchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(80),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, "Elige al menos un permiso"),
  // ISO 8601 (el cliente convierte el día elegido a fin de día local). null = no expira.
  expiresAt: z.iso.datetime("Fecha de expiración inválida").nullable(),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
