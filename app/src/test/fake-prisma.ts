/**
 * Minimal in-memory stand-in for the Prisma client, for unit tests that need no database.
 * Supports flat `where` filters (equality, in/notIn/lt/lte/gt/gte/not, OR/AND), and the
 * handful of model methods the libraries under test use. `select` is ignored; `include` resolves
 * single-row relations by their `<name>Id` foreign key (see RELATION_MODEL).
 */
const RELATION_MODEL: Record<string, string> = { parentUser: "user", homeSchool: "organisation" };
/** One-to-many includes: relation name -> child model and its foreign key. */
const HAS_MANY: Record<string, { model: string; fk: string }> = { contributions: { model: "reviewContribution", fk: "reviewPackId" } };
type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

let idCounter = 0;

function eq(a: unknown, b: unknown) {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function cmp(a: unknown, b: unknown) {
  const x = a instanceof Date ? a.getTime() : (a as number);
  const y = b instanceof Date ? b.getTime() : (b as number);
  return x - y;
}

function matchValue(actual: unknown, cond: unknown): boolean {
  if (cond === undefined) return true;
  if (cond === null || typeof cond !== "object" || cond instanceof Date) {
    return eq(actual ?? null, cond);
  }
  const c = cond as Record<string, unknown>;
  for (const [op, v] of Object.entries(c)) {
    if (v === undefined) continue;
    switch (op) {
      case "equals":
        if (!eq(actual ?? null, v)) return false;
        break;
      case "not":
        if (matchValue(actual, v)) return false;
        break;
      case "in":
        if (!(v as unknown[]).some((x) => eq(actual, x))) return false;
        break;
      case "notIn":
        if ((v as unknown[]).some((x) => eq(actual, x))) return false;
        break;
      case "lt":
        if (actual == null || cmp(actual, v) >= 0) return false;
        break;
      case "lte":
        if (actual == null || cmp(actual, v) > 0) return false;
        break;
      case "gt":
        if (actual == null || cmp(actual, v) <= 0) return false;
        break;
      case "gte":
        if (actual == null || cmp(actual, v) < 0) return false;
        break;
      default:
        throw new Error(`fake-prisma: unsupported filter operator "${op}"`);
    }
  }
  return true;
}

export function matches(row: Row, where?: Where): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (key === "OR") {
      if (!(cond as Where[]).some((w) => matches(row, w))) return false;
    } else if (key === "AND") {
      if (!(cond as Where[]).every((w) => matches(row, w))) return false;
    } else if (key.includes("_") && cond && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond) && !Object.keys(cond).some((k) => ["in", "notIn", "lt", "lte", "gt", "gte", "not", "equals"].includes(k))) {
      // compound unique, e.g. pupilId_userId: { pupilId, userId }
      if (!matches(row, cond as Where)) return false;
    } else if (!matchValue(row[key], cond)) {
      return false;
    }
  }
  return true;
}

type Lookup = (model: string) => Row[];

function withIncludes(row: Row, include: Record<string, unknown> | undefined, lookup: Lookup): Row {
  if (!include) return row;
  const out: Row = { ...row };
  for (const key of Object.keys(include)) {
    const many = HAS_MANY[key];
    if (many) {
      out[key] = lookup(many.model).filter((r) => r[many.fk] === row.id);
      continue;
    }
    const fk = row[`${key}Id`];
    const model = RELATION_MODEL[key] ?? key;
    out[key] = lookup(model).find((r) => r.id === fk) ?? null;
  }
  return out;
}

function makeModel(rows: Row[], lookup: Lookup) {
  const find = (where?: Where) => rows.find((r) => matches(r, where)) ?? null;
  return {
    rows,
    async findUnique(args: { where: Where; include?: Record<string, unknown> }) {
      const r = find(args.where);
      return r && withIncludes(r, args.include, lookup);
    },
    async findUniqueOrThrow(args: { where: Where; include?: Record<string, unknown> }) {
      const r = find(args.where);
      if (!r) throw Object.assign(new Error("No record found"), { code: "P2025" });
      return withIncludes(r, args.include, lookup);
    },
    async findFirst(args: { where?: Where; orderBy?: Record<string, "asc" | "desc"> } = {}) {
      let list = rows.filter((r) => matches(r, args.where));
      if (args.orderBy) {
        const [[k, dir]] = Object.entries(args.orderBy);
        list = [...list].sort((a, b) => (dir === "desc" ? -1 : 1) * cmp(a[k], b[k]));
      }
      return list[0] ?? null;
    },
    async findFirstOrThrow(args: { where?: Where } = {}) {
      const r = find(args.where);
      if (!r) throw Object.assign(new Error("No record found"), { code: "P2025" });
      return r;
    },
    async findMany(args: { where?: Where; include?: Record<string, unknown> } = {}) {
      return rows.filter((r) => matches(r, args.where)).map((r) => withIncludes(r, args.include, lookup));
    },
    async count(args: { where?: Where } = {}) {
      return rows.filter((r) => matches(r, args.where)).length;
    },
    async create(args: { data: Row }) {
      const row: Row = { id: `fake_${++idCounter}`, createdAt: new Date(), ...args.data };
      rows.push(row);
      return row;
    },
    async update(args: { where: Where; data: Row }) {
      const r = find(args.where);
      if (!r) throw Object.assign(new Error("Record to update not found"), { code: "P2025" });
      Object.assign(r, stripUndefined(args.data));
      return r;
    },
    async updateMany(args: { where?: Where; data: Row }) {
      const hit = rows.filter((r) => matches(r, args.where));
      for (const r of hit) Object.assign(r, stripUndefined(args.data));
      return { count: hit.length };
    },
    async upsert(args: { where: Where; create: Row; update: Row }) {
      const r = find(args.where);
      if (r) {
        Object.assign(r, stripUndefined(args.update));
        return r;
      }
      const row: Row = { id: `fake_${++idCounter}`, createdAt: new Date(), ...args.create };
      rows.push(row);
      return row;
    },
    async delete(args: { where: Where }) {
      const i = rows.findIndex((r) => matches(r, args.where));
      if (i < 0) throw new Error("Record to delete does not exist");
      return rows.splice(i, 1)[0];
    },
    async deleteMany(args: { where?: Where } = {}) {
      let n = 0;
      for (let i = rows.length - 1; i >= 0; i--) {
        if (matches(rows[i], args.where)) {
          rows.splice(i, 1);
          n++;
        }
      }
      return { count: n };
    },
  };
}

function stripUndefined(data: Row) {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}

export type FakePrisma = Record<string, ReturnType<typeof makeModel>> & {
  $transaction: (arg: unknown) => Promise<unknown>;
  reset: () => void;
};

export function createFakePrisma(): FakePrisma {
  const tables = new Map<string, Row[]>();
  const models = new Map<string, ReturnType<typeof makeModel>>();
  const target = {} as FakePrisma;
  const lookup: Lookup = (model) => (proxy as unknown as Record<string, { rows: Row[] }>)[model].rows;
  const proxy: FakePrisma = new Proxy(target, {
    get(_t, prop: string) {
      if (prop === "$transaction") {
        return async (arg: unknown) =>
          typeof arg === "function" ? (arg as (tx: FakePrisma) => unknown)(proxy) : Promise.all(arg as unknown[]);
      }
      if (prop === "reset") {
        return () => {
          tables.clear();
          models.clear();
        };
      }
      if (prop === "then") return undefined;
      if (!models.has(prop)) {
        const rows: Row[] = [];
        tables.set(prop, rows);
        models.set(prop, makeModel(rows, lookup));
      }
      return models.get(prop);
    },
  });
  return proxy;
}
