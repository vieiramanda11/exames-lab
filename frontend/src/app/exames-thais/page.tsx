import { ExamsDashboard } from "@/components/exams-dashboard";
import { OfflineSupport } from "@/components/offline-support";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Exames da Thais",
  description: "Historico e comparativo de exames laboratoriais.",
};

export default function ExamesThaisPage() {
  return (
    <>
      <OfflineSupport />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
        <section className="mb-6 rounded-2xl border border-white/30 bg-white/70 p-6 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Painel de Exames</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900 md:text-4xl">Exames da Thais</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 md:text-base">
            Historico, tendencias e comparativo dos resultados laboratoriais ao longo do tempo.
          </p>
        </section>
        <ExamsDashboard staticJsonUrl="/exams.json" />
      </main>
    </>
  );
}
