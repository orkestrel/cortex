# Cortex Turn Target

How does `CortexDispatcher.#executeTurn` admit or defer `orkestrel.turn-step/v1` payloads across `budget: null` closed target registries (`targets[payload.route]`) and verbatim numeric budget spans?

## Reading

Every row matches a turn-target dispatch subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`admitted`, `decision`), and overlapping active rows must agree on every outcome key.

## Axes

| column      | part      | from                                                                               |
| ----------- | --------- | ---------------------------------------------------------------------------------- |
| hasBudget   | condition | Whether payload carries a numeric budget object instead of `null` (`yes`, `no`)    |
| targetSet   | condition | Whether payload carries a non-null `target` (`yes`, `no`)                          |
| registered  | condition | Whether `targets[payload.route]` admits `payload.target` (`yes`, `no`)             |
| budgetValid | condition | Whether budget spans appear verbatim and leave non-negative headroom (`yes`, `no`) |
| admitted    | outcome   | Whether `#executeTurn` admitted the turn step (`yes`, `no`)                        |
| decision    | outcome   | Settled turn decision (`route`, `admit`, `defer`)                                  |

## Rules

| id                 | hasBudget | targetSet | registered | budgetValid | admitted | decision | why                                                            | state | today |
| ------------------ | --------- | --------- | ---------- | ----------- | -------- | -------- | -------------------------------------------------------------- | ----- | ----- |
| cortexTurnTarget-1 | no        | no        |            |             | yes      | route    | Null budget without targetSet routes directly                  | holds |       |
| cortexTurnTarget-2 | no        | yes       | yes        |             | yes      | route    | Null budget with targetSet registered for route admits routing | holds |       |
| cortexTurnTarget-3 | no        | yes       | no         |             | no       | defer    | Null budget with unregistered targetSet defers fail-closed     | holds |       |
| cortexTurnTarget-4 | yes       |           |            | yes         | yes      | admit    | Present hasBudget with valid budgetValid admits turn step      | holds |       |
| cortexTurnTarget-5 | yes       |           |            | no          | no       | defer    | Present hasBudget with failed budgetValid defers turn step     | holds |       |
