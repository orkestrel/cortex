# Cortex Reason Retry

How does Stage 4/5 reason dispatch accept a plan or execute its `1`-retry `#retryReasonDispatch` with branch-schema narrowing across `deductive` numeric policy cues, `math` base cues, bijective `scanOperandCensus`, and `terms.maxItems: 4`?

## Reading

Every row matches a reason-retry subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`action`, `retrySchema`), and overlapping active rows must agree on every outcome key.

## Axes

| column           | part      | from                                                                                             |
| ---------------- | --------- | ------------------------------------------------------------------------------------------------ |
| category         | condition | Dispatched reason branch (`deductive`, `math`, `logical`, `quantitative`, `symbolic`, `clarify`) |
| numericPolicyCue | condition | Whether `CORTEX_NUMERIC_POLICY_PATTERN` matches the request content (`yes`, `no`)                |
| baseCue          | condition | Whether `CORTEX_BASE_CUE_PATTERN` matches the request content (`yes`, `no`)                      |
| censusValid      | condition | Whether bijective `scanOperandCensus` passes (`yes`, `no`)                                       |
| termsWithinCap   | condition | Whether deductive fact `terms.length <= 4` (`maxItems: 4`) (`yes`, `no`)                         |
| action           | outcome   | Dispatch outcome (`accept`, `retry`)                                                             |
| retrySchema      | outcome   | Schema chosen for the `1`-retry call (`absent`, `logical`, `quantitative`, `full`)               |

## Rules

| id                  | category                                       | numericPolicyCue | baseCue | censusValid | termsWithinCap | action | retrySchema  | why                                                                          | state | today |
| ------------------- | ---------------------------------------------- | ---------------- | ------- | ----------- | -------------- | ------ | ------------ | ---------------------------------------------------------------------------- | ----- | ----- |
| cortexReasonRetry-1 | not deductive                                  |                  |         | yes         |                | accept | absent       | Non-deductive category with passing censusValid accepts without retry        | holds |       |
| cortexReasonRetry-2 | deductive                                      |                  |         | yes         | yes            | accept | absent       | Deductive category with passing censusValid and termsWithinCap accepts       | holds |       |
| cortexReasonRetry-3 | deductive                                      | yes              |         | no          |                | retry  | logical      | Deductive category failing censusValid with numericPolicyCue retries logical | holds |       |
| cortexReasonRetry-4 | deductive                                      | yes              |         | yes         | no             | retry  | logical      | Deductive category exceeding termsWithinCap with numericPolicyCue retries    | holds |       |
| cortexReasonRetry-5 | deductive                                      | no               |         | no          |                | retry  | full         | Deductive category failing censusValid without numericPolicyCue retries full | holds |       |
| cortexReasonRetry-6 | deductive                                      | no               |         | yes         | no             | retry  | full         | Deductive category exceeding termsWithinCap without numericPolicyCue retries | holds |       |
| cortexReasonRetry-7 | math                                           |                  | yes     | no          |                | retry  | quantitative | Math category failing censusValid with baseCue retries quantitative schema   | holds |       |
| cortexReasonRetry-8 | math                                           |                  | no      | no          |                | retry  | full         | Math category failing censusValid without baseCue retries full schema        | holds |       |
| cortexReasonRetry-9 | logical \| quantitative \| symbolic \| clarify |                  |         | no          |                | retry  | full         | Other category failing censusValid retries full reason schema                | holds |       |
