import { ExamsDashboard } from "@/components/exams-dashboard";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
      <section className="mb-6 rounded-2xl border border-white/30 bg-white/70 p-6 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">Painel de Exames</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900 md:text-4xl">Acompanhamento de sangue ao longo do tempo</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 md:text-base">
          Visualize os exames escaneados, compare cada item do hemograma por data e veja rapidamente se houve melhora
          ou piora nos resultados.
        </p>
      </section>
      <ExamsDashboard />
    </main>
  );
}
