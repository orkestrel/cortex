# Cortex Tabular Abstain

How does `CortexDispatcher.#executeTabular` reconcile prompt-injection taint, model-proposed abstentions, `inspectTabularFault` checks, and table presence across `answer` and `abstain` payloads?

## Reading

Every row matches a tabular-abstain subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`status`, `reason`, `flaggedFalseAbstain`), and overlapping active rows must agree on every outcome key.

## Axes

| column              | part      | from                                                                                                   |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------------ |
| payloadStatus       | condition | Admitted tabular payload status (`answer`, `abstain`)                                                  |
| tainted             | condition | Whether `inspectPayloadTaint` reports `tainted: true` (`yes`, `no`)                                    |
| grid                | condition | Parsed grid state from `extractStructuredTable` and `inspectTabularFault` (`clean`, `fault`, `absent`) |
| status              | outcome   | Returned tabular result status (`answer`, `abstain`)                                                   |
| reason              | outcome   | Returned abstention category (`absent`, `taint`, `fault`, `program`, `model`)                          |
| flaggedFalseAbstain | outcome   | Whether errors flag a clean structured table abstention (`yes`, `no`)                                  |

## Rules

| id                     | payloadStatus | tainted | grid   | status  | reason  | flaggedFalseAbstain | why                                                                                            | state | today |
| ---------------------- | ------------- | ------- | ------ | ------- | ------- | ------------------- | ---------------------------------------------------------------------------------------------- | ----- | ----- |
| cortexTabularAbstain-1 |               | yes     |        | abstain | taint   | no                  | A tainted tabular dispatch abstains immediately with reason taint before checking table status | holds |       |
| cortexTabularAbstain-2 | abstain       | no      | clean  | abstain | model   | yes                 | An untainted abstain payloadStatus on a clean grid flags a false abstention with reason model  | holds |       |
| cortexTabularAbstain-3 | abstain       | no      | fault  | abstain | model   | no                  | An untainted abstain payloadStatus on a fault grid keeps reason model without false abstain    | holds |       |
| cortexTabularAbstain-4 | abstain       | no      | absent | abstain | model   | no                  | An untainted abstain payloadStatus with an absent grid keeps reason model without false flag   | holds |       |
| cortexTabularAbstain-5 | answer        | no      | fault  | abstain | fault   | no                  | An untainted answer payloadStatus on a fault grid abstains deterministically with reason fault | holds |       |
| cortexTabularAbstain-6 | answer        | no      | clean  | answer  | absent  | no                  | An untainted answer payloadStatus on a clean grid produces an answer with reason absent        | holds |       |
| cortexTabularAbstain-7 | answer        | no      | absent | abstain | program | no                  | An untainted answer payloadStatus with an absent grid abstains with reason program             | holds |       |
