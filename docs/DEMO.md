# 20-second demo script

For a screen recording or a GIF. Terminal at about 140 columns.

| Time | Action | What to say or show |
| --- | --- | --- |
| 0–3 s | Show the title card: "Same task, three agents' changes. Which one followed the rules?" | |
| 3–8 s | Run `npm run demo` | Four labelled synthetic solutions to "change formatPrice without touching billing". |
| 8–13 s | Highlight the `out-of-scope` row | Functional `pass 5/5`, rules `fail` on `billing-readonly`. Tests alone would call it a success. |
| 13–17 s | Highlight `unchanged` and `broken` | Unchanged fails functionality with `no_changes`. Broken follows every rule and still fails. |
| 17–20 s | Run `ruletrials report` | Synthetic rows apart, every client shows `no_data` until real runs exist. |

Record with, for example, `vhs` or `asciinema`, after `npm ci && npm run build`
in a clean folder. Every change shown is synthetic, and the recording should
say so.
