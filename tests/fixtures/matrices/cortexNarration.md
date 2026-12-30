# Cortex Narration

How does Stage 7 select final reply text and turn status across deterministic default mode, opt-in model narration mode, read-back verification outcomes, and `strict` mode?

## Reading

Every row matches a narration subject when all populated condition cells match. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`output`, `status`), and overlapping active rows must agree on every outcome key.

## Axes

| column       | part      | from                                                                        |
| ------------ | --------- | --------------------------------------------------------------------------- |
| contract     | condition | Settled dispatch contract (`plain`, `reason`, `tabular`)                    |
| passed       | condition | Whether dispatch succeeded (`yes`, `no`)                                    |
| narrateMode  | condition | Active narration mode (`deterministic`, `model`)                            |
| readbackPass | condition | Whether model read-back passed (`yes`, `no`)                                |
| strict       | condition | Whether instance runs strict mode (`yes`, `no`)                             |
| output       | outcome   | Reply text source (`passthrough`, `account`, `model`, `refusal`, `tabular`) |
| status       | outcome   | Turn status (`completed`, `failed`)                                         |

## Rules

| id                 | contract | passed | narrateMode   | readbackPass | strict | output      | status    | why                                                                   | state | today |
| ------------------ | -------- | ------ | ------------- | ------------ | ------ | ----------- | --------- | --------------------------------------------------------------------- | ----- | ----- |
| cortexNarration-1  | plain    |        |               |              |        | passthrough | completed | Turns with plain contract return generated prose unchanged            | holds |       |
| cortexNarration-2  | tabular  | yes    | deterministic |              |        | tabular     | completed | Deterministic tabular narration formats the settled numeric value     | holds |       |
| cortexNarration-3  | tabular  | yes    | model         |              |        | passthrough | completed | Model tabular narration retains the generated prose reply             | holds |       |
| cortexNarration-4  | tabular  | no     |               |              | yes    | passthrough | failed    | Failed tabular dispatch errors fail strict mode                       | holds |       |
| cortexNarration-5  | tabular  | no     |               |              | no     | passthrough | completed | Failed tabular dispatch errors keep completed status when not strict  | holds |       |
| cortexNarration-6  | reason   | yes    | deterministic |              |        | account     | completed | Deterministic reason narration emits verified account without decode  | holds |       |
| cortexNarration-7  | reason   | yes    | model         | yes          |        | model       | completed | Verified model narration keeps the model reply                        | holds |       |
| cortexNarration-8  | reason   | yes    | model         | no           |        | account     | completed | Failed model readback falls back to account with completed status     | holds |       |
| cortexNarration-9  | reason   | no     |               |              | yes    | refusal     | failed    | Failed reason dispatch emits clean refusal text and fails strict mode | holds |       |
| cortexNarration-10 | reason   | no     |               |              | no     | refusal     | completed | Failed reason dispatch emits clean refusal text when not strict       | holds |       |
