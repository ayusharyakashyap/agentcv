// Reads a résumé file into plain text, inside the browser. The file is never uploaded:
// PDFs are read with Mozilla's PDF.js (bundled in ../vendor/pdfjs), Word files are
// unzipped and read here, and text files are read as they are.

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;

export class ResumeFile {
  /**
   * Read a résumé file.
   *
   * :param file: A File from an <input type="file"> or a drop.
   * :return: {text, pages?, kind}.
   * :raises Error: With a message for people, when the file cannot be read.
   */
  static async read(file) {
    if (!file) throw new Error("No file was chosen.");
    if (file.size > MAX_FILE_BYTES) throw new Error("That file is over 5 MB. Résumés are usually much smaller: try exporting it again as a PDF.");
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf") || file.type === "application/pdf") return ResumeFile.readPdf(file);
    if (name.endsWith(".docx")) return ResumeFile.readDocx(file);
    if (name.endsWith(".doc")) throw new Error("Old .doc files can't be read. In Word, use Save As → .docx or PDF, then upload that.");
    if (/\.(txt|md|text)$/.test(name) || file.type.startsWith("text/")) {
      return { kind: "text", text: await file.text() };
    }
    throw new Error("Upload a PDF, a Word file (.docx) or a text file.");
  }

  static async readPdf(file) {
    const base = new URL("../vendor/pdfjs/", import.meta.url);
    const pdfjs = await import(new URL("pdf.min.mjs", base).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
    let doc;
    let task;
    try {
      task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        cMapUrl: new URL("cmaps/", base).href,
        cMapPacked: true,
        isEvalSupported: false,
        enableXfa: false,
      });
      doc = await task.promise;
    } catch (error) {
      if (error?.name === "PasswordException") throw new Error("That PDF is password-protected. Remove the password, or paste the text instead.");
      throw new Error("That PDF could not be read. Try exporting it again, or paste the text instead.");
    }
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const out = [];
    for (let p = 1; p <= pages; p += 1) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      out.push(ResumeFile.pageText(content.items));
    }
    await task.destroy();
    const text = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (text.replace(/\s/g, "").length < 40) {
      throw new Error("This PDF has no readable text: it is probably a scanned image. Export your résumé from Word or Google Docs as a PDF, or paste the text.");
    }
    return { kind: "pdf", text, pages, totalPages: doc.numPages };
  }

  /**
   * Turn PDF.js text items into lines: a new line when the item says so, or when the
   * text moves to a different height on the page.
   */
  static pageText(items) {
    let text = "";
    let lastY = null;
    let lastEnd = null;
    for (const item of items) {
      if (typeof item.str !== "string") continue;
      const y = item.transform[5];
      const x = item.transform[4];
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        text += "\n";
        lastEnd = null;
      } else if (lastEnd !== null && x - lastEnd > 1.5 && !text.endsWith(" ") && !item.str.startsWith(" ")) {
        text += " ";
      }
      text += item.str;
      if (item.hasEOL) {
        text += "\n";
        lastY = null;
        lastEnd = null;
      } else {
        lastY = y;
        lastEnd = x + (item.width || 0);
      }
    }
    return text;
  }

  static async readDocx(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const xml = await ResumeFile.unzipEntry(bytes, "word/document.xml");
    if (!xml) throw new Error("That Word file could not be read. Try saving it as a PDF instead.");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const lines = [];
    for (const para of doc.getElementsByTagNameNS(W, "p")) {
      let line = "";
      for (const node of para.getElementsByTagNameNS(W, "*")) {
        if (node.localName === "t") line += node.textContent;
        else if (node.localName === "tab") line += " ";
        else if (node.localName === "br") line += "\n";
      }
      if (line.trim()) lines.push(line);
    }
    const text = lines.join("\n").trim();
    if (!text) throw new Error("That Word file has no text in it.");
    return { kind: "docx", text };
  }

  /**
   * Read one file out of a zip archive (a .docx is a zip), using the browser's own
   * decompression. Returns null when the entry is missing.
   */
  static async unzipEntry(bytes, wanted) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const entries = view.getUint16(eocd + 10, true);
    let ptr = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    for (let n = 0; n < entries && ptr + 46 <= bytes.length; n += 1) {
      if (view.getUint32(ptr, true) !== 0x02014b50) return null;
      const method = view.getUint16(ptr + 10, true);
      const compressed = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const local = view.getUint32(ptr + 42, true);
      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;
      if (name !== wanted) continue;
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + compressed);
      if (method === 0) return decoder.decode(data);
      if (method !== 8) return null;
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    }
    return null;
  }
}
