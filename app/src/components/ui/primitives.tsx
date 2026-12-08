import { forwardRef } from "react";

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export const Button = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "ghost" | "danger" | "soft";
    size?: "sm" | "md" | "lg";
  }
>(function Button({ className, variant = "primary", size = "md", ...props }, ref) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50 disabled:pointer-events-none";
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-10 px-4 text-sm",
    lg: "h-12 px-5 text-base",
  };
  const variants = {
    primary: "bg-[var(--accent)] text-white shadow-sm hover:bg-[var(--accent-strong)]",
    secondary: "border border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-2)]",
    soft: "bg-[var(--accent-soft)] text-[var(--accent-strong)] hover:bg-[var(--accent-soft-2)]",
    ghost: "text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]",
    danger: "border border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100",
  };
  return (
    <button ref={ref} className={cn(base, sizes[size], variants[variant], className)} {...props} />
  );
});

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3.5 text-sm text-[var(--ink)] shadow-sm placeholder:text-[var(--ink-faint)] focus:border-[var(--accent)] focus:outline-none focus:ring-4 focus:ring-[var(--accent-ring)]",
        props.className
      )}
    />
  );
}

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-[var(--ink)]">
      {children}
    </label>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ok" | "warn" | "danger" | "info";
}) {
  const tones = {
    neutral: "bg-[var(--surface-2)] text-[var(--ink-muted)]",
    ok: "bg-emerald-50 text-emerald-800",
    warn: "bg-amber-50 text-amber-900",
    danger: "bg-rose-50 text-rose-900",
    info: "bg-sky-50 text-sky-900",
  };
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone])}>
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  interactive,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-sm)]",
        interactive && "transition hover:border-[var(--accent-muted)] hover:shadow-[var(--shadow-md)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "danger" | "ok";
}) {
  const valueTone =
    tone === "danger" ? "text-rose-800" : tone === "ok" ? "text-emerald-800" : "text-[var(--ink)]";
  return (
    <Card className="p-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-faint)]">{label}</div>
      <div className={cn("mt-2 font-display text-3xl font-semibold tracking-tight", valueTone)}>{value}</div>
      {hint && <p className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</p>}
    </Card>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-2)]/60 px-6 py-10 text-center">
      <p className="font-medium text-[var(--ink)]">{title}</p>
      {body && <p className="mt-1 text-sm text-[var(--ink-muted)]">{body}</p>}
    </div>
  );
}
