import { Component, type ErrorInfo, type ReactNode } from "react";

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
};

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Dashboard render error:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#070b12] px-4 text-slate-100">
          <section className="w-full max-w-lg rounded-2xl border border-rose-500/20 bg-[#0f1117] p-6 shadow-2xl">
            <div className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-rose-300">Dashboard Error</div>
            <h1 className="text-2xl font-bold text-white">Dashboard gagal dirender.</h1>
            <p className="mt-3 text-sm leading-6 text-slate-400">
              Refresh halaman setelah perbaikan lokal selesai. Detail error sudah dicatat di console.
            </p>
            <pre className="mt-4 max-h-40 overflow-auto rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-rose-100">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-brand-cyan px-4 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-cyan-300"
            >
              Reload
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
