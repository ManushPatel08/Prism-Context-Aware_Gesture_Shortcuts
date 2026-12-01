// Inlines the line icons the HTML talk deck uses (presentation/deck/index.html) as an SVG sprite,
// between the <!-- icons:start --> and <!-- icons:end --> markers, so the deck stays one file.
//   cd presentation/build && node deck-icons.js
// Icons: Lucide (ISC licence), via react-icons/lu.
const fs = require("fs");
const path = require("path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const lu = require("react-icons/lu");

const WANT = {
  list: ["LuList"],
  keyboard: ["LuKeyboard"],
  mouse: ["LuMouse"],
  pointer: ["LuMousePointer2"],
  page: ["LuFileText"],
  link: ["LuLink"],
  text: ["LuTextSelect", "LuTextSelection", "LuTextCursor"],
  timer: ["LuTimer"],
  eye: ["LuEye"],
  eyeoff: ["LuEyeOff"],
  move: ["LuMove"],
  check: ["LuCircleCheck", "LuCheckCircle"],
  lock: ["LuLock"],
  crosshair: ["LuCrosshair"],
  users: ["LuUsers"],
  repeat: ["LuRepeat"],
  puzzle: ["LuPuzzle"],
  flask: ["LuFlaskConical"],
};

const symbols = [];
for (const [id, names] of Object.entries(WANT)) {
  const name = names.find((n) => lu[n]);
  if (!name) throw new Error(`no Lucide icon for "${id}" (tried ${names.join(", ")})`);
  const svg = renderToStaticMarkup(React.createElement(lu[name]));
  const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  symbols.push(`  <symbol id="i-${id}" viewBox="0 0 24 24">${inner}</symbol>`);
  console.log(`${id.padEnd(10)} ${name}`);
}

const sprite =
  `<!-- icons:start -->\n<svg width="0" height="0" style="position:absolute" aria-hidden="true">\n` +
  `<defs>\n${symbols.join("\n")}\n</defs>\n</svg>\n<!-- icons:end -->`;

const file = path.resolve(__dirname, "..", "deck", "index.html");
const html = fs.readFileSync(file, "utf8");
const re = /<!-- icons:start -->[\s\S]*?<!-- icons:end -->/;
if (!re.test(html)) throw new Error("index.html has no icons:start/icons:end markers");
fs.writeFileSync(file, html.replace(re, sprite));
console.log(`wrote ${symbols.length} icons into ${path.relative(process.cwd(), file)}`);
