# Cortex Tabular Abstain

How does tabular verification reconcile `@orkestrel/reason` total-check rounding statuses across additive and derived measures and trigger a single retry when a clean grid matches prompt labels yet returns `missing_cell`?

## Reading

Every row matches a tabular-abstain subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`admitted`, `retry`), and overlapping active rows must agree on every outcome key.

## Axes

| column                 | part      | from                                                                              |
| ---------------------- | --------- | --------------------------------------------------------------------------------- |
| payloadStatus          | condition | Admitted tabular payload status (`answer`, `abstain`)                             |
| totalStatus            | condition | Total check status from `@orkestrel/reason` (`exact`, `rounded`, `mismatch`)      |
| measure                | condition | Requested measure kind (`additive`, `derived`)                                    |
| cleanGridMatchesPrompt | condition | Whether a clean grid holds every row and header named by the prompt (`yes`, `no`) |
| admitted               | outcome   | Whether the candidate tabular outcome is accepted (`yes`, `no`)                   |
| retry                  | outcome   | Whether one targeted retry is triggered (`yes`, `no`)                             |

## Rules

| id                     | payloadStatus | totalStatus | measure  | cleanGridMatchesPrompt | admitted | retry | why                                                                                      | state | today |
| ---------------------- | ------------- | ----------- | -------- | ---------------------- | -------- | ----- | ---------------------------------------------------------------------------------------- | ----- | ----- |
| cortexTabularAbstain-1 | answer        | exact       |          |                        | yes      | no    | An answer payloadStatus with exact totalStatus admits without retry                      | holds |       |
| cortexTabularAbstain-2 | answer        | rounded     | additive |                        | no       | no    | An answer payloadStatus with rounded totalStatus refuses an additive measure             | holds |       |
| cortexTabularAbstain-3 | answer        | rounded     | derived  |                        | yes      | no    | An answer payloadStatus with rounded totalStatus admits a derived measure                | holds |       |
| cortexTabularAbstain-4 | answer        | mismatch    |          |                        | no       | no    | An answer payloadStatus with mismatch totalStatus refuses without retry                  | holds |       |
| cortexTabularAbstain-5 | abstain       |             |          | yes                    | no       | yes   | An abstain payloadStatus with cleanGridMatchesPrompt triggers one retry                  | holds |       |
| cortexTabularAbstain-6 | abstain       |             |          | no                     | yes      | no    | An abstain payloadStatus without cleanGridMatchesPrompt accepts abstention without retry | holds |       |
