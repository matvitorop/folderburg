---
name: next-task
description: Implements one task from the stage plan, from tests to commit, then stops.
disable-model-invocation: true
---

User notes: $ARGUMENTS

If a task number is given, do that task. Otherwise take the first
unfinished task in the newest plan in docs/superpowers/plans.

## Before you start
1. Read the plan and the spec it links to.
2. Check that git status is clean, the branch is not main, and all earlier
   tasks are done: see the plan checkboxes,
   .superpowers/sdd/<plan name>/progress.md and git log. If not, stop and say so.
3. Name the task and what will exist after it, in one sentence.

## While working
- Use superpowers:executing-plans, for this task only.
- Write the tests first. Show them failing, then write the code.
- Never weaken or skip a test. If a test looks wrong, ask.
- Small deviations (names, proportions, internal structure): decide,
  record them and list them in the final report.
- Stop and ask before anything that weakens a test, changes what the user
  sees in a way the plan does not describe, hides folders, moves saved
  places, or adds a dependency.

## Finishing
1. Run typecheck, test and e2e. Show the output.
2. If the test count differs from the plan, explain the difference.
3. Explain in plain words how the new code works.
4. Mark the steps in the plan, commit, and stop. Do not start the next task.