// Crops the guide screenshots for the HTML talk deck (presentation/deck/).
//   cd presentation/build && node deck-images.js <folder with page.png, link.png, selection.png>
// Sources: 1280x800 captures at device scale 2 (2560x1600) of PRISM's guide on Laws of UX's
// "Fitts's Law" page (lawsofux.com/fittss-law/, dark theme). Each crop is 640x500 CSS px around
// every plate of the guide, saved at 1088x850 (twice the 544x425 frame on the slide).
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

const SRC = process.argv[2];
const OUT = path.resolve(__dirname, "..", "deck", "img");
fs.mkdirSync(OUT, { recursive: true });

// CSS px boxes (x2 for the 2560x1600 image); the plates' boxes were read from the guide itself.
const crops = [
  { from: "page.png", to: "guide-page.png", box: { left: 300, top: 110 } },
  { from: "link.png", to: "guide-link.png", box: { left: 60, top: 80 } },
  { from: "selection.png", to: "guide-selection.png", box: { left: 200, top: 133 } },
];

(async () => {
  for (const c of crops) {
    const region = { left: c.box.left * 2, top: c.box.top * 2, width: 1280, height: 1000 };
    await sharp(path.join(SRC, c.from)).extract(region).resize(1088, 850).png().toFile(path.join(OUT, c.to));
    console.log(`${c.to}  from ${c.from} at ${c.box.left},${c.box.top} (640x500 CSS px)`);
  }
})();
