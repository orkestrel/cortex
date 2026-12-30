# Cortex Routing

How does Stage 2 select the active route, contract key, and 2-tier escalation flag from a Stage 1 `turn` hint, an explicit `options.contract`, and a `judge` choice probability relative to `floor`, `CORTEX_ESCALATION_FLOOR` (`0.75`), and `CORTEX_HOLD_CUE_PATTERN`?

## Reading

Every row matches a routing subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`route`, `contract`, `escalated`), and overlapping active rows must agree on every outcome key.

## Axes

| column          | part      | from                                                                                                |
| --------------- | --------- | --------------------------------------------------------------------------------------------------- |
| turnHint        | condition | Whether Stage 1 admitted a `turn-step` hint (`yes`, `no`)                                           |
| override        | condition | Caller-supplied `options.contract` (`unset`, `tabular`, `reason`, `claims`, `module`)               |
| judgePick       | condition | Top `judge` choice label (`unset`, `turn`, `tool`, `delegate`, `hold`, `adapter`, `code`, `reason`) |
| aboveFloor      | condition | Whether the top `judge` probability meets `floor` (`yes`, `no`)                                     |
| aboveEscalation | condition | Whether the top `judge` probability meets `CORTEX_ESCALATION_FLOOR` `0.75` (`yes`, `no`)            |
| holdCue         | condition | Whether `CORTEX_HOLD_CUE_PATTERN` matches the request content (`yes`, `no`)                         |
| route           | outcome   | Settled route (`direct`, `adapter`, `tabular`, `reason`, `claims`, `delegate`, `tool`, `hold`)      |
| contract        | outcome   | Active schema contract (`plain`, `tabular`, `reason`, `claims`, `turn`, `module`)                   |
| escalated       | outcome   | Whether Stage 2 forced fail-closed `turn` escalation (`yes`, `no`)                                  |

## Rules

| id               | turnHint | override | judgePick       | aboveFloor | aboveEscalation | holdCue | route    | contract | escalated | why                                                                         | state | today |
| ---------------- | -------- | -------- | --------------- | ---------- | --------------- | ------- | -------- | -------- | --------- | --------------------------------------------------------------------------- | ----- | ----- |
| cortexRouting-1  | yes      |          |                 |            |                 |         | delegate | plain    | no        | A turnHint delegates directly when admitted turn step names delegate        | holds |       |
| cortexRouting-2  | no       | tabular  |                 |            |                 |         | tabular  | tabular  | no        | An explicit override selects tabular route and schema                       | holds |       |
| cortexRouting-3  | no       | reason   |                 |            |                 |         | reason   | reason   | no        | An explicit override selects reason route and schema                        | holds |       |
| cortexRouting-4  | no       | claims   |                 |            |                 |         | claims   | claims   | no        | An explicit override selects claims route and schema                        | holds |       |
| cortexRouting-5  | no       | unset    | unset           |            |                 |         | direct   | plain    | no        | With no turnHint, override, or judgePick, cortex stays direct               | holds |       |
| cortexRouting-6  | no       | unset    | not unset       | no         |                 |         | direct   | plain    | no        | A judgePick below floor falls back to direct without contract               | holds |       |
| cortexRouting-7  | no       | unset    | turn            | yes        |                 |         | direct   | turn     | yes       | A turn judgePick aboveFloor activates turn schema with escalation           | holds |       |
| cortexRouting-8  | no       | unset    | delegate        | yes        |                 |         | delegate | turn     | yes       | A delegate judgePick aboveFloor escalates to turn schema                    | holds |       |
| cortexRouting-9  | no       | unset    | adapter         | yes        | yes             | no      | adapter  | module   | no        | An adapter judgePick aboveFloor and aboveEscalation selects module contract | holds |       |
| cortexRouting-10 | no       | unset    | reason          | yes        | yes             | no      | reason   | reason   | no        | A reason judgePick aboveFloor and aboveEscalation selects reason schema     | holds |       |
| cortexRouting-11 | no       | module   |                 |            |                 |         | adapter  | module   | no        | An explicit module override selects adapter route and module contract       | holds |       |
| cortexRouting-12 | no       | unset    | tool            | yes        |                 |         | tool     | turn     | yes       | A tool judgePick aboveFloor escalates to turn schema                        | holds |       |
| cortexRouting-13 | no       | unset    | hold            | yes        |                 |         | hold     | turn     | yes       | A hold judgePick aboveFloor escalates to turn schema                        | holds |       |
| cortexRouting-14 | no       | unset    | code            | yes        | yes             | no      | adapter  | module   | no        | A code judgePick aboveFloor and aboveEscalation selects module contract     | holds |       |
| cortexRouting-15 | no       | unset    | adapter \| code | yes        | no              |         | direct   | turn     | yes       | An adapter or code judgePick below aboveEscalation escalates to turn schema | holds |       |
| cortexRouting-16 | no       | unset    | adapter \| code | yes        | yes             | yes     | direct   | turn     | yes       | An adapter or code judgePick with holdCue escalates to turn schema          | holds |       |
| cortexRouting-17 | no       | unset    | reason          | yes        | no              |         | reason   | turn     | yes       | A reason judgePick below aboveEscalation escalates to turn schema           | holds |       |
| cortexRouting-18 | no       | unset    | reason          | yes        | yes             | yes     | reason   | turn     | yes       | A reason judgePick with holdCue escalates to turn schema                    | holds |       |
