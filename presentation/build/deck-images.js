// Crops the guide screenshots for the HTML talk deck (presentation/deck/).
//   cd presentation/build && node deck-images.js
// Sources: store-assets/new/*.png, 1280x800 captures of the extension's guide on Wikipedia's
// "Fitts's law" article. Each crop is centred on the press point and keeps every plate.
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "presentation", "deck", "img");
fs.mkdirSync(OUT, { recursive: true });

const crops = [
  { from: "1-page-guide.png", to: "guide-page.png", box: { left: 185, top: 150, width: 570, height: 445 } },
  { from: "2-link-guide.png", to: "guide-link.png", box: { left: 325, top: 120, width: 610, height: 476 } },
  { from: "3-selection-guide.png", to: "guide-selection.png", box: { left: 205, top: 85, width: 500, height: 390 } },
];

(async () => {
  for (const c of crops) {
    await sharp(path.join(ROOT, "store-assets", "new", c.from)).extract(c.box).png().toFile(path.join(OUT, c.to));
    console.log(`${c.to}  ${c.box.width}x${c.box.height}`);
  }
  fs.copyFileSync(path.join(ROOT, "src", "icons", "icon128.png"), path.join(OUT, "logo.png"));
  console.log("logo.png");
})();
