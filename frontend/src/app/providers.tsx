"use client";

import { Auth0Provider, useUser } from "@auth0/nextjs-auth0/client";
import { AccessTokenError } from "@auth0/nextjs-auth0/errors";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { ApiError, apiFetch, type CurrentUser, type UserRole } from "@/lib/api";
import { CurrentUserContext } from "@/lib/current-user";

const Spinner = () => (
  <div className="flex min-h-screen items-center justify-center">
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" />
  </div>
);

/**
 * Blocks the app until the backend user is loaded; on the first login
 * (onboardedAt is null) shows the role-selection screen.
 */
function OnboardingGate({ children }: { children: ReactNode }) {
  const { user, isLoading } = useUser();
  const [me, setMe] = useState<CurrentUser | null>(null);
  const [error, setError] = useState("");
  const [isAuthError, setIsAuthError] = useState(false);

  useEffect(() => {
    if (isLoading || !user) return;
    apiFetch<CurrentUser>("/users/me")
      .then(setMe)
      .catch((loadError) => {
        const unauthorized =
          loadError instanceof AccessTokenError ||
          (loadError instanceof ApiError && loadError.statusCode === 401);
        setIsAuthError(unauthorized);
        setError(
          unauthorized
            ? "Sua sessao nao possui um token valido para esta API. Entre novamente para renovar o acesso."
            : "Nao foi possivel carregar seu perfil.",
        );
      });
  }, [user, isLoading]);

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <h1 className="text-xl font-semibold text-slate-800">Algo deu errado</h1>
        <p className="text-sm text-slate-500">{error}</p>
        <a
          href={isAuthError ? "/auth/login?returnTo=/" : "/auth/logout"}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-700"
        >
          {isAuthError ? "Renovar sessao" : "Sair"}
        </a>
      </div>
    );
  }

  if (isLoading || (user && !me)) return <Spinner />;

  if (me && !me.onboardedAt) {
    return <OnboardingScreen onDone={setMe} />;
  }

  return <CurrentUserContext.Provider value={me}>{children}</CurrentUserContext.Provider>;
}

function OnboardingScreen({ onDone }: { onDone: (user: CurrentUser) => void }) {
  const [role, setRole] = useState<UserRole>("patient");
  const [crm, setCrm] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setIsSaving(true);
    setError("");
    try {
      const updated = await apiFetch<CurrentUser>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          role,
          ...(role === "doctor" && crm.trim() ? { crm: crm.trim() } : {}),
        }),
      });
      onDone(updated);
    } catch {
      setError("Nao foi possivel salvar. Tente novamente.");
      setIsSaving(false);
    }
  }

  const roleCard = (value: UserRole, title: string, description: string) => (
    <button
      type="button"
      onClick={() => setRole(value)}
      className={`flex-1 rounded-2xl border p-5 text-left transition ${
        role === value
          ? "border-teal-600 bg-teal-50 shadow-md"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <p className="font-semibold text-slate-900">{title}</p>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
    </button>
  );

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/30 bg-white/80 p-8 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">
          Bem-vindo(a)
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Como voce vai usar o painel?</h1>
        <p className="mt-2 text-sm text-slate-600">
          Isso ajusta como seu perfil aparece. Voce podera compartilhar seus exames com quem quiser
          — medico ou nao.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {roleCard("patient", "Sou paciente", "Quero acompanhar meus proprios exames.")}
          {roleCard("doctor", "Sou medico(a)", "Vou acompanhar exames de pacientes.")}
        </div>

        {role === "doctor" && (
          <label className="mt-4 block text-sm text-slate-700">
            CRM (opcional)
            <input
              value={crm}
              onChange={(event) => setCrm(event.target.value)}
              placeholder="123456/SP"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </label>
        )}

        {error && <p className="mt-4 text-sm text-rose-700">{error}</p>}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={isSaving}
          className="mt-6 w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
        >
          {isSaving ? "Salvando..." : "Continuar"}
        </button>
      </div>
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/exames-thais") {
    return children;
  }

  return (
    <Auth0Provider>
      <OnboardingGate>{children}</OnboardingGate>
    </Auth0Provider>
  );
}
