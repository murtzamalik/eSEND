import type { Pupil } from "@prisma/client";
import { ageYears, displayName, formatDob } from "@/lib/pupils";
import { Badge, Card } from "@/components/ui/primitives";

type PupilLike = Pick<
  Pupil,
  | "legalName"
  | "preferredName"
  | "dateOfBirth"
  | "upn"
  | "admissionNumber"
  | "sex"
  | "yearGroup"
  | "tutorGroup"
  | "homeLanguage"
  | "senStatus"
  | "startDate"
  | "status"
>;

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{label}</dt>
      <dd className="mt-0.5 text-sm text-[var(--ink)]">{value || "—"}</dd>
    </div>
  );
}

export function PupilIdentityCard({ pupil }: { pupil: PupilLike }) {
  const senTone =
    pupil.senStatus === "EHCP" ? "info" : pupil.senStatus === "SEN_SUPPORT" ? "warn" : "neutral";
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Pupil identity</p>
          <h2 className="mt-1 font-display text-xl font-semibold tracking-tight">{displayName(pupil)}</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            DOB {formatDob(new Date(pupil.dateOfBirth))} · age {ageYears(new Date(pupil.dateOfBirth))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={pupil.status === "ACTIVE" ? "ok" : "neutral"}>{pupil.status}</Badge>
          {pupil.senStatus && (
            <Badge tone={senTone as "info" | "warn" | "neutral"}>
              {pupil.senStatus.replaceAll("_", " ")}
            </Badge>
          )}
        </div>
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Legal name" value={pupil.legalName} />
        <Field label="Preferred name" value={pupil.preferredName} />
        <Field label="UPN" value={pupil.upn} />
        <Field label="Admission no." value={pupil.admissionNumber} />
        <Field label="Sex" value={pupil.sex} />
        <Field label="Year group" value={pupil.yearGroup} />
        <Field label="Tutor / class" value={pupil.tutorGroup} />
        <Field label="Home language" value={pupil.homeLanguage} />
        <Field
          label="Start at school"
          value={pupil.startDate ? formatDob(new Date(pupil.startDate)) : null}
        />
      </dl>
    </Card>
  );
}

export function PupilListMeta({ pupil }: { pupil: PupilLike }) {
  const bits = [
    pupil.yearGroup,
    pupil.tutorGroup ? `Class ${pupil.tutorGroup}` : null,
    pupil.upn ? `UPN ${pupil.upn}` : null,
    pupil.senStatus ? pupil.senStatus.replaceAll("_", " ") : null,
  ].filter(Boolean);
  return <p className="text-sm text-[var(--ink-muted)]">{bits.join(" · ") || "No year group set"}</p>;
}
