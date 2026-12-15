# API v1 — importación de vehículos por llave de API

API HTTP para que un agente (p. ej. una IA) lea los catálogos del showroom e
importe vehículos en lote. Los vehículos importados quedan **siempre en
BORRADOR** (`DRAFT`): publicarlos es una acción humana del panel.

- Base: `https://<host>/api/v1`
- Cuerpos y respuestas: JSON (salvo la subida del `.zip`).
- Ninguna respuesta se cachea (`Cache-Control: no-store`).

## 1. Autenticación

1. Un administrador crea la llave en el panel: **Admin → API keys → Crear llave**
   (nombre, permisos, expiración opcional).
2. El token se muestra **una sola vez** (`jsk_<8 hex>_<43 caracteres>`). Guárdalo
   como secreto; nunca lo pegues en logs ni en el código.
3. Cada request lleva el header:

```
Authorization: Bearer jsk_1a2b3c4d_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Lo que haga la llave queda en la bitácora a nombre del administrador que la
creó, marcado con la llave. Revocarla (panel) corta el acceso al instante.

### Permisos (scopes)

| Scope | Permite |
|---|---|
| `CATALOG_READ` | `GET /catalog` |
| `VEHICLES_IMPORT` | importar paquetes (`/vehicles/import…`) y consultar sus jobs (`/jobs/{id}`) |

## 2. Endpoints

| Método y ruta | Scope | Qué hace |
|---|---|---|
| `GET /api/v1/catalog` | `CATALOG_READ` | Categorías, íconos y escenarios que el manifiesto puede citar + límites del paquete |
| `POST /api/v1/vehicles/import` | `VEHICLES_IMPORT` | Importa un `.zip` enviado en un solo request (≤ 64 MB) |
| `PUT /api/v1/vehicles/import/parts?uploadId=&part=` | `VEHICLES_IMPORT` | Sube una parte (≤ 64 MB) de un `.zip` grande |
| `POST /api/v1/vehicles/import/finalize` | `VEHICLES_IMPORT` | Ensambla las partes e importa |
| `GET /api/v1/jobs/{id}` | `VEHICLES_IMPORT` | Estado del procesamiento 360° de un color |

### GET /catalog

```bash
curl -s https://HOST/api/v1/catalog -H "Authorization: Bearer $JSK_TOKEN"
```

```json
{
  "categories": [{ "slug": "pickup", "name": "Pickup" }],
  "icons": [{ "key": "motor", "label": "Motor", "group": "EXTERIOR" }],
  "scenarios": [{ "label": "Médanos de Coro" }],
  "package": { "format": "jac-vehicle", "version": 1, "limits": { "maxEntries": 2000, "maxFrameBytes": 83886080, "...": "..." } }
}
```

El manifiesto cita estos catálogos **por nombre, nunca por id**:
`vehicle.category` = `slug`; `vehicle.featureIcons` y `pointsOfInterest[].icon` =
`key`; `scenarios[].label` = `label`. Una categoría o ícono inexistente
**rechaza** la importación (el error los lista todos juntos); un escenario
inexistente solo se omite y sale en `skippedScenarios`.

### POST /vehicles/import — un solo request

El cuerpo es el `.zip` tal cual. Para paquetes pequeños (≤ 64 MB; pasado ese
tope responde `413`).

```bash
curl -s -X POST https://HOST/api/v1/vehicles/import \
  -H "Authorization: Bearer $JSK_TOKEN" \
  -H "Content-Type: application/zip" \
  --data-binary @vehiculo.zip
```

Si un WAF bloquea los bytes binarios del zip, envíalo en base64 y añade
`?encoding=base64` (el cuerpo es el texto base64 del archivo).

### Subida por partes (paquetes grandes)

Un vehículo con sus 36 fotogramas por color suele pesar cientos de MB. Se sube
en partes de **≤ 64 MB** (recomendado ≤ 45 MB, sobre todo detrás de Cloudflare,
cuyo tope por request es 100 MB) y luego se finaliza:

```bash
UPLOAD_ID=$(uuidgen)            # UUID v4, uno por paquete
split -b 45M -d vehiculo.zip parte_    # parte_00, parte_01, ...

# parte N (empieza en 0). Reintentar la parte N la sobrescribe.
curl -s -X PUT "https://HOST/api/v1/vehicles/import/parts?uploadId=$UPLOAD_ID&part=0" \
  -H "Authorization: Bearer $JSK_TOKEN" --data-binary @parte_00
# ... part=1, part=2 ...   → { "ok": true }

curl -s -X POST https://HOST/api/v1/vehicles/import/finalize \
  -H "Authorization: Bearer $JSK_TOKEN" -H "Content-Type: application/json" \
  -d "{\"uploadId\":\"$UPLOAD_ID\",\"parts\":3}"
```

- `parts` = cantidad total de partes (1 a 48); deben existir `0..parts-1`.
- Las partes huérfanas se borran solas a las 24 h. Tras `finalize` (con éxito o
  error) la subida se descarta: para reintentar, sube todo de nuevo.
- Mismo `?encoding=base64` opcional en cada `PUT`.

### Respuesta de la importación (`201`)

```json
{
  "ok": true,
  "id": "cm...",                // id del vehículo creado (DRAFT)
  "slug": "mi-vehiculo",        // slug final
  "requestedSlug": null,        // el pedido, si hubo que sufijarlo (-2, -3...)
  "colorsQueued": 2,
  "jobs": [{ "id": "cm...", "color": "Rojo" }],
  "skippedScenarios": [],
  "warnings": []
}
```

La importación es **atómica**: o se crea todo el vehículo o nada. Lo único
asíncrono es el procesamiento de los fotogramas 360° (un job por color).

### GET /jobs/{id} — seguimiento

Consulta cada `jobs[].id` de la respuesta de importación hasta que termine.
Sondea cada 3–5 s (no más: hay un tope de 300 requests/min por llave).

```bash
curl -s https://HOST/api/v1/jobs/$JOB_ID -H "Authorization: Bearer $JSK_TOKEN"
```

```json
{
  "id": "cm...", "vehicleId": "cm...", "color": "rojo",
  "status": "COMPRESSING", "progress": 60,
  "errorMessage": null, "errorKind": null, "attempts": 1, "queuePosition": null
}
```

- `status`: `QUEUED` → `EXTRACTING` → `COMPRESSING` → `DONE` | `ERROR`.
- `queuePosition`: solo en `QUEUED` (1 = el siguiente).
- `ERROR`: `errorMessage` dice qué falló. `errorKind: "TRANSIENT"` se puede
  reintentar desde el panel; `"VALIDATION"` exige corregir los fotogramas.
  La API no reintenta jobs: avisa a un humano.
- Solo ves jobs de vehículos **importados con esta misma llave**; cualquier
  otro id responde `404`.

## 3. Formato del paquete (`jac-vehicle`, versión 1)

La fuente de verdad es `src/lib/admin/vehicle-package/format.ts` (esquema zod
`manifestSchema` y `IMPORT_LIMITS`). Lo más simple para generar uno: **exporta
un vehículo existente desde el panel** y usa ese `.zip` de plantilla.

Árbol del zip (rutas con `/`; solo se leen los archivos que cite el manifiesto):

```
vehicle.json                      manifiesto
colors/<colorSlug>/001..036.webp  36 fotogramas 360° por color (misma resolución)
interior/panorama.webp            panorámica equirectangular, EXACTO 2:1
card/image.webp                   foto de la card del catálogo
background/own.webp               fondo propio
poi/exterior-01.webp, exterior-01-mobile.webp, interior-01.webp ...
```

Imágenes: WebP, PNG o JPG. Rutas sin `..`, sin ruta absoluta ni letra de unidad.

Manifiesto (`vehicle.json`), campos principales:

| Campo | Tipo / regla |
|---|---|
| `format`, `version` | literales `"jac-vehicle"` y `1` |
| `vehicle.commercialName`, `technicalName`, `trimLabel` | texto 1–80 |
| `vehicle.slug` | `[a-z0-9-]`, ≤ 80. Si existe, se sufija (`-2`) |
| `vehicle.typeTag` ≤ 60, `warrantyLabel` ≤ 120 | texto (puede ser `""`) |
| `vehicle.category` | slug de categoría (ver `/catalog`) |
| `vehicle.featureIcons` | `key`s de íconos, en orden (≤ 50) |
| `specGroups[]` | `{ title, items:[{label, value}] }` |
| `colors[]` (≤ 40) | `{ slug, name, hex:"#RRGGBB", order, frameCount, frames }`; `frames` = 36 rutas (`frames[i]` = fotograma i+1) o `null` si el color no lleva galería |
| `pointsOfInterest[]` (≤ 200) | `{ mode:"EXTERIOR"\|"INTERIOR", icon, title, description, order, iconSize 50–200, blink:"SOFT"\|"FAST"\|"NONE", frame 1–36\|null, textureX/Y 0–1 (obligatorios si INTERIOR), image, imageMobile, cardLayout?, zoomScale?/zoomX?/zoomY? }` |
| `interiorPanorama` | ruta o `null` |
| `interiorStartX/Y/Zoom`, `cardImageScale`, `cardImageOffsetX/Y` | opcionales (ver `format.ts` para rangos) |
| `images` | `{ card: ruta\|null, ownBackground: ruta\|null }` |
| `viewerPositions[]` | `{ preset, offsetX, offsetY, scale }` |
| `scenarios[]` | `{ label, enabled }` (por nombre) |

Límites (`IMPORT_LIMITS`, también en `GET /catalog`): ≤ 2000 entradas en el zip,
≤ 3 GB descomprimido, manifiesto ≤ 2 MB, fotograma ≤ 80 MB, otras imágenes
≤ 40 MB, panorámica ≤ 120 MB.

## 4. Errores

Todo error es JSON con el mismo formato y un código estable:

```json
{ "error": { "code": "invalid_key", "message": "La llave de API no es válida." } }
```

| HTTP | `code` | Significado |
|---|---|---|
| 400 | `invalid_request` | Cuerpo de `finalize` inválido |
| 400 | `invalid_upload` | `uploadId`/`part` inválido, parte vacía o incompleta (falta una parte) |
| 400 | `empty_body` | No hay cuerpo |
| 401 | `unauthorized` | Falta el header o el token no tiene formato válido |
| 401 | `invalid_key` | El token no existe |
| 401 | `key_revoked` | Llave revocada |
| 401 | `key_expired` | Llave expirada |
| 403 | `forbidden` | La llave no tiene el scope que pide el endpoint |
| 404 | `not_found` | Job inexistente o no importado con esta llave |
| 413 | `payload_too_large` | Cuerpo/parte > 64 MB |
| 422 | `import_failed` | El paquete se rechazó; `message` dice por qué (zip inválido, falta un archivo, categoría/ícono inexistente…). No se creó nada |
| 429 | `rate_limited` | Demasiadas solicitudes: 300/min por llave, 600 subidas/hora por llave, 30 llaves inexistentes/5 min por IP. Respeta `Retry-After` |

Un `422` por categoría o ícono faltante se resuelve **creándolo en el panel** (o
corrigiendo el nombre con `GET /catalog`) y reintentando; los demás indican un
paquete mal armado. Un `422` cuyo mensaje empieza con «Error inesperado» es un
fallo interno: reintenta una vez y, si persiste, avisa a un humano.

## 5. Flujo recomendado para un agente

1. `GET /catalog` y construir el manifiesto con categorías/íconos/escenarios existentes.
2. Armar el `.zip`; si pesa ≤ 45 MB, `POST /vehicles/import`; si no, partes + `finalize`.
3. Leer `id`, `slug`, `jobs` y `warnings` de la respuesta.
4. Sondear `GET /jobs/{id}` por cada job hasta `DONE`/`ERROR`.
5. Informar a un humano para que revise y **publique** el borrador en el panel.

Revisar antes de importar un lote grande: un paquete por request, en serie.
