import { prisma } from "./db";
import type { Role, Prisma } from "@prisma/client";

export async function writeAudit(input: {
  tenantId?: string | null;
  actorId?: string | null;
  actorRole?: Role | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}) {
  return prisma.auditEvent.create({
    data: {
      tenantId: input.tenantId ?? undefined,
      actorId: input.actorId ?? undefined,
      actorRole: input.actorRole ?? undefined,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? undefined,
      beforeJson: (input.before as Prisma.InputJsonValue) ?? undefined,
      afterJson: (input.after as Prisma.InputJsonValue) ?? undefined,
      ip: input.ip ?? undefined,
    },
  });
}
