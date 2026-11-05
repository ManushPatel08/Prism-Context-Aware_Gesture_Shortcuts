// Builds presentation/PRISM-talk.pptx: the 3-slide, 3-minute CSE 518 research talk.
//
//   cd presentation/build && npm install && node build-deck.js
//
// Numbers rule: the user study has not run. Every result position on the slides is a magenta
// placeholder box. The only numbers used are the pre-registered success criteria, "16 commands",
// "4 directions", "N = 16", "250 ms", and the KLM prediction for the right-click menu (2.85 s)
// from docs/pipeline/KLM-ESTIMATE.md. Re-running this script overwrites PRISM-talk.pptx, so do it
// before you fill placeholders or insert the demo video in PowerPoint, not after.

const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const md = require("react-icons/md");

const SKILL_DIR = process.env.PPTX_SKILL_DIR;
const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "presentation", "PRISM-talk.pptx");

// ---- Theme: colors sampled from src/icons/icon128.png ------------------------------------
const THEME = {
  name: "PRISM",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "0D2019", // ink: the logo's outline
    lt1: "FFFFFF",
    dk2: "1D805F", // deep mint: labels, eyebrows
    lt2: "E6FAF2", // mint tint: panels
    accent1: "2DE0A5", // logo mint (dominant brand color)
    accent2: "4D7CFF", // logo blue ray
    accent3: "FF5D5D", // logo coral ray
    accent4: "FFD166", // logo yellow ray
    accent5: "4A5B55", // muted ink for secondary text
    accent6: "D1007A", // magenta: PLACEHOLDERS ONLY (not in the logo, so it reads as "unfinished")
    hlink: "4D7CFF",
    folHlink: "1D805F",
  },
};
const HEX = THEME.colors; // hex-only options (shadows, icon rasters)

const W = 13.333;
const M = 0.6; // side margin
const CW = W - 2 * M; // content width

// ---- Helpers ----------------------------------------------------------------------------------
async function iconData(Comp, hex, px = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { size: px, color: "#" + hex }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

function shadow() {
  return { type: "outer", color: HEX.dk1, opacity: 0.14, blur: 10, offset: 2, angle: 90 };
}

async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in, 16:9
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.author = "Manush Patel";
  pres.company = "Stony Brook University";
  pres.subject = "CSE 518 research talk";
  pres.title = "PRISM: gestures that know what you're pointing at";
  const C = pres.SchemeColor;

  // Raster assets
  const logo = "image/png;base64," + fs.readFileSync(path.join(ROOT, "src", "icons", "icon128.png")).toString("base64");
  // Demo-clip poster, swappable: put a fresh product screenshot at presentation/assets/poster.png
  // and rebuild. It is center-cropped to 16:9 (supply 16:9 for an exact fit). Without the file the
  // demo box is drawn empty. The store-assets screenshots are deliberately NOT used: they show the
  // old bug where guide labels wrap one word per line ("Scroll / to / top").
  // Framing, tuned for the current poster (guide plates in the upper-middle of a 1280x800 shot):
  // crop keeps the bottom of the image, and the DEMO CLIP label goes bottom-right, clear of the
  // plates. For a different poster, change these two and check the slide-2 render.
  const POSTER_CROP = "bottom"; // sharp position: "centre", "top", "bottom", "left", "right"
  const POSTER_TAG_CORNER = "bottom-right"; // "top-left", "top-right", "bottom-left", "bottom-right"
  const POSTER_TRIM_RIGHT_PX = 16; // the browser's scrollbar down the screenshot's right edge; 0 if none
  const POSTER = path.join(ROOT, "presentation", "assets", "poster.png");
  let posterData = null;
  if (fs.existsSync(POSTER)) {
    const meta = await sharp(POSTER).metadata();
    const buf = await sharp(POSTER)
      .extract({ left: 0, top: 0, width: meta.width - POSTER_TRIM_RIGHT_PX, height: meta.height })
      .resize({ width: 1600, height: 900, fit: "cover", position: POSTER_CROP })
      .png()
      .toBuffer();
    posterData = "image/png;base64," + buf.toString("base64");
  }
  console.log(posterData ? "poster: " + POSTER : "poster: none (presentation/assets/poster.png not found); demo box drawn empty");
  const ink = HEX.dk1;
  const ic = {
    mouse: await iconData(md.MdMouse, ink),
    keyboard: await iconData(md.MdKeyboard, ink),
    gesture: await iconData(md.MdGesture, ink),
    split: await iconData(md.MdCallSplit, ink),
    eye: await iconData(md.MdVisibility, ink),
    store: await iconData(md.MdStorefront, ink),
    play: await iconData(md.MdPlayArrow, "FFFFFF"),
    chart: await iconData(md.MdBarChart, HEX.accent6),
  };

  // ---- Layout (pptxgenjs calls it a slide master; it is one layout) ---------------------------
  pres.defineSlideMaster({
    title: "PRISM Content",
    background: { color: C.background1 },
    margin: [0.5, M, 0.5, M],
    objects: [
      { image: { data: logo, x: W - M - 0.62, y: 0.42, w: 0.62, h: 0.62, altText: "PRISM logo" } },
      {
        placeholder: {
          options: {
            name: "eyebrow", type: "body", x: M, y: 0.4, w: 10.5, h: 0.36,
            fontSize: 20, bold: true, color: C.text2, charSpacing: 2, margin: 0, valign: "middle",
          },
          text: "",
        },
      },
      {
        placeholder: {
          options: {
            name: "title", type: "title", x: M, y: 0.8, w: 11.3, h: 0.75,
            fontSize: 38, bold: true, color: C.text1, margin: 0, valign: "top", align: "left",
          },
          text: "",
        },
      },
    ],
  });

  // Shared building blocks ------------------------------------------------------------------
  function iconCircle(slide, img, x, y, d, fill, name) {
    slide.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: name + "-circle" });
    const p = d * 0.22;
    slide.addImage({ data: img, x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: name, objectName: name + "-icon" });
  }

  function placeholderBox(slide, { x, y, w, h, text, fontSize = 22, name, align = "center" }) {
    slide.addShape(pres.ShapeType.roundRect, {
      x, y, w, h, rectRadius: 0.08,
      fill: { color: C.accent6, transparency: 88 },
      line: { color: C.accent6, width: 2.5, dashType: "dash" },
      objectName: name + "-frame",
    });
    slide.addText(text, {
      x: x + 0.15, y, w: w - 0.3, h, isTextBox: true, margin: 0,
      fontSize, bold: true, color: C.accent6, align, valign: "middle", objectName: name + "-text",
    });
  }

  // =============================================================================================
  // SLIDE 1: Research problem (45 s)
  // =============================================================================================
  pres.addSection({ title: "1 Research problem" });
  const s1 = pres.addSlide({ masterName: "PRISM Content", sectionTitle: "1 Research problem" });
  s1.addText("1 · RESEARCH PROBLEM", { placeholder: "eyebrow" });
  s1.addText("PRISM: gestures that know what you're pointing at", { placeholder: "title" });
  s1.addText("Manush Patel  ·  CSE 518 Human-Computer Interaction  ·  Stony Brook University", {
    x: M, y: 1.52, w: 11.3, h: 0.36, isTextBox: true, margin: 0, fontSize: 20, color: C.accent5, objectName: "byline",
  });

  // Left: what each command costs today (three rows)
  const rows1 = [
    { img: ic.mouse, fill: C.accent3, name: "menu", head: "Right-click menu", body: "aim, then search the menu" },
    { img: ic.keyboard, fill: C.accent4, name: "shortcut", head: "Keyboard shortcut", body: "remember it, move your hand to it" },
    { img: ic.gesture, fill: C.accent2, name: "gestures", head: "Mouse gestures skip both, but", body: "one fixed set everywhere, and no map of what's available" },
  ];
  let y = 2.15;
  const rowH = [0.9, 0.9, 1.3];
  rows1.forEach((r, i) => {
    iconCircle(s1, r.img, M, y + 0.02, 0.78, r.fill, r.name);
    s1.addText(
      [
        { text: r.head, options: { bold: true, fontSize: 26, breakLine: true } },
        { text: r.body, options: { fontSize: 24 } },
      ],
      { x: M + 1.05, y, w: 5.75, h: rowH[i], isTextBox: true, margin: 0, color: C.text1, valign: "top", objectName: r.name + "-text" }
    );
    y += rowH[i] + 0.16;
  });

  // Right: KLM stat card
  const kx = 7.75, ky = 2.15, kw = W - M - 7.75, kh = 3.35;
  s1.addShape(pres.ShapeType.roundRect, { x: kx, y: ky, w: kw, h: kh, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: "none" }, objectName: "klm-card" });
  s1.addText("Expert time per command", { x: kx + 0.35, y: ky + 0.2, w: kw - 0.7, h: 0.4, isTextBox: true, margin: 0, fontSize: 24, bold: true, color: C.text1, objectName: "klm-head" });
  s1.addText("predicted (Keystroke-Level Model)", { x: kx + 0.35, y: ky + 0.6, w: kw - 0.7, h: 0.36, isTextBox: true, margin: 0, fontSize: 20, italic: true, color: C.text2, objectName: "klm-sub" });
  s1.addText("Right-click menu", { x: kx + 0.35, y: ky + 1.05, w: kw - 0.7, h: 0.4, isTextBox: true, margin: 0, fontSize: 24, color: C.accent5, valign: "middle", objectName: "klm-menu-label" });
  s1.addText("≈ 2.85 s", { x: kx + 0.35, y: ky + 1.42, w: kw - 0.7, h: 0.72, isTextBox: true, margin: 0, fontSize: 44, bold: true, color: C.text1, valign: "middle", objectName: "klm-menu-value" });
  s1.addText("PRISM gesture", { x: kx + 0.35, y: ky + 2.22, w: kw - 0.7, h: 0.4, isTextBox: true, margin: 0, fontSize: 24, color: C.accent5, valign: "middle", objectName: "klm-prism-label" });
  placeholderBox(s1, { x: kx + 0.3, y: ky + 2.64, w: kw - 0.6, h: 0.5, text: "[KLM: fill after pilot]", fontSize: 20, name: "klm-prism" });

  // Bottom: the research question
  const qy = 5.8, qh = 1.2;
  s1.addShape(pres.ShapeType.roundRect, { x: M, y: qy, w: CW, h: qh, rectRadius: 0.15, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "question-panel" });
  s1.addShape(pres.ShapeType.ellipse, { x: M + 0.3, y: qy + 0.225, w: 0.75, h: 0.75, fill: { color: C.text1 }, line: { type: "none" }, objectName: "question-mark-circle" });
  s1.addText("?", { x: M + 0.3, y: qy + 0.225, w: 0.75, h: 0.75, isTextBox: true, margin: 0, fontSize: 36, bold: true, color: C.accent1, align: "center", valign: "middle", objectName: "question-mark" });
  s1.addText([
    { text: "Can gestures that depend on context, with live guidance, be ", options: {} },
    { text: "fast", options: { underline: { style: "sng" } } },
    { text: " and ", options: {} },
    { text: "learnable", options: { underline: { style: "sng" } } },
    { text: "?", options: {} },
  ], { x: M + 1.3, y: qy, w: CW - 1.6, h: qh, isTextBox: true, margin: 0, fontSize: 28, bold: true, color: C.text1, valign: "middle", objectName: "question-text" });

  s1.addNotes([
    "[0:00 to 0:45 · RESEARCH PROBLEM · about 95 spoken words. Bracketed lines are cues, not speech.]",
    "",
    "Hi, I'm Manush, and this is PRISM: gestures that know what you're pointing at.",
    "",
    "Take a common browser command, like opening a link in a new tab. You either right-click, aim, and search the menu, which the Keystroke-Level Model predicts takes about 2.85 seconds for an expert. Or you remember a shortcut and move your hand to the keys.",
    "[PILOT FILL, optional: add \"...versus ___ seconds for a PRISM flick.\" Leave this out until the pilot has measured the flick time and the slide's magenta box is filled.]",
    "",
    "Mouse gestures skip both. But today's tools use one fixed set everywhere, and give you no map of what's available.",
    "",
    "So my question: can gestures that depend on context, with live guidance, be fast and learnable?",
  ].join("\n"));

  // =============================================================================================
  // SLIDE 2: Research approach (75 s)
  // =============================================================================================
  pres.addSection({ title: "2 Research approach" });
  const s2 = pres.addSlide({ masterName: "PRISM Content", sectionTitle: "2 Research approach" });
  s2.addText("2 · RESEARCH APPROACH", { placeholder: "eyebrow" });
  s2.addText("What's under the cursor picks the command", { placeholder: "title" });

  // Demo clip placeholder (16:9). With a poster: image, frame, and the tag in POSTER_TAG_CORNER.
  // Without one: a tinted box with the tag centered.
  const dx = M, dy = 1.85, dw = 5.6, dh = dw * 9 / 16;
  if (posterData) {
    s2.addImage({ data: posterData, x: dx, y: dy, w: dw, h: dh, altText: "PRISM guide on a web page (poster frame for the demo clip)", objectName: "demo-poster" });
  }
  s2.addShape(pres.ShapeType.rect, {
    x: dx, y: dy, w: dw, h: dh,
    fill: posterData ? { type: "none" } : { color: C.accent6, transparency: 88 },
    line: { color: C.accent6, width: 3.5, dashType: "dash" }, objectName: "demo-frame",
  });
  const tagW = 3.05, tagH = 0.8;
  const corner = posterData ? POSTER_TAG_CORNER : "center";
  const tagX = corner === "center" ? dx + (dw - tagW) / 2 : corner.endsWith("left") ? dx + 0.1 : dx + dw - tagW - 0.1;
  const tagY = corner === "center" ? dy + (dh - tagH) / 2 : corner.startsWith("top") ? dy + 0.1 : dy + dh - tagH - 0.1;
  s2.addShape(pres.ShapeType.roundRect, { x: tagX, y: tagY, w: tagW, h: tagH, rectRadius: 0.08, fill: { color: C.accent6 }, line: { type: "none" }, objectName: "demo-tag" });
  s2.addImage({ data: ic.play, x: tagX + 0.07, y: tagY + 0.14, w: 0.52, h: 0.52, altText: "play", objectName: "demo-tag-icon" });
  s2.addText([
    { text: "DEMO CLIP (20 s):", options: { breakLine: true } },
    { text: "insert video here" },
  ], { x: tagX + 0.62, y: tagY, w: 2.4, h: tagH, isTextBox: true, margin: 0, fontSize: 20, bold: true, color: C.background1, valign: "middle", objectName: "demo-tag-text" });

  // Right: three steps
  const steps = [
    { n: "1", fill: C.accent3, runs: [{ text: "Press", b: true }, { text: " and hold the right button on a page, link, image or text" }] },
    { n: "2", fill: C.accent4, runs: [{ text: "Pause 250 ms", b: true }, { text: ": a guide shows the commands. Experts just flick." }] },
    { n: "3", fill: C.accent2, runs: [{ text: "Drag", b: true }, { text: " in 4 directions, up to 2 strokes: 16 commands" }] },
  ];
  const sx = 6.6, sw = W - M - sx;
  let sy = 1.85;
  steps.forEach((st, i) => {
    s2.addShape(pres.ShapeType.ellipse, { x: sx, y: sy, w: 0.6, h: 0.6, fill: { color: st.fill }, line: { type: "none" }, objectName: `step${st.n}-circle` });
    s2.addText(st.n, { x: sx, y: sy, w: 0.6, h: 0.6, isTextBox: true, margin: 0, fontSize: 26, bold: true, color: C.text1, align: "center", valign: "middle", objectName: `step${st.n}-num` });
    s2.addText(st.runs.map((r) => ({ text: r.text, options: { bold: !!r.b } })), {
      x: sx + 0.8, y: sy - 0.04, w: sw - 0.8, h: 0.85, isTextBox: true, margin: 0, fontSize: 24, color: C.text1, valign: "top", objectName: `step${st.n}-text`,
    });
    sy += 0.95;
  });
  s2.addText("Short right-click still opens the normal menu", {
    x: sx, y: sy + 0.05, w: sw, h: 0.42, isTextBox: true, margin: 0, fontSize: 24, italic: true, color: C.accent5, objectName: "short-click-note",
  });

  // Bottom: study design strip
  const ty = 5.3, th = 1.7;
  s2.addShape(pres.ShapeType.roundRect, { x: M, y: ty, w: CW, h: th, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: "none" }, objectName: "study-panel" });
  // 2 x 2 design matrix
  const gx = M + 0.25, gy = ty + 0.19, lw = 1.5, cw = 1.2, rh = 0.38;
  const lab = { isTextBox: true, margin: 0, fontSize: 20, color: C.text1, valign: "middle" };
  s2.addText("Vocabulary", { ...lab, x: gx, y: gy, w: lw - 0.1, h: rh, align: "right", italic: true, color: C.text2, objectName: "grid-factor-vocab" });
  s2.addText("Guide off", { ...lab, x: gx + lw, y: gy, w: cw, h: rh, align: "center", bold: true, objectName: "grid-col-off" });
  s2.addText("Guide on", { ...lab, x: gx + lw + cw + 0.1, y: gy, w: cw, h: rh, align: "center", bold: true, objectName: "grid-col-on" });
  ["Fixed", "Contextual"].forEach((r, ri) => {
    const ry = gy + rh + 0.08 + ri * (rh + 0.1);
    s2.addText(r, { ...lab, x: gx, y: ry, w: lw - 0.1, h: rh, align: "right", bold: true, objectName: `grid-row-${r}` });
    [0, 1].forEach((ci) => {
      const hot = ri === 1 && ci === 1;
      s2.addShape(pres.ShapeType.roundRect, {
        x: gx + lw + ci * (cw + 0.1), y: ry, w: cw, h: rh, rectRadius: 0.06,
        fill: { color: hot ? C.accent1 : C.background1 }, line: { color: C.text2, width: 1 }, objectName: `grid-cell-${ri}${ci}`,
      });
      if (hot) s2.addText("PRISM", { ...lab, x: gx + lw + ci * (cw + 0.1), y: ry, w: cw, h: rh, align: "center", bold: true, objectName: "grid-cell-prism" });
    });
  });
  s2.addText([
    { text: "Within-subjects 2 × 2 · N = 16", options: { bold: true, breakLine: true } },
    { text: "Williams square · 4 blocks × 24 trials", options: { breakLine: true } },
    { text: "Measures: selection time, accuracy,", options: { breakLine: true } },
    { text: "NASA-RTLX workload, SUS usability" },
  ], { x: gx + lw + 2 * cw + 0.6, y: ty, w: W - M - 0.3 - (gx + lw + 2 * cw + 0.6), h: th, isTextBox: true, margin: 0, fontSize: 24, color: C.text1, valign: "middle", objectName: "study-text" });

  s2.addNotes([
    "[0:45 to 2:00 · RESEARCH APPROACH · about 155 spoken words]",
    "",
    "Here's how it works. You hold the right mouse button and drag in one of four directions, up to two strokes. What a stroke does depends on what's under the cursor when you press: the page, a link, an image, or selected text. So flicking left on the page goes back, but on a link it copies the link. That's how four directions cover sixteen commands.",
    "",
    "[>> PLAY DEMO CLIP NOW (20 s). Talk over it with the next paragraph.]",
    "If you're not sure, hold still for a quarter of a second, and a guide appears around the cursor showing the commands available there. That's feedforward: you see the options before you commit. Experts skip the guide and just flick.",
    "[Clip ends about here.]",
    "",
    "And a short right-click still opens the normal menu.",
    "",
    "The study is a within-subjects two-by-two: a fixed versus a contextual vocabulary, crossed with the guide off versus on. Sixteen participants, counterbalanced with a Williams square, four blocks of twenty-four trials. I measure selection time, accuracy, workload with NASA-RTLX, and usability with SUS.",
  ].join("\n"));

  // =============================================================================================
  // SLIDE 3: Contribution and evaluation (60 s)
  // =============================================================================================
  pres.addSection({ title: "3 Contribution and evaluation" });
  const s3 = pres.addSlide({ masterName: "PRISM Content", sectionTitle: "3 Contribution and evaluation" });
  s3.addText("3 · CONTRIBUTION AND EVALUATION", { placeholder: "eyebrow" });
  s3.addText("What's new, and how we'll know it works", { placeholder: "title" });

  // Left: novel contributions
  const colL = 6.65; // wide enough that each novel body stays on 2 lines at 24 pt
  s3.addText("NOVEL", { x: M, y: 1.85, w: colL, h: 0.36, isTextBox: true, margin: 0, fontSize: 20, bold: true, charSpacing: 2, color: C.text2, objectName: "novel-label" });
  const novel = [
    { img: ic.split, fill: C.accent3, name: "novel-vocab", head: "Context-dependent vocabulary", body: "same stroke, different command on a link, image or text" },
    { img: ic.eye, fill: C.accent4, name: "novel-guide", head: "Dwell-revealed guide", body: "surveyed gesture tools: none show all available commands before you move" },
    { img: ic.store, fill: C.accent2, name: "novel-shipped", head: "Shipped and public", body: "live on the Chrome Web Store, free, collects no data" },
  ];
  let ny = 2.35;
  novel.forEach((r) => {
    iconCircle(s3, r.img, M, ny + 0.02, 0.78, r.fill, r.name);
    s3.addText([
      { text: r.head, options: { bold: true, fontSize: 26, breakLine: true } },
      { text: r.body, options: { fontSize: 24 } },
    ], { x: M + 1.05, y: ny, w: colL - 1.05, h: 1.25, isTextBox: true, margin: 0, color: C.text1, valign: "top", objectName: r.name + "-text" });
    ny += 1.5;
  });

  // Right: pre-registered success criteria + results placeholder
  const rx = 7.55, rw = W - M - rx;
  s3.addText("PRE-REGISTERED SUCCESS CRITERIA", { x: rx, y: 1.85, w: rw, h: 0.36, isTextBox: true, margin: 0, fontSize: 20, bold: true, charSpacing: 2, color: C.text2, objectName: "criteria-label" });
  const crit = [
    { v: "≥ 80%", l: "accuracy", q: "contextual + guide" },
    { v: "≤ 4 s", l: "mean selection time", q: "guided, final block" },
    { v: "≥ 68", l: "SUS usability" },
    { v: "≤ 50", l: "NASA-RTLX workload" },
  ];
  const cy0 = 2.4;
  const crh = crit.map((c) => (c.q ? 0.76 : 0.52));
  const critH = crh.reduce((a, b) => a + b, 0);
  s3.addShape(pres.ShapeType.roundRect, { x: rx, y: cy0 - 0.12, w: rw, h: critH + 0.24, rectRadius: 0.12, fill: { color: C.background2 }, line: { type: "none" }, objectName: "criteria-panel" });
  let yy = cy0;
  crit.forEach((c, i) => {
    s3.addText(c.v, { x: rx + 0.25, y: yy, w: 1.45, h: crh[i], isTextBox: true, margin: 0, fontSize: 30, bold: true, color: C.text1, valign: "middle", objectName: `crit${i}-value` });
    const runs = [{ text: c.l, options: { fontSize: 24, color: C.text1, breakLine: !!c.q } }];
    if (c.q) runs.push({ text: c.q, options: { fontSize: 20, color: C.accent5 } });
    s3.addText(runs, { x: rx + 1.75, y: yy, w: rw - 1.9, h: crh[i], isTextBox: true, margin: 0, valign: "middle", objectName: `crit${i}-label` });
    yy += crh[i];
  });
  const py = cy0 + critH + 0.4, ph = 7.0 - py;
  placeholderBox(s3, { x: rx, y: py, w: rw, h: ph, text: "", name: "results" });
  s3.addImage({ data: ic.chart, x: rx + 0.3, y: py + (ph - 0.75) / 2, w: 0.75, h: 0.75, altText: "chart placeholder", objectName: "results-icon" });
  s3.addText("[RESULT: mean selection time by condition, from study]", {
    x: rx + 1.25, y: py, w: rw - 1.45, h: ph, isTextBox: true, margin: 0, fontSize: 24, bold: true, color: C.accent6, valign: "middle", objectName: "results-label",
  });

  s3.addNotes([
    "[2:00 to 3:00 · CONTRIBUTION AND EVALUATION · about 125 spoken words, including the results line]",
    "",
    "So what's new? Three things.",
    "",
    "First, a context-dependent gesture vocabulary: the same stroke means different things on a link, an image, or text.",
    "",
    "Second, a guide revealed by dwelling. A survey of existing gesture tools found none that shows all the available commands before you move.",
    "",
    "Third, it's shipped and public: PRISM is live on the Chrome Web Store, free, and it collects no data.",
    "",
    "How will I know it works? The success criteria are pre-registered: at least 80 percent accuracy with contextual gestures and the guide; a mean selection time of 4 seconds or less, guided, in the final block; SUS of at least 68; and RTLX workload of 50 or less.",
    "",
    "[RESULTS FILL: say only real numbers from the study, one short sentence. Until the study has run, say exactly this instead:]",
    "The study runs next, and its results go on this chart.",
    "",
    "Thank you.",
  ].join("\n"));

  await pres.writeFile({ fileName: OUT });
  const { applyTheme } = require(path.join(SKILL_DIR, "scripts", "apply_theme.js"));
  await applyTheme(OUT, THEME);
  console.log("wrote " + OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
