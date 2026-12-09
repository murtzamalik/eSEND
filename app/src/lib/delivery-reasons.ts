/**
 * Why a session was not delivered as scheduled (C9), and who it is attributed to (F4).
 * "EXTERNAL" reasons record that an outside service did not provide the session, so it is
 * not counted against the school.
 */
export type Responsibility = "SCHOOL" | "EXTERNAL" | "PUPIL" | "CLOSURE";

export const DELIVERY_REASONS = {
  STAFF_ABSENT: { label: "School staff absent", responsibility: "SCHOOL" },
  STAFF_REDEPLOYED: { label: "Staff redeployed to other duties", responsibility: "SCHOOL" },
  ROOM_OR_RESOURCES: { label: "Room or resources unavailable", responsibility: "SCHOOL" },
  TIME_CUT_SHORT: { label: "Session cut short", responsibility: "SCHOOL" },
  PUPIL_ABSENT: { label: "Pupil absent", responsibility: "PUPIL" },
  PUPIL_UNABLE: { label: "Pupil unable or unwilling to take part", responsibility: "PUPIL" },
  EXTERNAL_DID_NOT_ATTEND: { label: "External service did not attend", responsibility: "EXTERNAL" },
  EXTERNAL_NOT_COMMISSIONED: { label: "External service not commissioned or not yet started", responsibility: "EXTERNAL" },
  SCHOOL_CLOSED: { label: "School closed or trip", responsibility: "CLOSURE" },
  DELIVERED_DIFFERENTLY: { label: "Delivered differently from the schedule", responsibility: "SCHOOL" },
  OTHER: { label: "Other (see note)", responsibility: "SCHOOL" },
} as const satisfies Record<string, { label: string; responsibility: Responsibility }>;

export type DeliveryReason = keyof typeof DELIVERY_REASONS;

export function isDeliveryReason(v: unknown): v is DeliveryReason {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(DELIVERY_REASONS, v);
}

/** A readable label for a stored reason; older free-text reasons are shown as written. */
export function reasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return isDeliveryReason(reason) ? DELIVERY_REASONS[reason].label : reason;
}

export function reasonResponsibility(reason: string | null | undefined): Responsibility | null {
  return isDeliveryReason(reason) ? DELIVERY_REASONS[reason].responsibility : null;
}
