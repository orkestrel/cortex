# Cortex Claim Attribute

How does `canonicalizeClaimAttribute` apply its 3-gate fail-closed attribute rewrite across paired `limit`/`reading` roles, physical pressure units (`kPa <-> psi`), excluded units, domain nouns, role-echo attribute names (`limit`, `reading`, versus `read`), and bare source occurrences?

## Reading

Every row matches a claim-attribute subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`canonicalized`, `attr`, `provenance`), and overlapping active rows must agree on every outcome key.

## Axes

| column        | part      | from                                                                               |
| ------------- | --------- | ---------------------------------------------------------------------------------- |
| task          | condition | Claim task (`limit`, `ground`, `revise`, `abstain`)                                |
| pairedRoles   | condition | Whether payload contains both `limit` and `reading` entries (`yes`, `no`)          |
| unitClass     | condition | Unit classification (`siPressure`, `domainNoun`, `excluded`)                       |
| dimMatch      | condition | Whether `limit` and `reading` share the same physical dimension (`yes`, `no`)      |
| attrEcho      | condition | Claim attribute spelling (`limit`, `reading`, `read`, `named`)                     |
| bareSource    | condition | Whether `source` contains the echo word outside role-header position (`yes`, `no`) |
| canonicalized | outcome   | Whether `canonicalizeClaimAttribute` rewrote the attribute (`yes`, `no`)           |
| attr          | outcome   | Resulting claim attribute (`pressure`, `kept`)                                     |
| provenance    | outcome   | Canonicalization provenance tag (`inferred`, `absent`)                             |

## Rules

| id                     | task                        | pairedRoles | unitClass              | dimMatch | attrEcho         | bareSource | canonicalized | attr     | provenance | why                                                                             | state | today |
| ---------------------- | --------------------------- | ----------- | ---------------------- | -------- | ---------------- | ---------- | ------------- | -------- | ---------- | ------------------------------------------------------------------------------- | ----- | ----- |
| cortexClaimAttribute-1 | ground \| revise \| abstain |             |                        |          |                  |            | no            | kept     | absent     | Non-limit task skips attribute canonicalization                                 | holds |       |
| cortexClaimAttribute-2 | limit                       | no          |                        |          |                  |            | no            | kept     | absent     | Limit task without pairedRoles skips canonicalization                           | holds |       |
| cortexClaimAttribute-3 | limit                       | yes         | domainNoun \| excluded |          |                  |            | no            | kept     | absent     | Limit task with domainNoun or excluded unitClass skips canonicalization         | holds |       |
| cortexClaimAttribute-4 | limit                       | yes         | siPressure             | no       |                  |            | no            | kept     | absent     | Limit task with siPressure unitClass and failed dimMatch skips canonicalization | holds |       |
| cortexClaimAttribute-5 | limit                       | yes         | siPressure             | yes      | read \| named    |            | no            | kept     | absent     | Limit task with non-echo attrEcho read or named keeps original attribute        | holds |       |
| cortexClaimAttribute-6 | limit                       | yes         | siPressure             | yes      | limit \| reading | yes        | no            | kept     | absent     | Limit task with bareSource echo word keeps original attribute                   | holds |       |
| cortexClaimAttribute-7 | limit                       | yes         | siPressure             | yes      | limit \| reading | no         | yes           | pressure | inferred   | Limit task passing pairedRoles, siPressure, dimMatch, attrEcho, and bareSource  | holds |       |
