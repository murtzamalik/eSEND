import Link from "next/link";

export default function Home() {
  return (
    <main className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(15,118,110,0.18),transparent_45%),radial-gradient(circle_at_80%_0%,rgba(14,116,144,0.16),transparent_40%)]" />
      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-10 lg:px-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--accent)] font-display text-xl font-bold text-white shadow-lift">
              e
            </span>
            <span className="font-display text-xl font-semibold tracking-tight text-[var(--ink)]">eSEND</span>
          </div>
          <Link
            href="/login"
            className="rounded-xl border border-[var(--line)] bg-white/80 px-4 py-2 text-sm font-medium shadow-soft backdrop-blur transition hover:border-[var(--accent-muted)]"
          >
            Sign in
          </Link>
        </header>

        <section className="mt-16 grid flex-1 items-center gap-12 lg:mt-0 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rise-in max-w-xl">
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">UK EHCP live delivery</p>
            <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight text-[var(--ink)] sm:text-5xl lg:text-6xl">
              eSEND
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-[var(--ink-muted)]">
              The live record of provision and impact. The official plan stays authoritative — school delivery links to it and never overwrites it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white shadow-lift transition hover:bg-[var(--accent-strong)]"
              >
                Enter workspace
              </Link>
              <Link
                href="/docs/pilot"
                className="inline-flex h-12 items-center rounded-xl border border-[var(--line)] bg-white/80 px-5 text-sm font-semibold text-[var(--ink)] shadow-soft backdrop-blur"
              >
                Pilot readiness
              </Link>
            </div>
          </div>

          <div className="fade-slide relative rounded-[28px] border border-white/60 bg-white/70 p-6 shadow-lift backdrop-blur-md">
            <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-[var(--accent)]/15 blur-2xl" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-faint)]">Today at a glance</p>
            <div className="mt-4 space-y-3">
              {[
                { title: "My Day capture", body: "3-tap logging for expected sessions" },
                { title: "Approval queue", body: "SENCo review before family visibility" },
                { title: "Two-layer plan", body: "LA amends only · school record separate" },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                  <p className="font-medium text-[var(--ink)]">{item.title}</p>
                  <p className="text-sm text-[var(--ink-muted)]">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
