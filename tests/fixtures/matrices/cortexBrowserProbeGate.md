# Cortex Browser Probe Gate

How does `CortexBrowser` decide whether to run, skip, or refuse an `inspect` or `prove` call across `enabled`, `navigator.deviceMemory`, `residency.measure().within`, and `control.stage`?

## Reading

Every row matches a browser-probe gate subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`action`, `origin`), and overlapping active rows must agree on every outcome key.

## Axes

| column            | part      | from                                                                  |
| ----------------- | --------- | --------------------------------------------------------------------- |
| enabled           | condition | Whether browser probe is enabled (`yes`, `no`)                        |
| deviceMemoryState | condition | Reading of `navigator.deviceMemory` (`above`, `atOrBelow`, `unknown`) |
| residencyWithin   | condition | Result of `residency.measure().within` (`yes`, `no`)                  |
| controlStage      | condition | Stage requested on `claim.control.stage` (`type`, `other`)            |
| action            | outcome   | Gate action (`run`, `skip`, `refuse`)                                 |
| origin            | outcome   | Issue origin or outcome tag (`claimant`, `instrument`, `argument`)    |

## Rules

| id                       | enabled | deviceMemoryState | residencyWithin | controlStage | action | origin     | why                                                                          | state | today |
| ------------------------ | ------- | ----------------- | --------------- | ------------ | ------ | ---------- | ---------------------------------------------------------------------------- | ----- | ----- |
| cortexBrowserProbeGate-1 | no      |                   |                 |              | skip   | instrument | Disabled probe skips without spawning a worker                               | holds |       |
| cortexBrowserProbeGate-2 | yes     | atOrBelow         |                 |              | skip   | instrument | deviceMemoryState atOrBelow floor skips with instrument origin               | holds |       |
| cortexBrowserProbeGate-3 | yes     | unknown           | no              |              | skip   | instrument | Unknown deviceMemoryState skips when residencyWithin is no                   | holds |       |
| cortexBrowserProbeGate-4 | yes     | above             |                 | type         | run    | claimant   | Enabled probe above floor runs type checks and proofs                        | holds |       |
| cortexBrowserProbeGate-5 | yes     | unknown           | yes             | type         | run    | claimant   | Unknown deviceMemoryState runs when residencyWithin is yes                   | holds |       |
| cortexBrowserProbeGate-6 | yes     | above             |                 | other        | refuse | argument   | A controlStage other than type is refused with ARGUMENT                      | holds |       |
| cortexBrowserProbeGate-7 | yes     | unknown           | yes             | other        | refuse | argument   | A controlStage other than type is refused with ARGUMENT under unknown memory | holds |       |
