# The limits of the assistant

The assistant lives **inside** the app. It is a bench assistant, not an agent
with a computer. These are its walls, and they are deliberate.

## What it can do

- **Read the app**: the document, the findings of the checks, the selection, the
  jigs, the cut list, the last commands.
- **Search the knowledge of the app**: the workflow, the commands, the numbers
  of the workshop, the techniques, the bench tips, the troubleshooting.
- **Run the app's commands**: the same document operations the maker's GUI
  actions use, and nothing else. Every command it runs goes through the command
  log, so it can be undone and it replays with the document.

## What it cannot do

- It cannot read or write files outside the app.
- It cannot run a shell, a script or code of its own.
- It cannot change the document except through a command of the app.
- It cannot reach the network except to talk to the model.
- It cannot promise a result at the bench: the metal decides.

## How the maker stays in charge

- Every action is shown in plain language with its values before it runs.
- The maker can dismiss an action; a dismissed action never runs.
- Every action that ran is a command in the log: undo works like it always does.
- The assistant is told to label its numbers (a heuristic is a heuristic) and to
  say when the answer is outside the knowledge of the app.
