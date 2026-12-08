import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
// Load PDF.js's worker handler into the Node process. Next bundles the route,
// so PDF.js's default relative worker URL cannot reliably find its file.
import "pdfjs-dist/legacy/build/pdf.worker.mjs";

export const CAS_PDF_MAX_BYTES = 20 * 1024 * 1024;
export const CAS_PDF_MAX_PAGES = 500;
export type CasProvider = "CAMS" | "KFintech" | "other" | "unknown";

export class CasPdfError extends Error {
  readonly code: "invalid_pdf" | "too_large" | "too_many_pages" | "password_required" | "incorrect_password" | "unsupported" | "scanned_or_empty";
  constructor(message: string, code: CasPdfError["code"]) { super(message); this.code = code; }
}

/** Text extraction happens in-process and in memory; caller must not log either
 * the password, extracted text, nor PDF.js exception internals. */
export async function extractCasPdf(buffer: Buffer, password?: string) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.length > CAS_PDF_MAX_BYTES) throw new CasPdfError("Upload a PDF no larger than 20 MB.", buffer?.length > CAS_PDF_MAX_BYTES ? "too_large" : "invalid_pdf");
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new CasPdfError("The uploaded file is not a valid PDF document.", "invalid_pdf");
  let task: ReturnType<typeof getDocument> | undefined;
  try {
    task = getDocument({ data: new Uint8Array(buffer), password: password || undefined, useSystemFonts: true });
    const pdf = await task.promise;
    if (pdf.numPages > CAS_PDF_MAX_PAGES) throw new CasPdfError("This statement exceeds the 500-page processing limit.", "too_many_pages");
    const pages: string[] = [];
    let totalChars = 0;
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const rows = new Map<number, { x: number; text: string }[]>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str) continue;
        const y = Math.round(item.transform[5] / 2) * 2;
        const row = rows.get(y) ?? [];
        row.push({ x: item.transform[4], text: item.str }); rows.set(y, row);
      }
      const text = [...rows.entries()].sort(([a], [b]) => b - a).map(([, row]) => row.sort((a,b) => a.x - b.x).map(item => item.text).join(" ").replace(/[\t\u00a0 ]+/g, " ").trim()).filter(Boolean).join("\n");
      totalChars += text.length;
      if (totalChars > 8 * 1024 * 1024) throw new CasPdfError("Extracted text exceeds the processing limit; try a smaller statement.", "too_large");
      pages.push(text);
      page.cleanup();
    }
    const text = pages.join("\n\f\n");
    if (totalChars < 15) throw new CasPdfError("This PDF has no usable text layer. Scanned statements need OCR and have not been processed.", "scanned_or_empty");
    const header = text.slice(0, 250_000).toLowerCase();
    const provider: CasProvider = /\bcams\b|computer age management services/.test(header) ? "CAMS" : /\bkfintech\b|\bkfin technologies\b|\bkarvy\b/.test(header) ? "KFintech" : /consolidated account statement|mutual fund statement/.test(header) ? "other" : "unknown";
    return { text, provider, pageCount: pdf.numPages, textCharacters: totalChars, scannedPages: pages.map((p,i) => p.length < 20 ? i + 1 : null).filter((x): x is number => x !== null) };
  } catch (error) {
    if (error instanceof CasPdfError) throw error;
    const name = error instanceof Error ? error.name : "";
    const detail = error && typeof error === "object" && "details" in error && typeof error.details === "string" ? error.details : "";
    const reason = `${error instanceof Error ? error.message : ""} ${detail}`.toLowerCase();
    if (name === "PasswordException") throw new CasPdfError(password ? "The password could not unlock this PDF. Check it and retry." : "This PDF is password-protected. Enter the password shown by your statement provider.", password ? "incorrect_password" : "password_required");
    if (name === "InvalidPDFException" || name === "FormatError" || /invalid pdf|unexpected eof|end of file/.test(reason)) throw new CasPdfError("The PDF appears corrupted or incomplete. Download a fresh statement and try again.", "invalid_pdf");
    if (/unsupported encryption|unsupported security handler|unsupported cipher/.test(reason)) throw new CasPdfError("This PDF uses an encryption format this parser cannot open. Download a fresh password-protected CAS PDF and retry with its password.", "unsupported");
    if (/password|decrypt|encrypted/.test(reason)) throw new CasPdfError(password ? "The PDF could not be decrypted with that password. Check it and retry." : "This PDF is password-protected. Enter the password shown by your statement provider.", password ? "incorrect_password" : "password_required");
    if (/worker|wasm|canvas/.test(reason)) throw new CasPdfError("The PDF processing runtime is missing a required component. Contact the site administrator.", "unsupported");
    throw new CasPdfError("The PDF reader could not decode this document. It may use a format or feature that is not supported yet.", "unsupported");
  } finally {
    await task?.destroy().catch(() => undefined);
  }
}
