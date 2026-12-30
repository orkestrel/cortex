# Cortex Tabular Offload

How does Step 3 deterministic tabular offload parse structured grids (`extractStructuredTable`), classify scoped dual-fault precedence (`inspectTabularFault`), and settle `CortexDispatcher.#executeTabular` outcomes across table formats, fault classes, operation types, and payload statuses?

## Reading

Every row matches a tabular-offload subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`parsed`, `faultResult`, `dispatchStatus`, `hasError`), and overlapping active rows must agree on every outcome key.

## Axes

| column         | part      | from                                                                                                                                                        |
| -------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tableFormat    | condition | Source table format (`md`, `mdLead`, `tsv`, `csv`, `prose`)                                                                                                 |
| faultKind      | condition | Injected table condition (`clean`, `dupHeader`, `conflict`, `unitMismatch`, `zeroBase`, `missingCell`, `unspecifiedPeriod`)                                 |
| opClass        | condition | Requested operation class (`arithmetic`, `ratio`, `divide`, `multiply`, `temporal`)                                                                         |
| payloadStatus  | condition | Admitted tabular payload status (`answer`, `abstain`)                                                                                                       |
| parsed         | outcome   | Whether `extractStructuredTable` yields a grid (`yes`, `no`)                                                                                                |
| faultResult    | outcome   | Deterministic fault returned by `inspectTabularFault` (`absent`, `ambiguous_period`, `conflicting_rows`, `unit_mismatch`, `undefined_base`, `missing_cell`) |
| dispatchStatus | outcome   | Settled tabular dispatch status (`answer`, `abstain`)                                                                                                       |
| hasError       | outcome   | Whether `CortexDispatcher.#executeTabular` emits an error (`yes`, `no`)                                                                                     |

## Rules

| id                      | tableFormat                | faultKind         | opClass                                     | payloadStatus | parsed | faultResult      | dispatchStatus | hasError | why                                                                                    | state | today |
| ----------------------- | -------------------------- | ----------------- | ------------------------------------------- | ------------- | ------ | ---------------- | -------------- | -------- | -------------------------------------------------------------------------------------- | ----- | ----- |
| cortexTabularOffload-1  | prose                      |                   |                                             | answer        | no     | absent           | answer         | no       | A prose tableFormat leaves payloadStatus answer unblocked without parsing              | holds |       |
| cortexTabularOffload-2  | prose                      |                   |                                             | abstain       | no     | absent           | abstain        | no       | A prose tableFormat leaves payloadStatus abstain accepted without errors               | holds |       |
| cortexTabularOffload-3  | md \| mdLead \| tsv \| csv | clean             |                                             | answer        | yes    | absent           | answer         | no       | A structured tableFormat with faultKind clean permits payloadStatus answer             | holds |       |
| cortexTabularOffload-4  | md \| mdLead \| tsv \| csv | clean             |                                             | abstain       | yes    | absent           | abstain        | yes      | A structured tableFormat with faultKind clean flags payloadStatus abstain as error     | holds |       |
| cortexTabularOffload-5  | md \| mdLead \| tsv \| csv | dupHeader         |                                             | answer        | yes    | ambiguous_period | abstain        | yes      | A structured tableFormat with faultKind dupHeader overrides payloadStatus answer       | holds |       |
| cortexTabularOffload-6  | md \| mdLead \| tsv \| csv | conflict          |                                             | answer        | yes    | conflicting_rows | abstain        | yes      | A structured tableFormat with faultKind conflict wins dual-fault precedence            | holds |       |
| cortexTabularOffload-7  | md \| mdLead \| tsv \| csv | unitMismatch      | arithmetic \| ratio \| multiply \| temporal | answer        | yes    | unit_mismatch    | abstain        | yes      | A structured tableFormat with faultKind unitMismatch outside divide opClass abstains   | holds |       |
| cortexTabularOffload-8  | md \| mdLead \| tsv \| csv | unitMismatch      | divide                                      | answer        | yes    | absent           | answer         | no       | A structured tableFormat with faultKind unitMismatch and divide opClass passes         | holds |       |
| cortexTabularOffload-9  | md \| mdLead \| tsv \| csv | zeroBase          | ratio \| divide                             | answer        | yes    | undefined_base   | abstain        | yes      | A structured tableFormat with faultKind zeroBase and ratio or divide opClass abstains  | holds |       |
| cortexTabularOffload-10 | md \| mdLead \| tsv \| csv | zeroBase          | multiply                                    | answer        | yes    | absent           | answer         | no       | A structured tableFormat with faultKind zeroBase and multiply opClass passes           | holds |       |
| cortexTabularOffload-11 | md \| mdLead \| tsv \| csv | missingCell       |                                             | answer        | yes    | missing_cell     | abstain        | yes      | A structured tableFormat with faultKind missingCell overrides payloadStatus answer     | holds |       |
| cortexTabularOffload-12 | md \| mdLead \| tsv \| csv | unspecifiedPeriod | arithmetic                                  | answer        | yes    | ambiguous_period | abstain        | yes      | A structured tableFormat with faultKind unspecifiedPeriod and arithmetic opClass fails | holds |       |
| cortexTabularOffload-13 | md \| mdLead \| tsv \| csv | unspecifiedPeriod | temporal                                    | answer        | yes    | absent           | answer         | no       | A structured tableFormat with faultKind unspecifiedPeriod and temporal opClass passes  | holds |       |
