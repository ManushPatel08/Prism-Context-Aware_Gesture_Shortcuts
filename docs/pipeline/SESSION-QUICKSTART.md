# PRISM: running a session (one page)

Exports save themselves into the project's `data\` folder. You never pick a folder and never rename a file.
`data\` is git-ignored and stays on this laptop.

| Session | Command (PowerShell, in the project folder) | Files land in |
|---|---|---|
| Morning check | `npm run session:smoke` | `data\smoke\` (delete afterwards) |
| Pilot | `npm run session:pilot` | `data\pilot\` |
| Study | `npm run session:study` | `data\study\` |

## Every session

1. Run the command. Chrome opens **maximised**, with no extensions, on the testbed. The server starts by itself
   if it isn't running.
2. The participant reads the consent and ticks the box. **You** type the next unused **participant index**
   (1–16). No names, anywhere.
3. Run the blocks. **Press "Export session JSON" after every block**, and once more at the very end.
4. **Close that Chrome window.** The terminal then:
   - renames the files to `P-nn_after-block-1.json` … `P-nn_final.json`;
   - checks the final file (≥ 96 trials, 4 workload ratings, 1 SUS);
   - adds an anonymous line to `data\session-log.csv`;
   - deletes the temporary Chrome profile.
5. Read the summary in the terminal. **If it says anything failed, stop and tell the lead before the next
   person.**
6. Copy `data\` to a USB stick as a backup.

## Rules

- **Pilot people never take part in the study.** Keep pilot and study folders separate (the commands do this).
- **Names and contacts stay only in your scheduling messages.** Never write a P-number next to a name.
- **Withdrawal:** if someone asks, delete their `P-nn_*.json` files while they watch.
- **Morning check:** the testbed accepts only indexes 1–16, so the smoke test uses **16**, as PILOT-GUIDE
  does. It saves to `data\smoke\`, so it can't mix with real data. Delete those files afterwards; the terminal
  lists them.
- **If the terminal ever reports a file it moved from Downloads,** Chrome ignored the folder setting. The data
  is safe, but tell the lead.
