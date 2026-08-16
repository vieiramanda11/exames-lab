import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Painel de Exames de Sangue",
  description: "Acompanhe seus exames de sangue ao longo do tempo.",
};

interface Props {
  searchParams: Promise<{ returnTo?: string }>;
}

export default async function LandingPage({ searchParams }: Props) {
  const { returnTo = "/" } = await searchParams;
  const encodedReturnTo = encodeURIComponent(returnTo);
  const dbConnection = process.env.AUTH0_DB_CONNECTION ?? "Username-Password-Authentication";
  const encodedConnection = encodeURIComponent(dbConnection);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-lg">
        <div className="rounded-2xl border border-white/30 bg-white/70 p-10 shadow-xl shadow-slate-300/20 backdrop-blur-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">
            Painel de Exames
          </p>
          <h1 className="mt-3 text-3xl font-semibold text-slate-900">
            Acompanhe seus exames de sangue ao longo do tempo
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Envie seus laudos em PDF e visualize tendências, valores de referência e comparativos
            por data — tudo em um só lugar.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href={`/auth/login?screen_hint=signup&connection=${encodedConnection}&returnTo=${encodedReturnTo}`}
              className="flex-1 rounded-lg bg-teal-700 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Criar conta
            </a>
            <a
              href={`/auth/login?returnTo=${encodedReturnTo}`}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
            >
              Entrar
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
