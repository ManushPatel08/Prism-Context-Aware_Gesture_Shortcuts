// Builds presentation/PRISM-slides.pptx: the three HTML talk slides as full-slide pictures, with the
// spoken script (presentation/SCRIPT.md) in each slide's speaker notes.
//   cd presentation/build && node build-slides-pptx.js
// The pictures are presentation/preview/slide-1.png … slide-3.png, 1920 x 1080 screenshots of
// presentation/deck/index.html (see SCRIPT.md, "Rebuilding"). Edit the HTML deck, not this file's output.
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");

const ROOT = path.resolve(__dirname, "..", "..");
const PRES = path.join(ROOT, "presentation");

// The words to say for slide n: the quoted lines under "## Slide n:" in SCRIPT.md.
function notesFor(n, script) {
  const start = script.search(new RegExp(`^## Slide ${n}:`, "m"));
  if (start < 0) throw new Error(`SCRIPT.md has no "## Slide ${n}:" section`);
  const rest = script.slice(start);
  const heading = rest.split("\n")[0].replace(/^## /, "");
  const end = rest.slice(1).search(/^(## |---)/m);
  const body = rest.slice(0, end < 0 ? undefined : end + 1);
  const paragraphs = [];
  let current = [];
  for (const line of body.split("\n")) {
    if (!line.startsWith(">")) continue;
    const text = line.replace(/^>\s?/, "").replace(/\*\*/g, "").replace(/\*/g, "").trim();
    if (text === "") { if (current.length) paragraphs.push(current.join(" ")); current = []; }
    else current.push(text);
  }
  if (current.length) paragraphs.push(current.join(" "));
  if (!paragraphs.length) throw new Error(`SCRIPT.md slide ${n} has no quoted lines`);
  return `${heading}\n\n${paragraphs.join("\n\n")}`;
}

const ALT = [
  "Slide 1, research problem. Mouse gestures are fast, but invisible. A chart of predicted time per command: right-click menu 2.85 s, keyboard shortcut 2.71 s, mouse gesture 1.55 s plus the flick. A pointer with four strokes ending in question marks. Background: marking menus 1993, Opera gestures 2001, OctoPocus 2008, stroke shortcuts 2009, crxMouse now. Research question: can gestures that change with the target stay learnable, if a guide shows them?",
  "Slide 2, research approach. The target picks the commands; a pause shows them. Three screenshots of PRISM's guide: on a page the stroke down scrolls to the bottom, on a link it opens a background tab, on selected text it defines the word. Steps: press, hold still 250 ms, the guide appears, stroke, release and it runs. An expert skips the pause, so no guide is drawn.",
  "Slide 3, contribution and evaluation. PRISM fills the empty cell; a study tests its guide. A 2 by 2 grid: A like Opera's gestures, B like OctoPocus, C like crxMouse, D is PRISM; the guide is predicted to help most from C to D. Evaluation: 16 people, all four conditions, 24 trials each, Williams-square order. Success set in advance: at least 80% accuracy with PRISM, at most 4 s per command with the guide, usability at least 68, workload at most 50. Contribution: PRISM, public on the Chrome Web Store, and a test of whether the guide makes context learnable.",
];

(async () => {
  const script = fs.readFileSync(path.join(PRES, "SCRIPT.md"), "utf8");
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.title = "PRISM: context-aware gesture shortcuts with a live guide";
  pres.author = "Manush Patel";
  pres.subject = "CSE 518 class talk";

  for (let n = 1; n <= 3; n++) {
    const image = path.join(PRES, "preview", `slide-${n}.png`);
    if (!fs.existsSync(image)) throw new Error(`missing ${path.relative(ROOT, image)}: take the screenshots first`);
    const slide = pres.addSlide();
    slide.addImage({ path: image, x: 0, y: 0, w: 10, h: 5.625, altText: ALT[n - 1] });
    slide.addNotes(notesFor(n, script));
  }

  // pptxgenjs writes folder entries into the ZIP, which can stop the file opening from Google Drive or
  // OneDrive; copy only the files, in order, so [Content_Types].xml stays first.
  const JSZip = require("jszip");
  const written = await JSZip.loadAsync(await pres.write({ outputType: "nodebuffer" }));
  const clean = new JSZip();
  for (const [name, entry] of Object.entries(written.files)) {
    if (!entry.dir) clean.file(name, await entry.async("nodebuffer"), { createFolders: false });
  }
  const out = path.join(PRES, "PRISM-slides.pptx");
  fs.writeFileSync(out, await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(`wrote ${path.relative(ROOT, out)} (3 slides, notes from SCRIPT.md)`);
})();
