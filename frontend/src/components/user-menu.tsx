"use client";

import { useCurrentUser } from "@/lib/current-user";

export function UserMenu() {
  const user = useCurrentUser();
  if (!user) return null;

  return (
    <div className="mx-auto flex w-full max-w-6xl items-center justify-end gap-3 px-4 pt-4 md:px-8">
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
  );
}
