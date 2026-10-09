# Browser Compatibility Acceptance

Date: October 9, 2026. The user explicitly accepted the measured Chromium historical-reference variation after reviewing its meaning and importance: "this is fine to accept". This closes Story 4's project acceptance gate for the documented difference. It does not relabel the raw historical PNG comparisons as passing.

## Accepted Scope

The accepted result is the four Chromium original/public → historical comparisons recorded in [Story 4 verification](CANVAS_STORY_4_VERIFICATION.md), observed at both device densities with full Chromium 151.0.7922.34. Source parity is exact, WebKit 26.5 reproduces the historical PNGs exactly, and the Chromium means and alpha values remain within the existing limits.

| Historical pair | Observed maximum RGB | Observed mean RGB |
|---|---|---|
| Strikeforce signal RGB | 5 | 0.084052 |
| Strikeforce 900x598 | 5 | 0.087984 |
| Deus Ex Machina Intro signal RGB | 5 | 0.437984 |
| Deus Ex Machina Intro 900x598 | 5 | 0.424252 |

The maximum limit is still 4, so each listed raw comparison remains out of tolerance by one level. Mean RGB remains below 0.600; alpha difference remains 0. Chroma Stress is within the historical limits. The unchanged original renderer produces the same Chromium difference as the port; acceptance is of that documented engine compatibility limitation, not a waiver of source fidelity.

## Regression And Tooling Boundaries

- Keep historical PNG bytes and numerical thresholds unchanged.
- Keep strict historical checker results visible, including their nonzero exit for this known condition; distinguish that raw result from accepted project status.
- Exact original → port parity remains required within each tested engine/mode. New source mismatches are regressions, not covered by this acceptance.
- This acceptance does not automatically cover additional failing fixtures, larger differences, failures of the existing mean/alpha limits, or different rendering settings. Investigate and record new observations independently.
- Manual demo/native interaction acceptance and original-source publication terms remain separate. The user's statement accepts only the selected Chromium variation.

All Canvas implementation stories are in place. Story 4 is accepted with this compatibility limitation; Story 5's user-owned visual/export checks remain pending until confirmed. No renderer, fixture, threshold, test result, publication setting, or runtime behavior changes as part of recording this decision.
