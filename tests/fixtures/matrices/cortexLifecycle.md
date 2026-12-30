# Cortex Lifecycle

How does a `Cortex` instance transition between `idle`, `active`, and `closed` across `stream`, `finish`, `error`, `abort`, `clear`, and `destroy` calls?

## Reading

Every row matches a `(from, event)` observation when all populated condition cells match the subject. Blank cells impose no check. Every active row (`state` is `holds`) concludes its outcome columns (`to`, `result`), and overlapping active rows must agree on every outcome key.

## Axes

| column | part      | from                                                                        |
| ------ | --------- | --------------------------------------------------------------------------- |
| from   | condition | Coarse instance state (`idle`, `active`, `closed`)                          |
| event  | condition | Operation issued (`stream`, `finish`, `error`, `abort`, `clear`, `destroy`) |
| to     | outcome   | Resulting coarse state after the operation settles                          |
| result | outcome   | Observed call result (`ok`, `concurrency`, `destroyed`)                     |

## Transitions

| id                 | from   | event       | to     | result      | why                                                                   | state | today |
| ------------------ | ------ | ----------- | ------ | ----------- | --------------------------------------------------------------------- | ----- | ----- |
| cortexLifecycle-1  | idle   | stream      | active | ok          | Opening a turn on an idle instance transitions to active              | holds |       |
| cortexLifecycle-2  | active | stream      | active | concurrency | Opening a second turn while one is active refuses with CONCURRENCY    | holds |       |
| cortexLifecycle-3  | active | finish      | idle   | ok          | Settling the active turn returns the instance to idle                 | holds |       |
| cortexLifecycle-4  | active | error       | idle   | ok          | Failing a turn resets active count and returns the instance to idle   | holds |       |
| cortexLifecycle-5  | idle   | abort       | idle   | ok          | Aborting with no active turn leaves an idle instance unchanged        | holds |       |
| cortexLifecycle-6  | active | abort       | active | ok          | Aborting signals the active turn controller until finish resets state | holds |       |
| cortexLifecycle-7  | idle   | clear       | idle   | ok          | Clearing transient session state leaves an idle instance idle         | holds |       |
| cortexLifecycle-8  | active | clear       | active | ok          | Clearing transient session state leaves an active turn active         | holds |       |
| cortexLifecycle-9  | idle   | destroy     | closed | ok          | Destroying an idle instance transitions permanently to closed         | holds |       |
| cortexLifecycle-10 | active | destroy     | closed | ok          | Destroying an active instance aborts the turn and closes permanently  | holds |       |
| cortexLifecycle-11 | closed | destroy     | closed | ok          | Destroying a closed instance is an idempotent no-op                   | holds |       |
| cortexLifecycle-12 | closed | not destroy | closed | destroyed   | Operations other than destroy on a closed instance reject DESTROYED   | holds |       |
| cortexLifecycle-13 | idle   | finish      | idle   | ok          | Idle instances ignore stray finish observations                       | holds |       |
| cortexLifecycle-14 | idle   | error       | idle   | ok          | Idle instances ignore stray error observations                        | holds |       |
