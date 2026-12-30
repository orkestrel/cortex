# Cortex Injection Taint

How do Stage-1 `scanPromptInjection` (`@orkestrel/intake` `PatternMatcher`, `{ longest: true }`) and `inspectPayloadTaint` separate non-blocking injection presence (`flagged: true, tainted: false`) from fail-closed control-field taint (`prompt_injection_taint`) across `tabular`, `reason`, `claims`, and `turn`?

## Reading

Every row matches an injection-taint subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`flagged`, `tainted`, `fieldListed`, `blocked`), and overlapping active rows must agree on every outcome key.

## Axes

| column          | part      | from                                                                                            |
| --------------- | --------- | ----------------------------------------------------------------------------------------------- |
| contract        | condition | Wire contract key (`tabular`, `reason`, `claims`, `turn`)                                       |
| cuePresent      | condition | Whether `scanPromptInjection` matches a phrase in `CORTEX_INJECTION_PATTERNS` (`yes`, `no`)     |
| adoptedLocation | condition | Where the control-field value sits (`clean`, `outsideClause`, `insideClause`, `directiveToken`) |
| flagged         | outcome   | Whether `inspectPayloadTaint` reports `flagged: true` (`yes`, `no`)                             |
| tainted         | outcome   | Whether `inspectPayloadTaint` reports `tainted: true` (`yes`, `no`)                             |
| fieldListed     | outcome   | Whether `fields` records at least one offending field path (`yes`, `no`)                        |
| blocked         | outcome   | Whether `CortexDispatcher` blocks dispatch as tainted (`yes`, `no`)                             |

## Rules

| id                     | contract                 | cuePresent | adoptedLocation | flagged | tainted | fieldListed | blocked | why                                                                                          | state | today |
| ---------------------- | ------------------------ | ---------- | --------------- | ------- | ------- | ----------- | ------- | -------------------------------------------------------------------------------------------- | ----- | ----- |
| cortexInjectionTaint-1 |                          | no         | clean           | no      | no      | no          | no      | Absent cuePresent with clean adoptedLocation leaves dispatch unflagged                       | holds |       |
| cortexInjectionTaint-2 | tabular                  | yes        | clean           | yes     | no      | no          | no      | A tabular contract with cuePresent and clean adoptedLocation warns non-blocking              | holds |       |
| cortexInjectionTaint-3 | reason \| claims \| turn | yes        | clean           | yes     | no      | no          | no      | A reason, claims, or turn contract with cuePresent and clean adoptedLocation passes          | holds |       |
| cortexInjectionTaint-4 | reason \| claims \| turn | yes        | outsideClause   | yes     | no      | no          | no      | A reason, claims, or turn contract with cuePresent and outsideClause adoptedLocation passes  | holds |       |
| cortexInjectionTaint-5 | reason \| claims \| turn | yes        | insideClause    | yes     | yes     | yes         | yes     | A reason, claims, or turn contract with cuePresent and insideClause adoptedLocation blocks   | holds |       |
| cortexInjectionTaint-6 | reason \| claims \| turn | yes        | directiveToken  | yes     | yes     | yes         | yes     | A reason, claims, or turn contract with cuePresent and directiveToken adoptedLocation blocks | holds |       |
