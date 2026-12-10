// Electron entry for `bun scripts/cards.ts render`: `electron cards-pdf.js <in.html> <out.pdf> <result.json> [allow-overflow]`.
// Loads the card sheets in a hidden window, refuses to print if any card's text is cut off, else prints an A4 PDF.
// The outcome goes to result.json ({ pdf, pages } or { overflow: [names] } or { error }), since Electron's
// stdout isn't reliable from every launcher.
import { app, BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [htmlArg, pdfArg, resultArg, allow] = process.argv.slice(2);
const [html, pdf, result] = [htmlArg, pdfArg, resultArg].map((p) => resolve(p!));
const done = (out: unknown, code: number) => {
  writeFileSync(result, JSON.stringify(out));
  app.exit(code);
};

app.dock?.hide();
app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false, width: 800, height: 1100, webPreferences: { sandbox: true } });
    await win.loadFile(html);
    const check = (await win.webContents.executeJavaScript(`document.fonts.ready.then(() => ({
      pages: document.querySelectorAll('.sheet').length,
      overflow: [...document.querySelectorAll('.card')]
        .filter((c) => { const t = c.querySelector('.card-text'); return t && t.scrollHeight > t.clientHeight + 1; })
        .map((c) => c.dataset.name),
    }))`)) as { pages: number; overflow: string[] };
    if (check.overflow.length && allow !== 'allow-overflow') return done({ overflow: check.overflow }, 3);
    const data = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    writeFileSync(pdf, data);
    done({ pdf, pages: check.pages, ...(check.overflow.length ? { overflow: check.overflow } : {}) }, 0);
  } catch (e) {
    done({ error: e instanceof Error ? e.message : String(e) }, 1);
  }
});
