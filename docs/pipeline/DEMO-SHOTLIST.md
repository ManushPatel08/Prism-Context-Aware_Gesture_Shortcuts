# PRISM: demo clip for the 1 December talk

**Target:** one silent clip of about 20 s that plays on slide 2 while you talk. It's recorded, not live: over
Zoom a live demo risks lag, and screen-share can hide pop-ups.

## Set up once (10 min)

1. Make a clean Chrome profile for the demo: Chrome profile icon (top right) → **Add** → *Continue without an
   account* → name it **Demo**.
2. In that window: `chrome://extensions` → switch on **Developer mode** → **Load unpacked** → choose the
   project's `src` folder. (That's the newest build, including 1.1.0, so you don't need to wait for the Store.)
3. Hide the bookmarks bar (**Ctrl + Shift + B**), close every other tab, and maximise the window.
4. Open `https://en.wikipedia.org/wiki/Fitts%27s_law`. It's public, it's relevant to an HCI audience, and it
   has links, an image and text in view.
5. Practise each shot below twice before recording.

## Record

**Win + Shift + R** (Snipping Tool video) → select the Chrome window → **Start**. Record all the shots in
one take, about 30 s; trim it to about 20 s afterwards in the Photos/Clipchamp editor if needed.

| # | Show | Do | Length |
|---|---|---|---|
| 1 | **The guide** (the core idea) | Right-press on empty page space and **hold still** until the guide appears. Hold about 1 s so viewers can read it. Then flick **down**: the page scrolls to the bottom. Flick **up** to come back | 5 s |
| 2 | **Context changes the commands** | Right-press-and-hold **on a link**: the guide now shows *link* commands. Flick **down**: a background tab appears in the tab strip | 4 s |
| 3 | **Text** | Double-click the word **"ergonomics"** to select it, then right-press-and-hold on it: Define / Search this / Copy. Flick **down**: Wiktionary opens | 4 s |
| 4 | **Expert speed** (no waiting) | Back on the article, with no pause: flick down on two links in a row (two background tabs), then **down, then right** (closes the current tab) | 3 s |
| 5 | **Undo** (1.1.0) | **Down, then left**: the closed tab comes back | 2 s |

**Shot 4 matters:** it shows that experts never wait for the guide. That's the claim on slide 2.

## Check before using it

- No personal tabs, bookmarks, email or account name visible anywhere in the frame.
- The guide labels are each on one line (if a label breaks one word per line, the build is old: reload the
  extension).
- Save as `presentation/demo.mp4`. The slide-2 placeholder is where it goes: in PowerPoint, **Insert → Video
  → This Device**, then set it to **Start: Automatically**.
