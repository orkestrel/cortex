# Cortex Claim Revision

How does `orkestrel.claim-set/v1` settle grounding verdicts and memory revision outcomes across task kinds, verbatim quotes, belief operations, incumbent claims, candidate unit matching, limit unit matching, and memory context availability?

## Reading

Every row matches a claim-revision subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`verdict`, `revisionStatus`, `committed`), and overlapping active rows must agree on every outcome key.

## Axes

| column           | part      | from                                                                                         |
| ---------------- | --------- | -------------------------------------------------------------------------------------------- |
| task             | condition | Claim task (`ground`, `limit`, `revise`, `extract`)                                          |
| quoteGrounded    | condition | Whether every quote appears verbatim in sources (`yes`, `no`)                                |
| valueInQuote     | condition | Whether every claim value matches a normalized token inside its quote (`yes`, `no`)          |
| op               | condition | Belief op for `revise` (`absent`, `add`, `supersede`, `retract`)                             |
| hasIncumbent     | condition | Whether an active claim exists on subject and field (`yes`, `no`)                            |
| candidateUnit    | condition | Whether candidate or reading unit matches the claim or limit unit (`yes`, `no`)              |
| limitUnit        | condition | Whether batch limit unit matches surviving numeric claims (`yes`, `no`)                      |
| hasMemoryContext | condition | Whether both `memory` and `context.episode` are supplied (`yes`, `no`)                       |
| verdict          | outcome   | Grounding decision (`accept`, `defer`, `reject`)                                             |
| revisionStatus   | outcome   | Settled revision state (`absent`, `held`, `contested`, `retracted`, `ambiguous`, `mismatch`) |
| committed        | outcome   | Whether `#executeClaims` commits to `@orkestrel/memory` (`yes`, `no`)                        |

## Rules

| id                     | task                       | quoteGrounded | valueInQuote | op        | hasIncumbent | candidateUnit | limitUnit | hasMemoryContext | verdict | revisionStatus | committed | why                                                                                                        | state | today |
| ---------------------- | -------------------------- | ------------- | ------------ | --------- | ------------ | ------------- | --------- | ---------------- | ------- | -------------- | --------- | ---------------------------------------------------------------------------------------------------------- | ----- | ----- |
| cortexClaimRevision-1  | ground \| limit            | no            |              |           |              |               |           |                  | defer   | absent         | no        | Ungrounded quoteGrounded defers ground and limit tasks without committed memory                            | holds |       |
| cortexClaimRevision-2  | extract                    | no            |              |           |              |               |           |                  | defer   | absent         | no        | Ungrounded quoteGrounded defers extract task without committed memory                                      | holds |       |
| cortexClaimRevision-3  | revise                     | no            |              |           |              |               |           |                  | defer   | ambiguous      | no        | Ungrounded quoteGrounded defers revise and marks ambiguous without committed memory                        | holds |       |
| cortexClaimRevision-4  | ground \| limit            | yes           | yes          |           |              | yes           |           |                  | accept  | absent         | no        | Grounded quoteGrounded with valueInQuote and candidateUnit accepts without committed memory                | holds |       |
| cortexClaimRevision-5  | ground                     | yes           | yes          |           |              | no            |           |                  | defer   | absent         | no        | Grounded quoteGrounded with valueInQuote but without candidateUnit defers                                  | holds |       |
| cortexClaimRevision-6  | extract                    | yes           | yes          |           |              |               |           |                  | accept  | absent         | no        | Grounded quoteGrounded with valueInQuote accepts extract without mutating memory                           | holds |       |
| cortexClaimRevision-7  | revise                     | yes           | yes          | add       | no           |               | yes       | yes              | accept  | held           | yes       | Adding a grounded claim with valueInQuote, limitUnit, hasMemoryContext, and no incumbent commits held      | holds |       |
| cortexClaimRevision-8  | revise                     | yes           | yes          | add       | yes          |               | yes       | yes              | accept  | contested      | yes       | Adding a conflicting claim with valueInQuote, limitUnit, hasMemoryContext, and hasIncumbent contests       | holds |       |
| cortexClaimRevision-9  | revise                     | yes           | yes          | supersede | yes          |               | yes       | yes              | accept  | held           | yes       | Superseding hasIncumbent with valueInQuote, limitUnit, and hasMemoryContext commits a held revision        | holds |       |
| cortexClaimRevision-10 | revise                     | yes           | yes          | supersede | yes          |               | no        | yes              | accept  | mismatch       | no        | Superseding hasIncumbent with valueInQuote, hasMemoryContext, and limitUnit mismatch refuses before write  | holds |       |
| cortexClaimRevision-11 | revise                     | yes           | yes          | retract   | yes          |               |           | yes              | accept  | retracted      | yes       | Retracting hasIncumbent with valueInQuote and hasMemoryContext marks the claim retracted                   | holds |       |
| cortexClaimRevision-12 | revise                     | yes           | yes          | retract   | no           |               |           | yes              | accept  | ambiguous      | no        | Retracting with valueInQuote and hasMemoryContext without hasIncumbent yields ambiguous                    | holds |       |
| cortexClaimRevision-13 | revise                     | yes           | yes          | absent    |              |               | yes       | yes              | accept  | held           | yes       | A revise entry with valueInQuote, limitUnit, hasMemoryContext, and op absent commits a held claim          | holds |       |
| cortexClaimRevision-14 | revise                     | yes           | yes          | supersede | no           |               | yes       | yes              | accept  | held           | yes       | Superseding with valueInQuote, limitUnit, and hasMemoryContext without hasIncumbent adds a held claim      | holds |       |
| cortexClaimRevision-15 | revise                     | yes           | yes          | supersede | no           |               | no        | yes              | accept  | mismatch       | no        | Superseding without hasIncumbent when valueInQuote, hasMemoryContext, and limitUnit mismatch refuses write | holds |       |
| cortexClaimRevision-16 | limit                      | yes           | yes          |           |              | no            |           |                  | reject  | absent         | no        | Grounded limit task with valueInQuote and no candidateUnit converts and rejects over limit                 | holds |       |
| cortexClaimRevision-17 | ground \| limit \| extract | yes           | no           |           |              |               |           |                  | defer   | absent         | no        | Grounded quoteGrounded failing valueInQuote defers ground, limit, and extract tasks                        | holds |       |
| cortexClaimRevision-18 | revise                     | yes           | no           |           |              |               |           |                  | defer   | ambiguous      | no        | Grounded quoteGrounded failing valueInQuote defers revise without committing memory                        | holds |       |
| cortexClaimRevision-19 | revise                     | yes           | yes          |           |              |               |           | no               | accept  | absent         | no        | Grounded revise with valueInQuote but without hasMemoryContext skips committed memory write                | holds |       |
