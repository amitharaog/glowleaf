// Request parsing + uniform JSON responses so a bad request never crashes the app.

import { NextResponse } from "next/server";
import { HttpError, type UploadInput } from "./service";

// Vercel rejects request bodies over 4.5 MB before they reach the app, so stay under that.
const MAX_BYTES = 4 * 1024 * 1024;
const EXCEL_EXT = /\.(xlsx|xlsm|xls|xlsb|ods)$/i;

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export async function handle(fn: () => Promise<unknown>, okStatus = 200) {
  try {
    return json(await fn(), okStatus);
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, error: e.message, ...e.extra }, e.status);
    console.error(e);
    return json({ ok: false, error: "Something went wrong while processing the request. Nothing was lost; please try again." }, 500);
  }
}

function truthy(v: unknown) {
  return ["1", "true", "yes", "on"].includes(String(v ?? "").toLowerCase());
}

export async function readUpload(req: Request): Promise<UploadInput> {
  const url = new URL(req.url);
  let fastForward = truthy(url.searchParams.get("fast_forward"));
  const ctype = (req.headers.get("content-type") || "").toLowerCase();

  if (ctype.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(400, "Could not read the upload. Send the roster as multipart/form-data with a field named \"file\".");
    }
    if (truthy(form.get("fast_forward"))) fastForward = true;
    const file = (form.get("file") as File | null) ?? ([...form.values()].find((v) => typeof v !== "string") as File | undefined);
    if (!file || typeof file === "string") throw new HttpError(400, 'No file uploaded. Attach the roster .xlsx in a form field named "file".');
    if (file.size === 0) throw new HttpError(400, "The uploaded file is empty.");
    if (file.size > MAX_BYTES) throw new HttpError(413, "The file is larger than 4 MB. A roster should be well under 1 MB; please check you uploaded the right file.");
    if (file.name && /\.[a-z0-9]+$/i.test(file.name) && !EXCEL_EXT.test(file.name))
      throw new HttpError(400, `"${file.name}" is not an Excel file. Please upload the roster as .xlsx.`);
    return { kind: "xlsx", data: Buffer.from(await file.arrayBuffer()), fileName: file.name || "roster.xlsx", fastForward };
  }

  if (ctype.includes("application/json")) {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "The request body is not valid JSON.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new HttpError(400, 'Send a JSON object like {"creators": [...], "invitations": [...]}.');
    if (truthy((body as Record<string, unknown>).fast_forward)) fastForward = true;
    return { kind: "json", data: body, fileName: "roster.json", fastForward };
  }

  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length === 0) throw new HttpError(400, 'No file uploaded. POST the roster .xlsx as multipart/form-data (field "file").');
  if (buf.length > MAX_BYTES) throw new HttpError(413, "The file is larger than 4 MB. A roster should be well under 1 MB; please check you uploaded the right file.");
  return { kind: "xlsx", data: buf, fileName: url.searchParams.get("filename") || "roster.xlsx", fastForward };
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const ctype = (req.headers.get("content-type") || "").toLowerCase();
  if (ctype.includes("application/json")) {
    try {
      const b = await req.json();
      return b && typeof b === "object" && !Array.isArray(b) ? b : {};
    } catch {
      throw new HttpError(400, "The request body is not valid JSON.");
    }
  }
  if (ctype.includes("form")) {
    const f = await req.formData();
    return Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  }
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { body: text };
  }
}
