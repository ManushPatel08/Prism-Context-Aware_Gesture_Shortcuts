# PRISM — making the extension live on the Chrome Web Store

Step by step, from here to a public listing. **About 45 minutes of your time, then Google's review**, which
takes days to a few weeks because the extension runs on every website. The texts to paste are in
`docs/extension/STORE-LISTING.md` (§ numbers below refer to it).

**Ready already:** ✅ privacy policy live at `https://manushpatel08.github.io/Prism-privacy_policy/` ·
✅ icons · ✅ promo tile `store-assets/promo-small-440x280.png` · ✅ `npm run pack` · ✅ all 16 commands
verified in Chrome.

---

## Step 1 — Final package check (5 min)

1. In PowerShell, from the project folder: `npm run pack`. This writes `dist\prism-extension-1.0.0.zip`.
2. Right-click the ZIP → **Extract All…** → a **new** folder, e.g. `Desktop\prism-final`.
3. `chrome://extensions` → **Remove** every PRISM card → **Load unpacked** → `Desktop\prism-final`.
4. In a **fresh** tab on Wikipedia, check four things: link `D` opens a background tab · image `D` saves a
   file to Downloads · page `L` goes back · holding still blooms the guide.
5. All fine → this ZIP is what you upload. Afterwards you can go back to loading `src\` for development.

## Step 2 — Account housekeeping (5 min, first time only)

In the Developer Dashboard → **Account** (left menu):

1. **Contact email:** add it and **verify** it. Google sends a link. Publishing is blocked until it is verified.
2. **Trader / non-trader declaration** (asked for EU consumer law): choose **non-trader**. This is a
   non-commercial student research project with no payments.
3. **Publisher display name:** e.g. `Manush Patel`. It is shown on the listing.

## Step 3 — Take the screenshot (10 min)

The Store needs **at least one 1280×800** (or 640×400) image. It should show the guide in use.

1. Open a clean page with a picture and links, e.g. `https://en.wikipedia.org/wiki/Fitts%27s_law`.
   Close other tabs. Hide the bookmarks bar: **Ctrl + Shift + B**.
2. Open **Snipping Tool** (Start → "Snipping Tool") → mode **Window** → set **delay: 5 seconds** → **New**.
3. Within 5 s, switch to Chrome, **press and hold the right button on a link and stay still** until the
   guide blooms. Keep holding until the snip is taken.
4. Save it as PNG, e.g. `store-assets\screenshot-1.png`.
5. Resize to exactly 1280×800: open it in **Paint** → **Crop** to a 16:10 area (1280 wide × 800 tall
   ratio) → **Resize** → *Pixels*, untick "Maintain aspect ratio" → 1280 × 800 → Save.
6. Optional second screenshot: the options page's collision warning (`chrome://extensions` → PRISM →
   Details → Extension options → record `D`, context *link* → Save).

**Check:** no personal info, no other tabs, no bookmarks bar.

## Step 4 — Create the item (5 min)

1. Dashboard → **Items** → **+ New item**.
2. Upload `dist\prism-extension-1.0.0.zip`.
3. If it's rejected at upload, the message names the problem. Send it to the lead.

## Step 5 — Store listing tab (10 min)

| Field | What to enter |
|---|---|
| Description | §3 of `STORE-LISTING.md` (the detailed description) |
| Category | **Tools** (listed under the *Productivity* group heading, which itself is not selectable) |
| Language | English |
| Store icon (128×128) | `src\icons\icon128.png` |
| Screenshots | your 1280×800 image(s) from step 3 |
| Small promo tile (440×280) | `store-assets\promo-small-440x280.png` |
| Marquee / large tile | leave empty (optional) |
| Official URL / homepage | optional; you can use the privacy page URL or leave it empty |
| Support URL | optional; leave empty or use the privacy page URL (it has your contact) |

The **name** and **short summary** come from `manifest.json` automatically. **Save draft.**

## Step 6 — Privacy tab (10 min)

| Field | What to enter |
|---|---|
| Single purpose | §4 |
| `bookmarks` justification | §5 → *bookmarks* |
| `storage` justification | §5 → *storage* |
| `downloads` justification | §5 → *downloads* |
| Host permission justification | §5 → *Host permissions* (and, if there is a separate box for content-script site access, §5 → *Broad content-script match*) |
| Are you using remote code? | **No.** If it asks why, paste the sentence from §6 |
| Data usage: what user data is collected? | tick **nothing** |
| The three certifications | **tick all three** |
| Privacy policy URL | `https://manushpatel08.github.io/Prism-privacy_policy/` |

**Save draft.**

## Step 7 — Test instructions tab (if shown, 2 min)

Reviewers need to know how to use it. Paste:

> Right-drag (hold the right mouse button and drag ~60 px) on any web page. On a link, drag down to open it in
> a background tab; hold still for a quarter-second to see all available commands. A right-click that moves
> less than 10 px still opens the normal context menu. Options page: record a custom gesture and bind it to a
> command. No account or login is needed.

## Step 8 — Distribution tab (2 min)

- **Visibility:** **Public** (anyone can find it) or **Unlisted** (only people with the link). For a course
  project, **Unlisted** is a sensible choice: you share the link with your instructor and participants, and
  strangers don't install it. You can switch to Public later without re-review.
- **Regions:** all regions.
- **Pricing:** free.

## Step 9 — Submit (1 min)

1. Top right → **Submit for review**. If the button is greyed out, a required field is missing. The dashboard
   marks it in red.
2. Tick **"publish automatically after review"** if offered, so it goes live the moment it's approved.

## Step 10 — While in review, and after

- **Status** shows *Pending review* → *Published* (or *Rejected* with reasons, by email).
- **Rejected?** Send the email to the lead. The usual causes are a permission justification a reviewer found
  too thin, or the listing and the behaviour not matching. Fix, **bump the version** in `src\manifest.json`
  (1.0.0 → 1.0.1), `npm run pack`, upload the new ZIP, resubmit.
- **Published:** the listing URL appears on the item page. Put it in `PRISM-HANDOFF.md` and your report.
- **Any later change:** bump the version → `npm run pack` → upload → submit again. If the pilot changes
  10 px / 34 px / 250 ms, update §3's wording too.
