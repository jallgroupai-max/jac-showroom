import { prisma } from "@/lib/prisma";
import { CreateApiKeyModal } from "./create-api-key-modal";
import { RevokeApiKeyButton } from "./revoke-api-key-button";

// Llaves de API para integraciones (p. ej. un agente de IA que importa
// vehículos — ver docs/API.md). Solo se lista lo que identifica la llave: el
// token completo se mostró una vez al crearla y no existe en ningún lado.
const SCOPE_LABEL: Record<string, string> = {
  VEHICLES_IMPORT: "Importar vehículos",
  CATALOG_READ: "Leer catálogos",
};

const dateTime = (date: Date) =>
  `${date.toLocaleDateString("es-VE", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Caracas" })} ${date.toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Caracas" })}`;

export default async function ApiKeysPage() {
  const keys = await prisma.apiKey.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
      revokedAt: true,
      createdBy: { select: { name: true } },
    },
  });
  const now = new Date();

  return (
    <main className="flex flex-col gap-[26px] px-10 pb-[60px] pt-[34px]">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 className="mb-1.5 text-[26px] font-bold tracking-[-0.025em]">API keys</h2>
          <p className="text-sm text-[var(--adm-muted)]">
            Llaves para que una IA u otro sistema importe vehículos por la API. Los vehículos importados
            quedan en borrador.
          </p>
        </div>
        <CreateApiKeyModal />
      </div>

      {keys.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-[#cfcfcf] bg-[var(--adm-surface-soft)] text-center">
          <span className="text-sm font-semibold">Aún no hay llaves</span>
          <span className="text-xs text-[var(--adm-faint)]">Crea una para dar acceso a la API.</span>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[18px] border border-[var(--adm-line)]">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--adm-line)] text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--adm-fainter)]">
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Llave</th>
                <th className="px-4 py-3">Permisos</th>
                <th className="px-4 py-3">Creada</th>
                <th className="px-4 py-3">Último uso</th>
                <th className="px-4 py-3">Expira</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => {
                const status = k.revokedAt ? "revoked" : k.expiresAt && k.expiresAt <= now ? "expired" : "active";
                return (
                  <tr key={k.id} className="border-b border-[var(--adm-line-soft)] text-[13px] last:border-b-0">
                    <td className="px-4 py-3 font-semibold">{k.name}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">jsk_{k.keyPrefix}_…</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {k.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="rounded-full bg-[var(--adm-surface)] px-2.5 py-1 text-[11px] font-semibold"
                          >
                            {SCOPE_LABEL[scope] ?? scope}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--adm-faint)]">
                      <div className="whitespace-nowrap">{dateTime(k.createdAt)}</div>
                      <div className="text-xs">por {k.createdBy.name}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--adm-faint)]">
                      {k.lastUsedAt ? dateTime(k.lastUsedAt) : "Nunca"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--adm-faint)]">
                      {k.expiresAt ? dateTime(k.expiresAt) : "No expira"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[12px] font-semibold ${
                          status === "active" ? "text-[#067647]" : "text-[#b42318]"
                        }`}
                      >
                        {status === "active" ? "Activa" : status === "expired" ? "Expirada" : "Revocada"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        {status === "revoked" ? null : <RevokeApiKeyButton apiKeyId={k.id} name={k.name} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
