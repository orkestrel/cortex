# Cortex Claim Revision

How does `orkestrel.claim-set/v1` settle grounding verdicts and memory revision outcomes across task kinds, verbatim quotes, belief operations, incumbent claims, and unit matching?

## Reading

Every row matches a claim-revision subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`verdict`, `revisionStatus`), and overlapping active rows must agree on every outcome key.

## Axes

| column         | part      | from                                                                                         |
| -------------- | --------- | -------------------------------------------------------------------------------------------- |
| task           | condition | Claim task (`ground`, `limit`, `revise`, `extract`)                                          |
| quoteGrounded  | condition | Whether every quote appears verbatim in sources (`yes`, `no`)                                |
| valueInQuote   | condition | Whether every claim value matches a normalized token inside its quote (`yes`, `no`)          |
| op             | condition | Belief op for `revise` (`absent`, `add`, `supersede`, `retract`)                             |
| hasIncumbent   | condition | Whether an active claim exists on subject and field (`yes`, `no`)                            |
| unitMatch      | condition | Whether candidate or limit unit matches claim unit (`yes`, `no`)                             |
| verdict        | outcome   | Grounding decision (`accept`, `defer`, `reject`)                                             |
| revisionStatus | outcome   | Settled revision state (`absent`, `held`, `contested`, `retracted`, `ambiguous`, `mismatch`) |

## Rules

| id                     | task                       | quoteGrounded | valueInQuote | op        | hasIncumbent | unitMatch | verdict | revisionStatus | why                                                                                    | state | today |
| ---------------------- | -------------------------- | ------------- | ------------ | --------- | ------------ | --------- | ------- | -------------- | -------------------------------------------------------------------------------------- | ----- | ----- |
| cortexClaimRevision-1  | ground \| limit            | no            |              |           |              |           | defer   | absent         | Ungrounded quoteGrounded defers ground and limit tasks                                 | holds |       |
| cortexClaimRevision-2  | extract                    | no            |              |           |              |           | defer   | absent         | Ungrounded quoteGrounded defers extract task                                           | holds |       |
| cortexClaimRevision-3  | revise                     | no            |              |           |              |           | defer   | ambiguous      | Ungrounded quoteGrounded defers revise and marks ambiguous                             | holds |       |
| cortexClaimRevision-4  | ground \| limit            | yes           | yes          |           |              | yes       | accept  | absent         | Grounded quoteGrounded with valueInQuote and unitMatch accepts                         | holds |       |
| cortexClaimRevision-5  | ground                     | yes           | yes          |           |              | no        | defer   | absent         | Grounded quoteGrounded with valueInQuote but without unitMatch defers                  | holds |       |
| cortexClaimRevision-6  | extract                    | yes           | yes          |           |              |           | accept  | absent         | Grounded quoteGrounded with valueInQuote accepts extract without mutating memory       | holds |       |
| cortexClaimRevision-7  | revise                     | yes           | yes          | add       | no           | yes       | accept  | held           | Adding a grounded claim with valueInQuote and no incumbent commits held                | holds |       |
| cortexClaimRevision-8  | revise                     | yes           | yes          | add       | yes          | yes       | accept  | contested      | Adding a conflicting claim with valueInQuote beside hasIncumbent commits contested     | holds |       |
| cortexClaimRevision-9  | revise                     | yes           | yes          | supersede | yes          | yes       | accept  | held           | Superseding hasIncumbent with valueInQuote commits a new held revision                 | holds |       |
| cortexClaimRevision-10 | revise                     | yes           | yes          | supersede | yes          | no        | accept  | mismatch       | Superseding with valueInQuote and unitMatch mismatch refuses limit check               | holds |       |
| cortexClaimRevision-11 | revise                     | yes           | yes          | retract   | yes          |           | accept  | retracted      | Retracting hasIncumbent with valueInQuote marks the active claim retracted             | holds |       |
| cortexClaimRevision-12 | revise                     | yes           | yes          | retract   | no           |           | accept  | ambiguous      | Retracting with valueInQuote and without hasIncumbent yields ambiguous                 | holds |       |
| cortexClaimRevision-13 | revise                     | yes           | yes          | absent    |              |           | accept  | held           | A revise entry with valueInQuote and op absent commits a new held claim                | holds |       |
| cortexClaimRevision-14 | revise                     | yes           | yes          | supersede | no           | yes       | accept  | held           | Superseding with valueInQuote and without hasIncumbent adds a fresh held claim         | holds |       |
| cortexClaimRevision-15 | revise                     | yes           | yes          | supersede | no           | no        | accept  | held           | Superseding with valueInQuote without hasIncumbent or unitMatch adds a fresh claim     | holds |       |
| cortexClaimRevision-16 | limit                      | yes           | yes          |           |              | no        | reject  | absent         | Grounded limit task with valueInQuote and no unitMatch converts and rejects over limit | holds |       |
| cortexClaimRevision-17 | ground \| limit \| extract | yes           | no           |           |              |           | defer   | absent         | Grounded quoteGrounded failing valueInQuote defers ground, limit, and extract tasks    | holds |       |
| cortexClaimRevision-18 | revise                     | yes           | no           |           |              |           | defer   | ambiguous      | Grounded quoteGrounded failing valueInQuote defers revise without committing memory    | holds |       |
