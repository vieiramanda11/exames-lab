"use client";

import { acceptInvite } from "@/lib/api";
import { mapApiError } from "@/lib/user-menu.helpers";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Status = "loading" | "success" | "error";

export default function InvitePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState("Validando link de compartilhamento...");
  const hasStarted = useRef(false);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    if (!token) {
      setStatus("error");
      setMessage("Link invalido. Verifique e tente novamente.");
      return;
    }

    void (async () => {
      try {
        await acceptInvite(decodeURIComponent(token));
        setStatus("success");
        setMessage("Acesso liberado com sucesso. Agora voce pode ver os exames compartilhados.");
      } catch (error) {
        setStatus("error");
        setMessage(mapApiError(error, "Nao foi possivel aceitar este convite."));
      }
    })();
  }, [token]);

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-3xl items-center justify-center px-4 py-10 md:px-8">
      <section className="w-full rounded-2xl border border-white/40 bg-white/90 p-8 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Compartilhamento</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Acesso a exames</h1>

        <p
          className={`mt-4 text-sm ${
            status === "success" ? "text-emerald-700" : status === "error" ? "text-rose-700" : "text-slate-600"
          }`}
        >
          {message}
        </p>

        {status === "loading" ? (
          <div className="mt-5 h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" />
        ) : null}

        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            Ir para o painel
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
          >
            Voltar
          </Link>
        </div>
      </section>
    </main>
  );
}
