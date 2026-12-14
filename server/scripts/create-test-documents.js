const fs = require("node:fs/promises");
const path = require("node:path");
require("../src/config/env");
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Test documents are disabled when NODE_ENV=production.");
  const { PDFDocument, StandardFonts } = require("pdf-lib");
  const folder = path.resolve("test-documents"); await fs.mkdir(folder, { recursive: true });
  for (const kind of ["licence", "rc"]) {
    const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage(); page.drawText(`RAAHI TEST ${kind.toUpperCase()} - NOT A REAL DOCUMENT`, { x: 35, y: 740, size: 15, font });
    page.drawText("Synthetic test fixture. Manual admin review required.", { x: 35, y: 700, size: 12, font });
    await fs.writeFile(path.join(folder, `${kind}.pdf`), await doc.save());
  }
  console.log("Synthetic licence.pdf and rc.pdf created in server/test-documents. Never use them as real identity evidence.");
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });