"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { revokeApiKey } from "@/lib/admin/api";

// Revocar corta el acceso de inmediato y no se deshace: pide confirmación.
export function RevokeApiKeyButton({ apiKeyId, name }: { apiKeyId: string; name: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function run() {
    startTransition(async () => {
      const result = await revokeApiKey(apiKeyId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  }

  if (confirming) {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <span className="max-w-[220px] text-right text-[11px] font-semibold text-[#b42318]">
          {error ?? `«${name}» dejará de funcionar de inmediato. No se puede deshacer.`}
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={isPending}
            onClick={run}
            className="h-[30px] cursor-pointer rounded-full border border-[#b42318] bg-white px-3 text-xs font-semibold text-[#b42318] disabled:opacity-50"
          >
            {isPending ? "Revocando…" : "Revocar"}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              setConfirming(false);
              setError(null);
            }}
            className="h-[30px] cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-3 text-xs font-semibold hover:border-black"
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className="h-[30px] cursor-pointer rounded-full border border-[var(--adm-line)] bg-white px-[13px] text-xs font-semibold transition-colors hover:border-black"
    >
      Revocar
    </button>
  );
}
