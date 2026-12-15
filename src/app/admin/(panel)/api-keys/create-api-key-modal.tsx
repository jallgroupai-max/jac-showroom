"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createApiKey } from "@/lib/admin/api";
import { API_KEY_SCOPES } from "@/lib/admin/schemas";

const SCOPE_INFO: Record<(typeof API_KEY_SCOPES)[number], { label: string; hint: string }> = {
  VEHICLES_IMPORT: { label: "Importar vehículos", hint: "Subir paquetes .zip y consultar el estado de su procesamiento." },
  CATALOG_READ: { label: "Leer catálogos", hint: "Ver categorías, íconos y escenarios que puede citar un paquete." },
};

// Alta de llave: formulario → al crearla, el MISMO modal pasa a mostrar el
// token una sola vez (el servidor solo guarda su hash). Cerrar lo descarta.
export function CreateApiKeyModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([...API_KEY_SCOPES]);
  const [expiry, setExpiry] = useState(""); // YYYY-MM-DD o ""
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [minDate, setMinDate] = useState(""); // mañana, fijado al abrir (Date.now no va en render)
  const [isPending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    setName("");
    setScopes([...API_KEY_SCOPES]);
    setExpiry("");
    setError(null);
    setToken(null);
    setCopied(false);
    router.refresh();
  }

  function toggle(scope: string) {
    setScopes((current) => (current.includes(scope) ? current.filter((s) => s !== scope) : [...current, scope]));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createApiKey({
        name,
        scopes,
        // Expira al final del día elegido, en hora local de quien la crea.
        expiresAt: expiry ? new Date(`${expiry}T23:59:59.999`).toISOString() : null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setToken(result.token ?? null);
    });
  }

  async function copy() {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch {
      setError("No se pudo copiar. Selecciona el texto y cópialo a mano.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMinDate(new Date(Date.now() + 86_400_000).toLocaleDateString("sv-SE"));
          setOpen(true);
        }}
        className="flex h-[42px] cursor-pointer items-center gap-[9px] rounded-full border border-black bg-white px-5 text-[13px] font-semibold text-black transition-colors hover:bg-black hover:text-white"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Crear llave
      </button>

      {open ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-8">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={token ? undefined : close}
            className="absolute inset-0 cursor-default border-none bg-black/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={token ? "Llave creada" : "Crear llave de API"}
            className="relative flex w-full max-w-[540px] flex-col gap-5 rounded-[20px] border border-black bg-white p-[26px] shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
          >
            {token ? (
              <>
                <div>
                  <div className="text-[19px] font-bold tracking-[-0.02em]">Llave creada</div>
                  <div className="mt-[5px] text-[12.5px] text-[var(--adm-faint)]">Cópiala ahora y guárdala en un lugar seguro.</div>
                </div>
                <p role="alert" className="rounded-[12px] border border-[#b42318] bg-[#fef3f2] px-3.5 py-3 text-[12.5px] font-semibold text-[#b42318]">
                  Esta es la única vez que verás la llave completa. Si la pierdes, revócala y crea otra.
                </p>
                <div className="flex items-stretch gap-2">
                  <code className="min-w-0 flex-1 select-all break-all rounded-[12px] border border-[var(--adm-border-input)] bg-[var(--adm-surface)] px-3.5 py-3 font-mono text-xs">
                    {token}
                  </code>
                  <button
                    type="button"
                    onClick={copy}
                    className="h-auto cursor-pointer rounded-full border border-black bg-white px-5 text-[13px] font-semibold transition-colors hover:bg-black hover:text-white"
                  >
                    {copied ? "Copiada" : "Copiar"}
                  </button>
                </div>
                {error ? (
                  <p role="alert" className="text-xs font-semibold text-[#b42318]">
                    {error}
                  </p>
                ) : null}
                <div className="mt-0.5 flex items-center justify-end border-t border-[var(--adm-line-soft)] pt-4">
                  <button
                    type="button"
                    onClick={close}
                    className="h-[42px] cursor-pointer rounded-full bg-black px-[22px] text-[13px] font-semibold text-white transition-colors hover:bg-[var(--adm-hover)]"
                  >
                    Ya la guardé
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-[19px] font-bold tracking-[-0.02em]">Crear llave de API</div>
                    <div className="mt-[5px] text-[12.5px] text-[var(--adm-faint)]">
                      Las acciones de la llave se atribuyen a tu usuario en la bitácora.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Cerrar"
                    className="flex h-8 w-8 flex-none cursor-pointer items-center justify-center rounded-full border border-[var(--adm-line)] bg-white hover:border-black"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>

                <label className="flex flex-col gap-2">
                  <span className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#6b6b6b]">Nombre</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    placeholder="Ej. Agente de importación"
                    className="h-[46px] rounded-[12px] border border-[var(--adm-border-input)] bg-white px-3.5 text-sm"
                  />
                </label>

                <fieldset className="flex flex-col gap-2.5">
                  <legend className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#6b6b6b]">Permisos</legend>
                  {API_KEY_SCOPES.map((scope) => (
                    <label key={scope} className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-[var(--adm-line)] p-3 hover:border-black">
                      <input
                        type="checkbox"
                        checked={scopes.includes(scope)}
                        onChange={() => toggle(scope)}
                        className="mt-0.5 h-4 w-4 flex-none accent-black"
                      />
                      <span className="flex flex-col">
                        <span className="text-[13px] font-semibold">{SCOPE_INFO[scope].label}</span>
                        <span className="text-xs text-[var(--adm-faint)]">{SCOPE_INFO[scope].hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>

                <label className="flex flex-col gap-2">
                  <span className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#6b6b6b]">
                    Expiración (opcional)
                  </span>
                  <input
                    type="date"
                    value={expiry}
                    min={minDate}
                    onChange={(e) => setExpiry(e.target.value)}
                    className="h-[46px] rounded-[12px] border border-[var(--adm-border-input)] bg-white px-3.5 text-sm"
                  />
                  <span className="text-xs text-[var(--adm-faint)]">Vacío = no expira. Vence al final del día elegido.</span>
                </label>

                {error ? (
                  <p role="alert" className="text-xs font-semibold text-[#b42318]">
                    {error}
                  </p>
                ) : null}

                <div className="mt-0.5 flex items-center justify-end gap-2.5 border-t border-[var(--adm-line-soft)] pt-4">
                  <button
                    type="button"
                    onClick={close}
                    className="h-[42px] cursor-pointer rounded-full border border-[var(--adm-border-input)] bg-white px-5 text-[13px] font-semibold hover:border-black"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="h-[42px] cursor-pointer rounded-full bg-black px-[22px] text-[13px] font-semibold text-white transition-colors hover:bg-[var(--adm-hover)] disabled:opacity-60"
                  >
                    {isPending ? "Creando…" : "Crear llave"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
