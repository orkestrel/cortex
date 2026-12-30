# Cortex Module Dispatch

How does fail-closed `CortexDispatcher.#executeModule` emit drafts or return structured errors across `orkestrel.module-plan/v1` runtime admission (`CortexDispatcher.admit`, matching `CORTEX_SCHEMAS.module`: positional `s1..s12`, `exports` `1..2`, `steps` `1..12`, literal `maxLength: 32`, `op: "param"`), static `verifyModulePlanTypes`, and `buildModuleDrafts` execution?

## Reading

Every row matches a module-dispatch subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`action`, `hasDrafts`, `hasErrors`), and overlapping active rows must agree on every outcome key.

## Axes

| column      | part      | from                                                                                                                                                                                                                                  |
| ----------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| schemaValid | condition | Whether payload satisfies `CortexDispatcher.admit` (`moduleContract` + `isCortexModulePayload`, aligned with `CORTEX_SCHEMAS.module`: positional `s1..s12`, `exports` `1..2`, `steps` `1..12`, literal `maxLength: 32`) (`yes`, `no`) |
| typesValid  | condition | Whether `verifyModulePlanTypes` passes all operand and return checks (`yes`, `no`)                                                                                                                                                    |
| draftBuild  | condition | Whether `buildModuleDrafts` returns drafts or throws `CortexError` (`ok`, `throws`)                                                                                                                                                   |
| action      | outcome   | Module dispatch outcome (`emit`, `refuse`)                                                                                                                                                                                            |
| hasDrafts   | outcome   | Whether non-empty `ts`/`js` drafts return (`yes`, `no`)                                                                                                                                                                               |
| hasErrors   | outcome   | Whether `errors` carries diagnostic messages (`yes`, `no`)                                                                                                                                                                            |

## Rules

| id                     | schemaValid | typesValid | draftBuild | action | hasDrafts | hasErrors | why                                                              | state | today |
| ---------------------- | ----------- | ---------- | ---------- | ------ | --------- | --------- | ---------------------------------------------------------------- | ----- | ----- |
| cortexModuleDispatch-1 | no          |            |            | refuse | no        | yes       | Invalid schemaValid payload refuses fail-closed with errors      | holds |       |
| cortexModuleDispatch-2 | yes         | no         |            | refuse | no        | yes       | Valid schemaValid failing typesValid refuses with errors         | holds |       |
| cortexModuleDispatch-3 | yes         | yes        | throws     | refuse | no        | yes       | Valid schemaValid and typesValid where draftBuild throws refuses | holds |       |
| cortexModuleDispatch-4 | yes         | yes        | ok         | emit   | yes       | no        | Valid schemaValid, typesValid, and ok draftBuild emits drafts    | holds |       |
