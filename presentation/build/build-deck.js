// Builds presentation/PRISM-talk.pptx: the 3-slide, 3-minute CSE 518 talk (Zoom, 2026-12-01).
//
//   cd presentation/build && npm install && node build-deck.js
//   powershell -File render.ps1          # PNG previews via PowerPoint itself
//
// Design (2026-11-25 rebuild): dark slides, one big real picture per slide, a few words each.
// The spoken script is in each slide's speaker notes and in presentation/SCRIPT.md.
//
// Numbers rule: the user study has not run, so the talk states only the plan. The numbers used are
// sourced: N = 16, the 250 ms pause, the 10 px short right-click (docs/SRS.md A-1, §6), the
// pre-registered success criteria (SRS NFR-03, NFR-04, NFR-05), "four strokes cover sixteen
// commands" (student's ruling, docs/pipeline/DECISIONS.md), and the KLM prediction for the
// right-click menu, 2.85 s (docs/pipeline/KLM-ESTIMATE.md), labelled as a prediction on the slide.
//
// Pictures: store-assets/new/*.png (1280x800 captures of the real guide on Wikipedia's "Fitts's law").

const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const md = require("react-icons/md");
const pi = require("react-icons/pi");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "presentation", "PRISM-talk.pptx");
const SHOTS = path.join(ROOT, "store-assets", "new");

// ---- Palette: the logo's colors (src/icons/icon128.png) on a deep ink ground -----------------
const HEX = {
  ground: "0C1D16", // slide background
  card: "15301F", // raised panels
  cardLine: "24493A",
  ink: "0D2019", // text on mint
  white: "F2FBF7",
  muted: "9DB8AC",
  dim: "5F7D70",
  mint: "2DE0A5", // brand, the one accent that carries meaning ("PRISM")
  blue: "4D7CFF", // the guide's own blue family, links
  coral: "FF6B6B",
  page: "F4F6F5", // drawn "web page" panels
  menu: "FFFFFF",
  menuText: "202124",
  hover: "E3EBFF",
};
const THEME = {
  name: "PRISM Talk",
  headFontFace: "Bahnschrift SemiBold",
  bodyFontFace: "Segoe UI",
  colors: {
    dk1: HEX.ink, lt1: "FFFFFF", dk2: HEX.ground, lt2: HEX.white,
    accent1: HEX.mint, accent2: HEX.blue, accent3: HEX.coral, accent4: "FFD166",
    accent5: HEX.muted, accent6: HEX.card, hlink: HEX.blue, folHlink: HEX.mint,
  },
};
const HEAD = THEME.headFontFace;
const BODY = THEME.bodyFontFace;

const W = 13.333;
const H = 7.5;
const M = 0.6;

// ---- Helpers -----------------------------------------------------------------------------------
async function icon(Comp, hex, px = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { size: px, color: "#" + hex }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

/** Crop a screenshot and round its corners (PowerPoint cannot round a picture's rectangle). */
async function shot(file, box, radius = 14) {
  const buf = await sharp(path.join(SHOTS, file)).extract(box).png().toBuffer();
  const mask = Buffer.from(
    `<svg width="${box.width}" height="${box.height}"><rect width="${box.width}" height="${box.height}" rx="${radius}" ry="${radius}"/></svg>`,
  );
  const out = await sharp(buf).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  return "image/png;base64," + out.toString("base64");
}

const shadow = () => ({ type: "outer", color: "000000", opacity: 0.35, blur: 12, offset: 3, angle: 90 });

function text(slide, value, opts) {
  slide.addText(value, { isTextBox: true, margin: 0, fontFace: BODY, color: HEX.white, valign: "top", ...opts });
}

/** One line of a drawn web page with a link at its start (both slide-1 drawings). */
function pageLine(slide, px, py) {
  text(slide, [
    { text: "Fitts's law", options: { color: "1A57D6", underline: { style: "sng" } } },
    { text: " is a predictive model of human movement", options: { color: "5F6368" } },
  ], { x: px + 0.2, y: py + 0.16, w: 4.9, h: 0.3, fontSize: 13, objectName: "page text" });
}

/** "≥ 80%": the sign in Segoe UI (Bahnschrift has no ≥ ≤), the figure in the heading face. */
function goal(sign, figure) {
  return [
    { text: sign + " ", options: { fontFace: "Segoe UI Semibold", fontSize: 26 } },
    { text: figure, options: { fontFace: HEAD, fontSize: 30 } },
  ];
}

async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
  pres.author = "Manush Patel";
  pres.company = "Stony Brook University";
  pres.subject = "CSE 518 research talk";
  pres.title = "PRISM: context-aware gesture shortcuts";

  const logo = "image/png;base64," + fs.readFileSync(path.join(ROOT, "src", "icons", "icon128.png")).toString("base64");
  const ic = {
    cursor: await icon(pi.PiCursorFill, "202124"),
    down: await icon(md.MdArrowDownward, HEX.mint),
    mouse: await icon(md.MdMouse, HEX.mint),
    timer: await icon(md.MdTimer, HEX.mint),
    gesture: await icon(md.MdGesture, HEX.mint),
    next: await icon(md.MdChevronRight, HEX.dim),
    split: await icon(md.MdCallSplit, HEX.mint),
    eye: await icon(md.MdVisibility, HEX.mint),
    store: await icon(md.MdStorefront, HEX.mint),
  };

  // One layout: the ground and a title placeholder at the same place on every slide.
  pres.defineSlideMaster({
    title: "PRISM Dark",
    background: { color: HEX.ground },
    margin: [0.5, M, 0.5, M],
    objects: [
      {
        placeholder: {
          options: {
            name: "title", type: "title", x: M, y: 0.95, w: W - 2 * M, h: 0.85,
            fontFace: HEAD, fontSize: 38, color: HEX.white, margin: 0, valign: "middle", align: "left",
          },
          text: "",
        },
      },
    ],
  });

  // =============================================================================================
  // Slide 1 · Research problem (45 s)
  // =============================================================================================
  {
    const s = pres.addSlide({ masterName: "PRISM Dark" });
    s.addImage({ data: logo, x: M, y: 0.36, w: 0.42, h: 0.42, altText: "PRISM logo", objectName: "logo" });
    text(s, "PRISM", { x: M + 0.55, y: 0.36, w: 2.5, h: 0.42, fontFace: HEAD, fontSize: 18, color: HEX.mint, valign: "middle", objectName: "brand" });
    text(s, "Manush Patel  ·  CSE 518  ·  Stony Brook University", {
      x: 6.4, y: 0.36, w: W - M - 6.4, h: 0.42, fontSize: 12, color: HEX.muted, align: "right", valign: "middle", objectName: "byline",
    });
    s.addText("Menus are findable. Gestures are fast.", { placeholder: "title" });

    const cardY = 2.1;
    const cardH = 3.95;
    const cardW = 5.92;
    const cards = [M, W - M - cardW];
    for (const [i, x] of cards.entries()) {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x, y: cardY, w: cardW, h: cardH, rectRadius: 0.12, fill: { color: HEX.card }, line: { color: HEX.cardLine, width: 1 },
        objectName: i === 0 ? "menu card" : "gesture card",
      });
    }

    // ---- Left: the right-click menu (a drawing of Chrome's link menu, not a screenshot)
    {
      const x = cards[0];
      text(s, "Right-click menu", { x: x + 0.35, y: cardY + 0.28, w: 5, h: 0.4, fontFace: HEAD, fontSize: 22 });
      text(s, "findable, but you aim and read", { x: x + 0.35, y: cardY + 0.7, w: 5, h: 0.32, fontSize: 15, color: HEX.muted });
      const px = x + 0.35;
      const py = cardY + 1.15;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px, y: py, w: 5.22, h: 1.9, rectRadius: 0.06, fill: { color: HEX.page }, line: { color: HEX.page }, objectName: "page" });
      pageLine(s, px, py);
      // the menu opens at the press point; the pointer then travels down the list
      const mx = px + 0.62;
      const my = py + 0.46;
      const items = ["Open link in new tab", "Open link in new window", "Open link in incognito window", null, "Save link as…", "Copy link address", null, "Inspect"];
      const rowH = 0.19;
      const sepH = 0.09;
      const menuH = items.reduce((h, item) => h + (item ? rowH : sepH), 0) + 0.12;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: mx, y: my, w: 2.75, h: menuH, rectRadius: 0.05, fill: { color: HEX.menu }, line: { color: "DADCE0", width: 0.75 }, shadow: shadow(), objectName: "context menu",
      });
      let ry = my + 0.06;
      for (const item of items) {
        if (!item) {
          s.addShape(pres.shapes.LINE, { x: mx, y: ry + sepH / 2, w: 2.75, h: 0, line: { color: "E3E3E3", width: 0.75 } });
          ry += sepH;
          continue;
        }
        if (item === "Copy link address") {
          s.addShape(pres.shapes.RECTANGLE, { x: mx, y: ry, w: 2.75, h: rowH, fill: { color: HEX.hover }, line: { color: HEX.hover } });
        }
        text(s, item, { x: mx + 0.18, y: ry, w: 2.5, h: rowH, fontSize: 10.5, color: HEX.menuText, valign: "middle" });
        ry += rowH;
      }
      // the aim and the read: down the list to the item, drawn beside the menu
      const targetY = my + 0.06 + 3 * rowH + sepH + rowH + rowH / 2;
      s.addImage({ data: ic.cursor, x: mx + 1.6, y: targetY - 0.05, w: 0.24, h: 0.24, altText: "pointer", objectName: "pointer" });
      s.addShape(pres.shapes.LINE, {
        x: mx + 2.95, y: my + 0.12, w: 0, h: targetY - my - 0.12,
        line: { color: HEX.coral, width: 2.5, dashType: "dash", endArrowType: "triangle" }, objectName: "aim path",
      });
      text(s, "aim\n+ read", { x: mx + 3.1, y: my + 0.3, w: 1.0, h: 0.6, fontSize: 13, color: "C0392B", bold: true, objectName: "aim label" });
      // the KLM prediction
      text(s, [
        { text: "≈ 2.85 s", options: { fontFace: HEAD, fontSize: 34, color: HEX.white } },
        { text: "   per command · KLM prediction", options: { fontSize: 13, color: HEX.muted } },
      ], { x: x + 0.35, y: cardY + 3.18, w: 5.3, h: 0.6, valign: "middle", objectName: "klm" });
    }

    // ---- Right: a mouse gesture (one fast stroke; the others are invisible)
    {
      const x = cards[1];
      text(s, "Mouse gesture", { x: x + 0.35, y: cardY + 0.28, w: 5, h: 0.4, fontFace: HEAD, fontSize: 22 });
      text(s, "fast, but invisible, and the same everywhere", { x: x + 0.35, y: cardY + 0.7, w: 5.3, h: 0.32, fontSize: 15, color: HEX.muted });
      const px = x + 0.35;
      const py = cardY + 1.15;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px, y: py, w: 5.22, h: 1.9, rectRadius: 0.06, fill: { color: HEX.page }, line: { color: HEX.page }, objectName: "page" });
      pageLine(s, px, py);
      const ox = px + 0.62;
      const oy = py + 0.62;
      // ghost strokes: the rest of the vocabulary, which nobody can see
      const ghost = () => ({ color: "B9C2BE", width: 2.25, dashType: "dash" });
      s.addShape(pres.shapes.LINE, { x: ox, y: oy, w: 0.95, h: 0, line: ghost(), objectName: "unseen stroke right" });
      s.addShape(pres.shapes.LINE, { x: ox - 0.45, y: oy, w: 0.45, h: 0, line: ghost(), objectName: "unseen stroke left" });
      s.addShape(pres.shapes.LINE, { x: ox, y: oy + 0.55, w: 0.7, h: 0, line: ghost(), objectName: "unseen stroke down-right" });
      // the one stroke the user remembered: down
      s.addShape(pres.shapes.LINE, { x: ox, y: oy, w: 0, h: 1.0, line: { color: "16A57A", width: 6, endArrowType: "triangle" }, objectName: "stroke down" });
      s.addShape(pres.shapes.OVAL, { x: ox - 0.09, y: oy - 0.09, w: 0.18, h: 0.18, fill: { color: "16A57A" }, line: { color: "16A57A" }, objectName: "press point" });
      text(s, "?", { x: px + 2.2, y: py + 0.55, w: 0.9, h: 1.1, fontFace: HEAD, fontSize: 72, color: "B9C2BE", align: "center", valign: "middle", objectName: "which stroke" });
      text(s, "which stroke, on this link?", { x: px + 2.95, y: py + 0.95, w: 2.1, h: 0.5, fontSize: 12, color: "5F6368", valign: "middle" });
      text(s, [
        { text: "1 flick", options: { fontFace: HEAD, fontSize: 34, color: HEX.mint } },
        { text: "   if you already know it", options: { fontSize: 13, color: HEX.muted } },
      ], { x: x + 0.35, y: cardY + 3.18, w: 5.3, h: 0.6, valign: "middle", objectName: "flick" });
    }

    text(s, "Can a gesture be both, and fit what's under the pointer?", {
      x: M, y: 6.33, w: W - 2 * M, h: 0.55, fontFace: HEAD, fontSize: 26, color: HEX.mint, valign: "middle", objectName: "question",
    });
    text(s, "KLM: Card, Moran & Newell (1980); operator times from Kieras (2001). Expert, error-free; the menu figure leaves out visual search.", {
      x: M, y: 6.98, w: W - 2 * M, h: 0.28, fontSize: 10, color: HEX.dim, objectName: "source",
    });

    s.addNotes([
      "RESEARCH PROBLEM — 45 seconds",
      "",
      "Every time you right-click a link, you aim into a menu and read down a list to find, say, Copy link address. The Keystroke-Level Model puts that at almost three seconds per command.",
      "",
      "Mouse gestures skip all of that: one quick flick, no aiming, no menu. But they have two problems. They're invisible, so you have to already know the stroke. And they're one fixed set: the same stroke does the same thing on a link, an image or plain text.",
      "",
      "So my question is: can a gesture be fast and findable, and fit what's under the pointer?",
    ].join("\n"));
  }

  // =============================================================================================
  // Slide 2 · Research approach (75 s)
  // =============================================================================================
  {
    const s = pres.addSlide({ masterName: "PRISM Dark" });
    s.addText("What's under the pointer picks the command", { placeholder: "title" });
    text(s, "The same stroke down, on three different targets", {
      x: M, y: 1.82, w: W - 2 * M, h: 0.36, fontSize: 16, color: HEX.muted, objectName: "lede",
    });

    // Three real captures of the guide, cropped around the press point. Each D plate gets a ring.
    const panelW = 3.844;
    const panelH = 3.0;
    const gap = (W - 2 * M - 3 * panelW) / 2;
    const panels = [
      { file: "1-page-guide.png", box: { left: 185, top: 150, width: 570, height: 445 }, plate: [230, 360, 395, 393], where: "On a page", cmd: "Scroll to bottom" },
      { file: "2-link-guide.png", box: { left: 325, top: 120, width: 610, height: 476 }, plate: [85, 353, 283, 408], where: "On a link", cmd: "Open in background tab" },
      { file: "3-selection-guide.png", box: { left: 205, top: 85, width: 500, height: 390 }, plate: [148, 310, 247, 347], where: "On a selection", cmd: "Define" },
    ];
    const py = 2.35;
    for (const [i, p] of panels.entries()) {
      const x = M + i * (panelW + gap);
      s.addImage({ data: await shot(p.file, p.box), x, y: py, w: panelW, h: panelH, altText: `PRISM guide ${p.where.toLowerCase()} on Wikipedia`, objectName: `guide ${i + 1}`, shadow: shadow() });
      const k = panelW / p.box.width;
      const pad = 0.06;
      const [x1, y1, x2, y2] = p.plate;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x: x + x1 * k - pad, y: py + y1 * k - pad, w: (x2 - x1) * k + 2 * pad, h: (y2 - y1) * k + 2 * pad,
        rectRadius: 0.08, fill: { type: "none" }, line: { color: HEX.mint, width: 3 }, objectName: `ring ${i + 1}`,
      });
      text(s, p.where, { x, y: py + panelH + 0.2, w: panelW, h: 0.3, fontSize: 14, color: HEX.muted, objectName: `where ${i + 1}` });
      s.addImage({ data: ic.down, x, y: py + panelH + 0.53, w: 0.3, h: 0.3, altText: "stroke down", objectName: `down ${i + 1}` });
      text(s, p.cmd, { x: x + 0.38, y: py + panelH + 0.5, w: panelW - 0.38, h: 0.36, fontFace: HEAD, fontSize: 19, valign: "middle", objectName: `command ${i + 1}` });
    }

    // How it's used: press, pause, flick
    const stepY = 6.55;
    const steps = [
      { ic: ic.mouse, t: [{ text: "Press", options: { bold: true } }, { text: " the right button" }] },
      { ic: ic.timer, t: [{ text: "Pause 250 ms", options: { bold: true } }, { text: ": guide appears" }] },
      { ic: ic.gesture, t: [{ text: "Flick", options: { bold: true } }, { text: ": experts never wait" }] },
    ];
    const stepW = (W - 2 * M) / 3;
    for (const [i, step] of steps.entries()) {
      const x = M + i * stepW;
      s.addImage({ data: step.ic, x, y: stepY, w: 0.36, h: 0.36, altText: ["press", "pause", "flick"][i], objectName: `step icon ${i + 1}` });
      text(s, step.t, { x: x + 0.48, y: stepY, w: stepW - 0.8, h: 0.36, fontSize: 16, valign: "middle", objectName: `step ${i + 1}` });
      if (i < steps.length - 1) s.addImage({ data: ic.next, x: x + stepW - 0.32, y: stepY, w: 0.3, h: 0.36, altText: "then", objectName: `then ${i + 1}` });
    }

    s.addNotes([
      "RESEARCH APPROACH — 75 seconds",
      "",
      "PRISM works like this. You press and hold the right button, and what's under the pointer — the page, a link, or selected text — decides which commands you can run.",
      "",
      "If you pause for a quarter of a second, a guide blooms around the pointer: every command sits at the end of the path you'd draw to run it. So the same stroke, down, scrolls to the bottom on a page, opens a link in a background tab, and looks up a selected word.",
      "",
      "As you move, the guide drops the commands you've ruled out. Experts never wait for it: they just flick. And a short right-click still opens the normal menu, so nothing is taken away. Four strokes cover sixteen commands.",
      "",
      "I built it twice: as a research testbed, where commands like Close tab are simulated so the study is safe and repeatable, and as a real Chrome extension that is public on the Chrome Web Store and collects no data.",
    ].join("\n"));
  }

  // =============================================================================================
  // Slide 3 · Contribution and evaluation (60 s)
  // =============================================================================================
  {
    const s = pres.addSlide({ masterName: "PRISM Dark" });
    s.addText("What's new, and how I'll test it", { placeholder: "title" });

    // What's new: three chips
    const chips = [
      { ic: ic.split, t: "Commands follow the target" },
      { ic: ic.eye, t: "A guide only when you pause" },
      { ic: ic.store, t: "Live on the Chrome Web Store" },
    ];
    const chipGap = 0.3;
    const chipW = (W - 2 * M - 2 * chipGap) / 3;
    for (const [i, chip] of chips.entries()) {
      const x = M + i * (chipW + chipGap);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.95, w: chipW, h: 0.62, rectRadius: 0.31, fill: { color: HEX.card }, line: { color: HEX.cardLine, width: 1 }, objectName: `new ${i + 1}` });
      s.addImage({ data: chip.ic, x: x + 0.24, y: 2.08, w: 0.36, h: 0.36, altText: chip.t, objectName: `new icon ${i + 1}` });
      text(s, chip.t, { x: x + 0.7, y: 1.95, w: chipW - 0.8, h: 0.62, fontSize: 15, valign: "middle", objectName: `new text ${i + 1}` });
    }

    // The 2 x 2: vocabulary x guide, within subjects
    const gx = 2.35;
    const gy = 3.42;
    const cw = 1.95;
    const ch = 1.22;
    const cg = 0.14;
    text(s, "Guide off", { x: gx, y: gy - 0.45, w: cw, h: 0.34, fontSize: 15, color: HEX.muted, align: "center" });
    text(s, "Guide on", { x: gx + cw + cg, y: gy - 0.45, w: cw, h: 0.34, fontSize: 15, color: HEX.muted, align: "center" });
    text(s, "Fixed", { x: M, y: gy, w: gx - M - 0.2, h: ch, fontSize: 15, color: HEX.muted, align: "right", valign: "middle" });
    text(s, "Contextual", { x: M, y: gy + ch + cg, w: gx - M - 0.2, h: ch, fontSize: 15, color: HEX.muted, align: "right", valign: "middle" });
    const cells = [
      { id: "A", r: 0, c: 0 },
      { id: "B", r: 0, c: 1 },
      { id: "C", r: 1, c: 0 },
      { id: "D", r: 1, c: 1, prism: true },
    ];
    for (const cell of cells) {
      const x = gx + cell.c * (cw + cg);
      const y = gy + cell.r * (ch + cg);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x, y, w: cw, h: ch, rectRadius: 0.1,
        fill: { color: cell.prism ? HEX.mint : HEX.card }, line: { color: cell.prism ? HEX.mint : HEX.cardLine, width: 1 },
        objectName: `condition ${cell.id}`,
      });
      text(s, cell.prism ? [{ text: "D", options: { fontSize: 30, breakLine: true } }, { text: "PRISM", options: { fontSize: 15 } }] : cell.id, {
        x, y, w: cw, h: ch, fontFace: HEAD, fontSize: 30, color: cell.prism ? HEX.ink : HEX.dim, align: "center", valign: "middle",
      });
    }
    text(s, "16 people  ·  all four conditions  ·  balanced order  ·  24 trials each", {
      x: M, y: gy + 2 * ch + cg + 0.3, w: 6.1, h: 0.34, fontSize: 14, color: HEX.muted, objectName: "design",
    });

    // Success criteria, set in advance (SRS NFR-03, NFR-04, NFR-05)
    const rx = 7.55;
    text(s, "Success if", { x: rx, y: gy - 0.45, w: 5, h: 0.34, fontSize: 15, color: HEX.mint, objectName: "criteria label" });
    const goals = [
      [goal("≥", "80%"), "accuracy with PRISM, first session"],
      [goal("≤", "4 s"), "per command, guided, last block"],
      [goal("≥", "68"), "usability (SUS)"],
      [goal("≤", "50"), "workload (NASA-RTLX)"],
    ];
    const rowH = 0.645;
    for (const [i, [num, label]] of goals.entries()) {
      const y = gy - 0.02 + i * rowH;
      text(s, num, { x: rx, y, w: 1.75, h: rowH, valign: "middle", objectName: `goal ${i + 1}` });
      text(s, label, { x: rx + 1.85, y, w: W - M - rx - 1.85, h: rowH, fontSize: 16, color: HEX.muted, valign: "middle", objectName: `goal label ${i + 1}` });
    }

    s.addNotes([
      "CONTRIBUTION AND EVALUATION — 60 seconds",
      "",
      "What's new is the combination: commands that follow what you're pointing at, and a guide that appears only when you pause, so it can teach a novice without slowing an expert. And it isn't a mock-up: it's public on the Chrome Web Store.",
      "",
      "The open question is which half does the work, so the study tests them apart: a two-by-two of fixed versus contextual commands, and guide off versus on. Sixteen people will do all four conditions in a balanced order, twenty-four trials each, and I'll measure selection time, accuracy, workload and usability.",
      "",
      "I set the bar in advance: at least eighty percent accuracy with PRISM in the first session, at most four seconds per command when guided, a usability score of at least sixty-eight, and workload of fifty or less. Thank you.",
    ].join("\n"));
  }

  await pres.writeFile({ fileName: OUT });

  // Write the palette and fonts into the theme too, so PowerPoint's colour picker matches.
  const skillDir = process.env.PPTX_SKILL_DIR;
  if (skillDir && fs.existsSync(path.join(skillDir, "scripts", "apply_theme.js"))) {
    const { applyTheme } = require(path.join(skillDir, "scripts", "apply_theme.js"));
    await applyTheme(OUT, THEME);
    console.log("theme applied");
  } else {
    console.log("theme not applied (PPTX_SKILL_DIR unset); slide colours are explicit, so the deck looks the same");
  }
  console.log("wrote " + OUT);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
