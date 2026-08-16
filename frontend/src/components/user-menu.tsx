"use client";

import {
  createInvite,
  listInvites,
  listSharingAccesses,
  revokeInvite,
  type ShareInvite,
  type SharingAccessList,
} from "@/lib/api";
import { useCurrentUser } from "@/lib/current-user";
import { buildInviteLink, formatDateTime, mapApiError } from "@/lib/user-menu.helpers";
import { useEffect, useMemo, useState } from "react";

export function UserMenu() {
  const user = useCurrentUser();

  const [invites, setInvites] = useState<ShareInvite[]>([]);
  const [accesses, setAccesses] = useState<SharingAccessList>({ granted: [], received: [] });
  const [origin, setOrigin] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!user) return null;

  async function loadData() {
    setIsLoading(true);
    setError("");

    try {
      const [nextInvites, nextAccesses] = await Promise.all([listInvites(), listSharingAccesses()]);
      setInvites(nextInvites);
      setAccesses(nextAccesses);
    } catch (loadError) {
      setError(mapApiError(loadError, "Nao foi possivel carregar compartilhamentos."));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
    void loadData();
  }, []);

  const activeInvites = useMemo(() => invites.filter((invite) => !invite.revokedAt), [invites]);

  async function handleCreateInvite() {
    setIsBusy(true);
    setError("");
    setSuccess("");
    try {
      const invite = await createInvite();
      setSuccess("Link de compartilhamento criado com expiracao de 7 dias.");
      setInvites((current) => [invite, ...current]);
    } catch (createError) {
      setError(mapApiError(createError, "Nao foi possivel criar link de compartilhamento."));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    setIsBusy(true);
    setError("");
    setSuccess("");
    try {
      const updated = await revokeInvite(inviteId);
      setInvites((current) => current.map((invite) => (invite.id === inviteId ? updated : invite)));
      setSuccess("Link revogado.");
    } catch (revokeError) {
      setError(mapApiError(revokeError, "Nao foi possivel revogar link."));
    } finally {
      setIsBusy(false);
    }
  }

  async function copyInviteLink(token: string) {
    try {
      const url = buildInviteLink(token, origin);
      await navigator.clipboard.writeText(url);
      setSuccess("Link copiado.");
      setError("");
    } catch {
      setError("Nao foi possivel copiar link.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4 md:px-8">
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm text-slate-700">
          {user.name}
          {user.role === "doctor" && (
            <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">
              Medico(a)
            </span>
          )}
        </span>
        <a
          href="/auth/logout"
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
        >
          Sair
        </a>
      </div>

      <details className="mt-3 rounded-xl border border-slate-200 bg-white/90 p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800">
          Compartilhar exames
        </summary>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <h3 className="text-sm font-semibold text-slate-900">Links de compartilhamento</h3>
            <p className="mt-1 text-xs text-slate-500">
              Gere um link, envie para a pessoa e ela so precisa clicar para solicitar acesso.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleCreateInvite()}
                className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
              >
                Criar link
              </button>
              <button
                type="button"
                disabled={isBusy || isLoading}
                onClick={() => void loadData()}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 disabled:opacity-60"
              >
                Recarregar
              </button>
            </div>

            <ul className="mt-3 space-y-2 text-xs">
              {activeInvites.slice(0, 5).map((invite) => {
                const link = buildInviteLink(invite.token, origin);

                return (
                  <li key={invite.id} className="rounded-md border border-slate-200 bg-white p-2">
                    <p className="break-all text-[11px] text-slate-700">{link}</p>
                    <p className="mt-1 text-slate-500">Expira: {invite.expiresAt ? formatDateTime(invite.expiresAt) : "sem expiracao"}</p>
                    <p className="text-slate-500">Aceites: {invite.acceptedCount}</p>
                    <div className="mt-1 flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void copyInviteLink(invite.token)}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700"
                      >
                        Copiar link
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRevokeInvite(invite.id)}
                        className="rounded border border-rose-200 px-2 py-1 text-[11px] text-rose-700"
                      >
                        Revogar
                      </button>
                    </div>
                  </li>
                );
              })}
              {!activeInvites.length && <li className="text-slate-500">Nenhum link ativo.</li>}
            </ul>
          </section>

          <section className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <h3 className="text-sm font-semibold text-slate-900">Resumo de acessos</h3>
            <p className="mt-1 text-xs text-slate-500">Pessoas com acesso aos seus exames e exames compartilhados com voce.</p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-slate-700">Quem pode ver meus exames</p>
                <p className="mt-1 text-xs text-slate-500">{accesses.granted.length}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700">Exames compartilhados comigo</p>
                <p className="mt-1 text-xs text-slate-500">{accesses.received.length}</p>
              </div>
            </div>

            {accesses.granted.length > 0 ? (
              <ul className="mt-3 space-y-1 text-xs">
                {accesses.granted.slice(0, 5).map((access) => (
                  <li key={access.id} className="rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-700">
                    {access.viewer.name} ({access.viewer.email})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Ainda ninguem aceitou seus links.</p>
            )}
          </section>
        </div>

        {isLoading && <p className="mt-3 text-xs text-slate-500">Carregando...</p>}
        {error && <p className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        {success && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{success}</p>}
      </details>
    </div>
  );
}
