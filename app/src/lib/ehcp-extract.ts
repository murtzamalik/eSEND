import { strFromU8, unzipSync } from "fflate";

/**
 * Reads an uploaded EHC plan (Word .docx, PDF or plain text) and pulls out the statutory
 * sections A–K, the plan details, Section E outcomes and Section F/G/H provision.
 *
 * Extraction is a draft for a person to check against the original: every result carries
 * flags, and nothing is activated until someone with plan rights confirms it.
 * Word tables give the most reliable result; PDF and text lose table structure, so items
 * are grouped heuristically and flagged as lower confidence.
 */

export type Block = { type: "p"; text: string } | { type: "table"; rows: string[][] };
export type SourceFormat = "docx" | "pdf" | "text";
export type Confidence = "high" | "medium" | "low";

export type ExtractedProvision = {
  section: string;
  itemRef: string;
  wording: string;
  frequencyText?: string;
  providedByText?: string;
};

export type ExtractedOutcome = {
  itemRef: string;
  wording: string;
  measureMethod?: string;
  reviewPoint?: string;
};

export type ExtractedPlan = {
  format?: SourceFormat;
  confidence?: Confidence;
  ehcpReference?: string;
  localAuthority?: string;
  childName?: string;
  dateOfBirth?: string;
  planStartDate?: string;
  lastReviewDate?: string;
  sections?: Record<string, string>;
  provisions: ExtractedProvision[];
  outcomes: ExtractedOutcome[];
  flags: string[];
};

export const MAX_PLAN_BYTES = 20 * 1024 * 1024;
const MAX_DOCX_XML_BYTES = 50 * 1024 * 1024;

export class PlanFileError extends Error {
  constructor(public code: "UNSUPPORTED_FILE" | "PARSE_FAILED" | "TOO_LARGE", message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------- file -> blocks

function decodeXml(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function clean(s: string) {
  return s
    .replace(/[‘’ʼ]/g, "'")
    .replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}

function paragraphText(xml: string) {
  const withBreaks = xml.replace(/<w:tab\/>/g, " ").replace(/<w:(br|cr)\/>/g, "\n");
  const parts = withBreaks.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|\n/g) || [];
  return clean(decodeXml(parts.map((p) => (p === "\n" ? "\n" : p.replace(/<[^>]+>/g, ""))).join("")));
}

export function docxBlocks(bytes: Uint8Array): Block[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => f.name === "word/document.xml" && f.originalSize < MAX_DOCX_XML_BYTES,
    });
  } catch {
    throw new PlanFileError("PARSE_FAILED", "Could not open the Word document");
  }
  const doc = files["word/document.xml"];
  if (!doc) throw new PlanFileError("PARSE_FAILED", "Not a Word document (no document body found)");
  const xml = strFromU8(doc);
  const body = xml.slice(xml.indexOf("<w:body"), xml.lastIndexOf("</w:body>"));
  const blocks: Block[] = [];
  const re = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  for (const m of body.matchAll(re)) {
    const chunk = m[0];
    if (chunk.startsWith("<w:tbl>")) {
      const rows = (chunk.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g) || []).map((tr) =>
        (tr.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map((tc) =>
          (tc.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || []).map(paragraphText).filter(Boolean).join("\n")
        )
      );
      if (rows.length) blocks.push({ type: "table", rows });
    } else {
      const text = paragraphText(chunk);
      if (text) blocks.push({ type: "p", text });
    }
  }
  return blocks;
}

export function textBlocks(text: string): Block[] {
  return text
    .split(/\r?\n/)
    .map(clean)
    .filter(Boolean)
    .map((t) => ({ type: "p" as const, text: t }));
}

async function pdfBlocks(bytes: Uint8Array): Promise<Block[]> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    return textBlocks((text as string[]).join("\n"));
  } catch {
    throw new PlanFileError("PARSE_FAILED", "Could not read text from the PDF");
  }
}

export async function documentBlocks(
  filename: string,
  bytes: Buffer
): Promise<{ blocks: Block[]; format: SourceFormat }> {
  if (bytes.length > MAX_PLAN_BYTES) throw new PlanFileError("TOO_LARGE", "Plan file is larger than 20 MB");
  const name = filename.toLowerCase();
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isPdf = bytes.subarray(0, 5).toString("latin1") === "%PDF-";
  if (name.endsWith(".docx")) {
    if (!isZip) throw new PlanFileError("PARSE_FAILED", "File is not a valid .docx");
    return { blocks: docxBlocks(bytes), format: "docx" };
  }
  if (name.endsWith(".pdf")) {
    if (!isPdf) throw new PlanFileError("PARSE_FAILED", "File is not a valid PDF");
    return { blocks: await pdfBlocks(bytes), format: "pdf" };
  }
  if (name.endsWith(".txt")) {
    if (isZip || isPdf || bytes.includes(0)) throw new PlanFileError("PARSE_FAILED", "File is not plain text");
    return { blocks: textBlocks(bytes.toString("utf8")), format: "text" };
  }
  throw new PlanFileError("UNSUPPORTED_FILE", "Upload the plan as .docx, .pdf or .txt (save .doc files as .docx)");
}

// ---------------------------------------------------------------- blocks -> plan

const SECTION_RE = /^section\s+([a-k])(?:\s*1)?(?:\s+and\s+h\s*2)?\b\s*[:.\-–—]?/i;

const DETAIL_LABELS: Array<[keyof ExtractedPlan, RegExp]> = [
  ["childName", /^(child(\/young person)?'?s|young person'?s|pupil'?s)\s+name\b/i],
  ["dateOfBirth", /^date\s+of\s+birth\b/i],
  ["localAuthority", /^local\s+authority\b/i],
  ["ehcpReference", /^(ehc(p)?\s+)?plan\s+reference\b|^ehcp?\s+reference\b/i],
  ["planStartDate", /^plan\s+start\s+date\b/i],
  ["lastReviewDate", /^date\s+of\s+last\s+review\b/i],
];

const FREQUENCY_RE =
  /\b(\d+(\.\d+)?\s*(x|×|times)\s*\d+|\d+\s*(minutes?|mins?|hours?|hrs?|sessions?)\b|per\s+(day|week|fortnight|month|term|year)|weekly|fortnightly|daily|termly|annually|every\s+(day|week|lesson)|as\s+needed|as\s+required|throughout|at\s+all\s+times)/i;
const VAGUE_RE =
  /\b(as\s+needed|as\s+required|when\s+needed|where\s+appropriate|regular(ly)?|access\s+to|opportunit(y|ies)|throughout|at\s+all\s+times|ongoing|if\s+required)\b/i;
const INTRO_RE = /^(this (section|provision)|outcomes are|the following)/i;
const PLACEHOLDER_RE = /^\[(insert|describe|list)[^\]]*\]$/i;

function sectionOf(text: string): string | null {
  const m = text.match(SECTION_RE);
  return m ? m[1].toUpperCase() : null;
}

function detailKey(label: string): keyof ExtractedPlan | null {
  const t = label.replace(/[:\s]+$/, "").trim();
  for (const [key, re] of DETAIL_LABELS) if (re.test(t)) return key;
  return null;
}

function stripDetailValue(v: string) {
  const s = v.replace(/^[:\-–\s]+/, "").trim();
  return s && !PLACEHOLDER_RE.test(s) ? s : undefined;
}

function isHeaderRow(row: string[], first: RegExp) {
  return row.length >= 2 && first.test(row[0] || "");
}

function nextRef(section: string, list: Array<{ itemRef: string }>) {
  const n = list.filter((x) => x.itemRef.startsWith(section)).length + 1;
  return `${section}-${String(n).padStart(3, "0")}`;
}

/** Group loose lines (PDF/text) of Section F/G into provision items. */
function provisionsFromLines(section: string, lines: string[], into: ExtractedProvision[]) {
  let current: ExtractedProvision | null = null;
  for (const line of lines) {
    if (INTRO_RE.test(line) || /legally binding/i.test(line) || PLACEHOLDER_RE.test(line)) continue;
    if (/^(provision|frequency|provided by)(\s*\/.*)?$/i.test(line)) continue;
    if (/^provision\s+frequency/i.test(line)) continue;
    if (current && !current.frequencyText && FREQUENCY_RE.test(line) && line.length < 160) {
      current.frequencyText = line;
      continue;
    }
    if (current && current.frequencyText && !current.providedByText && line.length < 100 && !FREQUENCY_RE.test(line)) {
      current.providedByText = line;
      continue;
    }
    if (line.length < 12) continue;
    current = { section, itemRef: nextRef(section, into), wording: line };
    into.push(current);
  }
}

function outcomesFromLines(lines: string[], into: ExtractedOutcome[]) {
  let current: ExtractedOutcome | null = null;
  for (const line of lines) {
    if (INTRO_RE.test(line) || PLACEHOLDER_RE.test(line)) continue;
    if (/^(outcome|how progress will be measured|review point)\b/i.test(line) && line.length < 60) continue;
    if (/\bwill\b/i.test(line) && line.length > 20) {
      current = { itemRef: nextRef("E", into), wording: line };
      into.push(current);
    } else if (current && !current.measureMethod) {
      current.measureMethod = line;
    } else if (current && !current.reviewPoint) {
      current.reviewPoint = line;
    }
  }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parse "3 April 2017", "03/04/2017" or "2017-04-03" (UK day-first) to YYYY-MM-DD. */
export function parseUkDate(s: string | undefined): string | null {
  if (!s) return null;
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\s+(\d{4})\b/i);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

export function parseEhcp(blocks: Block[], format: SourceFormat = "text"): ExtractedPlan {
  const plan: ExtractedPlan = { format, provisions: [], outcomes: [], flags: [], sections: {} };
  const sectionText: Record<string, string[]> = {};
  const sectionLines: Record<string, string[]> = {};
  const sectionTables: Record<string, string[][][]> = {};
  let current: string | null = null;
  let pendingDetail: keyof ExtractedPlan | null = null;

  const setDetail = (key: keyof ExtractedPlan, value: string) => {
    const v = stripDetailValue(value);
    if (v && plan[key] === undefined) (plan as Record<string, unknown>)[key] = v;
  };

  for (const block of blocks) {
    if (block.type === "p") {
      const sec = sectionOf(block.text);
      if (sec) {
        current = sec;
        pendingDetail = null;
        continue;
      }
      if (!current) {
        // Plan details before Section A: "Label: value" or a label line followed by its value.
        if (pendingDetail) {
          setDetail(pendingDetail, block.text);
          pendingDetail = null;
          continue;
        }
        const colon = block.text.indexOf(":");
        const key = detailKey(colon > 0 ? block.text.slice(0, colon) : block.text);
        if (key && colon > 0 && block.text.slice(colon + 1).trim()) setDetail(key, block.text.slice(colon + 1));
        else if (key) pendingDetail = key;
        continue;
      }
      (sectionText[current] ||= []).push(block.text);
      (sectionLines[current] ||= []).push(...block.text.split("\n").filter(Boolean));
    } else {
      if (!current) {
        for (const row of block.rows) {
          const key = row.length >= 2 ? detailKey(row[0]) : null;
          if (key) setDetail(key, row[1]);
        }
        continue;
      }
      (sectionTables[current] ||= []).push(block.rows);
      (sectionText[current] ||= []).push(block.rows.map((r) => r.join(" | ")).join("\n"));
    }
  }

  for (const [k, v] of Object.entries(sectionText)) plan.sections![k] = v.join("\n");

  // Section E outcomes
  const eTables = (sectionTables.E || []).filter((t) => t.some((r) => isHeaderRow(r, /outcome/i)));
  if (eTables.length) {
    for (const t of eTables) {
      const start = t.findIndex((r) => isHeaderRow(r, /outcome/i));
      for (const r of t.slice(start + 1)) {
        if (!r[0] || PLACEHOLDER_RE.test(r[0])) continue;
        plan.outcomes.push({
          itemRef: nextRef("E", plan.outcomes),
          wording: r[0],
          measureMethod: r[1] || undefined,
          reviewPoint: r[2] || undefined,
        });
      }
    }
  } else if (sectionLines.E) {
    outcomesFromLines(sectionLines.E, plan.outcomes);
  }

  // Sections F and G provision
  let usedLineFallback = false;
  for (const sec of ["F", "G"]) {
    const tables = (sectionTables[sec] || []).filter((t) => t.some((r) => isHeaderRow(r, /provision/i)));
    if (tables.length) {
      for (const t of tables) {
        const start = t.findIndex((r) => isHeaderRow(r, /provision/i));
        for (const r of t.slice(start + 1)) {
          if (!r[0] || PLACEHOLDER_RE.test(r[0])) continue;
          plan.provisions.push({
            section: sec,
            itemRef: nextRef(sec, plan.provisions),
            wording: r[0],
            frequencyText: r[1] || undefined,
            providedByText: r[2] || undefined,
          });
        }
      }
    } else if (sectionLines[sec]?.length) {
      usedLineFallback = true;
      provisionsFromLines(sec, sectionLines[sec], plan.provisions);
    }
  }

  // Section H: only when provision is actually named (not "none" / a template placeholder).
  // A line may be "H1 (...): <provision>", or a heading such as
  // "H1: Social care provision under ..." with the provision on the following line.
  let hPending = false;
  const addH = (text: string) => {
    if (!/\bnone\b/i.test(text) && !PLACEHOLDER_RE.test(text) && text.length > 3) {
      plan.provisions.push({ section: "H", itemRef: nextRef("H", plan.provisions), wording: text });
    }
  };
  for (const line of sectionLines.H || []) {
    const m = line.match(/^H\s*([12])\b[^:]*:\s*(.*)$/i);
    if (m) {
      const rest = m[2].trim();
      if (!rest || /^(other\s+)?social care provision\b/i.test(rest)) hPending = true;
      else {
        hPending = false;
        addH(rest);
      }
    } else if (hPending) {
      hPending = false;
      addH(line);
    }
  }

  // Flags for the person verifying the extraction.
  const found = Object.keys(plan.sections!);
  const missing = ["A", "B", "E", "F", "I"].filter((s) => !found.includes(s));
  if (missing.length) plan.flags.push(`Statutory section(s) not found: ${missing.join(", ")}`);
  if (!plan.provisions.some((p) => p.section === "F")) {
    plan.flags.push("No Section F provision was found. Enter the provision manually before relying on this plan.");
  }
  if (!plan.outcomes.length) plan.flags.push("No Section E outcomes were found.");
  if (usedLineFallback) {
    plan.flags.push(
      "Provision tables could not be read as tables (PDF or plain text). Check each item's wording, frequency and provider against the original."
    );
  }
  for (const p of plan.provisions) {
    if (!p.frequencyText) plan.flags.push(`${p.itemRef}: no frequency or duration stated`);
    else if (VAGUE_RE.test(p.frequencyText)) plan.flags.push(`${p.itemRef}: frequency is not quantified ("${p.frequencyText}")`);
    if (p.section !== "H" && !p.providedByText) plan.flags.push(`${p.itemRef}: provider not stated`);
  }
  if (!plan.childName) plan.flags.push("Child's name not found in the plan details.");
  if (!plan.dateOfBirth) plan.flags.push("Date of birth not found in the plan details.");
  plan.flags.push("Extracted fields must be verified beside the original before activation.");

  plan.confidence =
    !plan.provisions.length || missing.includes("F")
      ? "low"
      : usedLineFallback || format !== "docx"
        ? "medium"
        : "high";
  return plan;
}

/** Compare the plan's child details with the pupil record the plan is being attached to. */
export function identityFlags(
  plan: ExtractedPlan,
  pupil: { legalName: string; preferredName?: string | null; dateOfBirth: Date }
): string[] {
  const flags: string[] = [];
  if (plan.childName) {
    const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z]+/g, " ").trim();
    const planName = norm(plan.childName);
    const names = [pupil.legalName, pupil.preferredName].filter(Boolean).map((n) => norm(n!));
    const surname = norm(pupil.legalName).split(" ").pop() || "";
    if (!names.some((n) => planName.includes(n)) && !(surname && planName.includes(surname))) {
      flags.push(`Name on plan ("${plan.childName}") does not match the pupil record ("${pupil.legalName}").`);
    }
  }
  const dob = parseUkDate(plan.dateOfBirth);
  if (dob && dob !== pupil.dateOfBirth.toISOString().slice(0, 10)) {
    flags.push(`Date of birth on plan (${plan.dateOfBirth}) does not match the pupil record.`);
  }
  return flags;
}

export async function extractPlanFromFile(filename: string, bytes: Buffer): Promise<ExtractedPlan> {
  const { blocks, format } = await documentBlocks(filename, bytes);
  return parseEhcp(blocks, format);
}
