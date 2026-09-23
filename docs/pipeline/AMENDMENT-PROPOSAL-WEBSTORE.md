# Amendment proposal — making the Chrome Web Store release a project deliverable

**Status: PROPOSAL. Nothing has been changed in `docs/SRS.md`, `docs/PLAN.md` or `docs/VRM.md`.**
Drafted 2026-09-22 by the lead after the student chose route B ("make it a deliverable") on the
Web Store question. Those three files are read-only to the lead except under an explicit per-task
authorisation; this document is what that authorisation would approve.

**Read the recommendation in §3 before the options. It argues for doing less than route B implies,
for a specific reason that this project has already been bitten by once.**

---

## 1. What is true today

| | |
|---|---|
| SRS §3.5 | The extension is the **demonstrator**. FR-21, FR-22, FR-23 — all **`Could`** priority |
| FR-21/22/23 status | **All passed**, 2026-09-22, in a real browser (`VERIFICATION-EXT.md` §4.4) |
| PLAN | The extension sits in **Phase 6**, alongside analysis and final delivery |
| VRM | **34 rows.** 14 passed · 2 passed (harness) · 14 partial · 0 awaiting operator · 3 awaiting study data · 1 not met |
| `manifest.json` | Being updated now (W-T10): icons, honest description, version 1.0.0. **Metadata only — no behaviour change**, so the shipped build stays identical to the verified one |
| Developer account | **Purchased.** Nothing on the account side blocks submission |

## 2. The problem with writing "published" into the requirements

**You do not control the verification.** A requirement reading *"the extension shall be published on
the Chrome Web Store"* can only be closed when **Google** approves it. Review for broad host
permissions — which this extension needs, because its content script matches `http://*/*` — runs to
weeks and can come back with change requests or a rejection.

**This project has already paid for that mistake once.** NFR-08 was written to require 3 browsers ×
2 operating systems, and six of its twelve cells turned out to be **permanently blocked** for want of
a Mac. The requirement then had to be narrowed on 2026-09-21, and the write-up now carries a declared
limitation about WebKit being untested. A requirement whose verification depends on hardware you do
not have, or on a third party's queue, becomes a VRM row that cannot close.

**Deadline check:** 2026-12-04 is **73 days** away. The study has not run. Making your grade depend
on Google's review queue adds a risk with no academic upside — the contribution is the interaction
effect, not the distribution channel.

## 3. Recommendation — amend PLAN properly, SRS lightly, VRM not at all

**Distribution is a delivery activity, not a system behaviour.** It belongs in the plan, not in the
requirements the system must satisfy. Concretely:

### 3.1 `docs/PLAN.md` — the real change

Phase 6 gains an explicit **Web Store submission** work item, stating:

- the artefacts required (icons, privacy policy at a public URL, per-permission justifications,
  screenshots, packaged ZIP);
- that **broad-host review runs to weeks**, so submission happens **early in Phase 6, not at the end**;
- that **submission**, not **approval**, is the milestone the schedule depends on, because approval is
  outside the project's control.

### 3.2 `docs/SRS.md` — two small edits

1. **§3.5 scoping sentence** — the extension is described as loaded unpacked and not distributed.
   That is no longer the intent. Reword to say it is both the demonstrator for FR-21…FR-23 **and** a
   publicly distributed build, with the note that the published build differs from the verified build
   in **metadata only** (icons, description, version).
2. **FR-21, FR-22, FR-23: `Could` → `Should`.** The project now depends on them, and they are already
   **passed**, so raising the priority costs nothing and closes nothing that was open. It makes the
   priority honest rather than aspirational.

**No new FR. No new NFR.** Nothing is added whose verification you cannot perform yourself.

### 3.3 `docs/VRM.md` — no new rows

**Stays at 34.** The three FR rows keep their existing *passed* status and their existing evidence;
only the priority changes, which the VRM does not record. **The count and the coverage check are
untouched**, which means no re-reconciliation and no new open row.

---

## 4. If you want the stronger version anyway

If your instructor expects the release itself to be a graded deliverable, then add **one**
requirement — and word it so that **you** can close it:

> **FR-25 (Should).** The extension shall be **packaged and submitted** to the Chrome Web Store with a
> complete submission: icons at 16/32/48/128 px, a privacy policy at a public URL, per-permission
> justifications, listing copy and screenshots.
> **Acceptance:** a submitted item exists in the developer dashboard with every required field
> populated and the package uploaded.

**Note what that says and does not say: "submitted", not "approved".** You can evidence submission on
the day you do it. Approval you cannot.

This variant costs: VRM grows **34 → 35 rows**, the coverage check must be re-reconciled, and a new
row opens that stays *not met* until you actually submit.

---

## 5. What I need from you

Pick one:

- **(a) The recommendation in §3** — PLAN amended properly, SRS lightly, VRM untouched at 34 rows.
- **(b) §3 plus FR-25 from §4** — as above, but with a submission requirement and a 35th VRM row.
- **(c) Something else** — tell me what your instructor actually expects and I will redraft.

**On approval I will dispatch builders to apply it**, and record the whole amendment in
`DECISIONS.md` as the project's convention requires. This would be the **tenth** student-approved
amendment to the baselined documents.

**Nothing here blocks the Web Store work itself.** Icons, description, privacy policy and listing copy
are being produced now and do not depend on this decision.
