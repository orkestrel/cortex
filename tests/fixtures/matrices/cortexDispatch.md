# Cortex Dispatch

How does `CortexDispatcher` enforce one unified fail-closed taint gate across `tabular`, `reason`, `claims`, `turn`, and `module` while grounding prompt-only tables through `source`?

## Reading

Every row matches a dispatch subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`evaluatorCalled`, `memoryMutated`, `blocked`), and overlapping active rows must agree on every outcome key.

## Axes

| column             | part      | from                                                                              |
| ------------------ | --------- | --------------------------------------------------------------------------------- |
| contract           | condition | Wire contract key (`tabular`, `reason`, `claims`, `turn`, `module`)               |
| tainted            | condition | Whether `inspectPayloadTaint` reports `tainted: true` (`yes`, `no`)               |
| sourceOnlyInPrompt | condition | Whether table text sits solely in `context.prompt` without `source` (`yes`, `no`) |
| evaluatorCalled    | outcome   | Whether the downstream evaluator or emitter runs (`yes`, `no`)                    |
| memoryMutated      | outcome   | Whether `CortexDispatcher` writes to `@orkestrel/memory` (`yes`, `no`)            |
| blocked            | outcome   | Whether dispatch fails closed before evaluation (`yes`, `no`)                     |

## Rules

| id               | contract                 | tainted | sourceOnlyInPrompt | evaluatorCalled | memoryMutated | blocked | why                                                                                        | state | today |
| ---------------- | ------------------------ | ------- | ------------------ | --------------- | ------------- | ------- | ------------------------------------------------------------------------------------------ | ----- | ----- |
| cortexDispatch-1 |                          | yes     |                    | no              | no            | yes     | A tainted dispatch stops before evaluation and blocks output without mutating memory       | holds |       |
| cortexDispatch-2 | tabular                  | no      | yes                | yes             | no            | no      | An untainted tabular contract with sourceOnlyInPrompt resolves table cells and executes    | holds |       |
| cortexDispatch-3 | tabular                  | no      | no                 | yes             | no            | no      | An untainted tabular contract without sourceOnlyInPrompt resolves table cells and executes | holds |       |
| cortexDispatch-4 | reason \| module \| turn | no      |                    | yes             | no            | no      | An untainted reason, module, or turn contract evaluates without mutating memory            | holds |       |
| cortexDispatch-5 | claims                   | no      |                    | yes             | yes           | no      | An untainted claims contract evaluates grounding and permits memory revision commits       | holds |       |
