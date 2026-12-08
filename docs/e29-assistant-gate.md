# E29 gate — The bench assistant inside the app

Status: **PASS.** The app now carries a bench assistant: MiniMax M3.1 Flash served by **NVIDIA**, wired into the maker's own window. It knows the app (a curated knowledge base that ships with the build), it reads the live document, and it can act — but only through the app's own command line, always in the command log, always undoable.

## The provider

The assistant talks to **NVIDIA's hosted API** (`https://integrate.api.nvidia.com/v1`), which serves the model `minimaxai/minimax-m3.1-flash`. The endpoint is OpenAI-compatible, so the agent loop, the four tools, the approvals and the command log did not change — only the provider did. NVIDIA's access is free of charge for a trial account (`build.nvidia.com`), subject to the account limits and the model terms; the app ships no weights, no data leaves the machine except the prompt of the turn.

A setup that still points at the old MiniMax cloud (`api.minimax.io`) is migrated when the settings are read: the endpoint and the model become NVIDIA's, and the old key is dropped — a MiniMax key is not an NVIDIA key, so it is never sent to NVIDIA. The maker's thinking depth and the approval flag survive the move. The migration happens in the desktop build on the settings file itself (the old key is really deleted from the disk) and in the browser build in `localStorage`; an endpoint the maker set themselves is never touched.

## Evidence of the move to NVIDIA

```text
npm run typecheck  -> clean
npx vitest run     -> Test Files 70 passed (70)  Tests 952 passed (952)
                       (+ tests/nvidia-assistant.test.ts, 42 tests)
npx vite build     -> built in 1m 14s
node --check       -> electron/main.cjs ok, electron/preload.cjs ok
```

- `tests/nvidia-assistant.test.ts` (42) — the provider (the endpoint, the model, the thinking depth, the approval); the migration (a MiniMax setup moves over, the old key is dropped, the choices of the maker survive, another endpoint is left alone, **a half-moved setup is repaired**, **the old key is purged from the browser storage**); the transport (the URL, the `Accept: application/json` header, the model and the thinking depth in the body, **no call without a key**); **the body of the call** (**only the fields the schema of the model declares**, a model that takes a depth, **the nearest depth the model knows**, **no tools for a model that takes none**, another endpoint keeps the whole body, **a plainer body to fall back on**); **the endpoint refuses a field** (the refusal is read out of the answer, **the call tries again with a plainer body**, the reason is kept when every body is refused); the browser build and the local proxy (the proxy path, the proxy first, the fall back to the direct call, **the index of a static server is not mistaken for the answer of the endpoint**); **the key that was pasted** (trimmed, a pasted `Bearer ` removed, trimmed before it is sent); **the catalogue of the provider** (the models are read, through the proxy in the browser build, the reason when it is not there); the reason of a failed call (the shapes NVIDIA answers with, the key, the rate limit); and the privacy of the key (it never comes back to the renderer and never travels over the bridge of the model call).
- **Native Electron** (isolated user-data folder, a settings file written by a Windows editor with a byte-order mark): the launch migrated the file to `https://integrate.api.nvidia.com/v1` / `minimaxai/minimax-m3.1-flash`, dropped the old key and kept `reasoningEffort: high` and `confirmActions: false`. A half-moved file (NVIDIA endpoint, old model name) had its model repaired and its old key dropped; a clean NVIDIA file was left untouched, key included.
- **Live call through the desktop proxy** (a deliberately wrong key): NVIDIA answered `403 {"title":"Forbidden","detail":"Authorization failed"}` and the app reported *"The endpoint refused the key (403): Authorization failed. Check the NVIDIA API key."*
- **The browser build** (the production build behind the preview server): the first attempt showed *"The network call failed: Failed to fetch"* — NVIDIA's preflight carries no CORS header, so the browser refused the call. With the local proxy (`/api/nvidia`) the same turn reaches NVIDIA and reports *"The endpoint refused the key (403): Authorization failed. Check the NVIDIA API key."* — the real reason instead of the wall.
- **The key test** (the native app, a key with two spaces around it): the key was stored trimmed (`nvapi-not-a-real-key`), the catalogue of NVIDIA arrived through the main process (32 models) and joined the model list, and the test reported the reason of the refusal. In the browser build the same test reported the same thing and the key was trimmed in `localStorage` as well.
- **The body of the call, in the native app** (the main process, a key with two spaces around it, `minimaxai/minimax-m3.1-flash`): the body that left the app was `{ model, messages, temperature: 1, stream: false, tools, top_p: 0.95 }` — no `reasoning_effort`, no `tool_choice`, exactly the fields the schema of the model declares. The same body was seen in the browser build (through the local proxy), and the probe of the key test sent `reasoning_effort: "high"` for `mistralai/mistral-large-4-1t-a52b`, whose schema takes that depth.
- **The key flow in the native app**: the maker opens the Assistant, the settings drawer, pastes the key and saves — the panel answers *"Saved"*, the *no key* badge disappears and the key lands in `ai-settings.json` of the user-data folder (never in the renderer).
- **Browser** (the production build, zero console errors): the settings drawer shows *NVIDIA API key*, the endpoint `https://integrate.api.nvidia.com/v1` and the model `minimaxai/minimax-m3.1-flash`.

## What "trained" means here

The maker has no forum, so the app carries its own teacher. **No model weights are trained**: the assistant is grounded in a knowledge base that ships inside the build — ten curated documents (`src/ai/knowledge/*.md`) about the workflow, the command line, the numbers of the workshop, the techniques of the toolbox, the smart jig and the bench, the makeability rules, the tips and tricks of the bench, the troubleshooting, the map of the app and the limits of the assistant.

The retrieval is a keyword score over the chunks of those documents (`src/ai/knowledge.ts`, `searchKnowledge`). The chunks that answer the question are put into the system prompt. The model is the maker's own NVIDIA account — the app ships no weights, no data leaves the machine except the prompt of the turn.

## What shipped

### The knowledge of the app

- **Ten documents** (`src/ai/knowledge/`): the workflow, the command line, the numbers of the workshop (temper factors 1.0 / 2.0 / 4.0, the gauges, the bead bores, the jump rings, the 3–4 turns of a loop, the wrap allowance), the twelve techniques, the smart jig and the bench order, the eleven checks, the **tips and tricks of the bench** (the corner that never looks right, the wrap, the stone seat, the bead bore, the jump ring, the soldering, the resin, the printed sheet), the troubleshooting, the map of the app and the boundaries of the assistant.
- **The retrieval** (`src/ai/knowledge.ts`): `import.meta.glob` loads the documents at build time (no new dependency, no network), the documents are split at their `##` headings into chunks, and `searchKnowledge(query, limit)` scores them by keyword (the title counts six times a word). A query that matches nothing returns the frame of the app, so the model is never left without it.

### The assistant

- **The types** (`src/ai/types.ts`): the messages, the tool definitions, the request and the answer of the endpoint, the transport, the settings — `minimaxai/minimax-m3.1-flash` is the default model, the endpoint is `https://integrate.api.nvidia.com/v1`, and the reasoning effort is one of `low | medium | high | xhigh | max`.
- **The context** (`src/ai/context.ts`): the live state of the document as plain lines — the project, the tolerances, the sketches (and the picture under them), the named sections, the parts, the jigs, the findings of the design-health pass, the selection and the last commands. It is rebuilt for every turn, so the assistant always reads the piece as it is *now*.
- **The prompt** (`src/ai/prompt.ts`): the role, the seven rules that never bend (millimetres and degrees, command-only mutations, the reach is the tool list, advisory mode, preview until proven, the metal decides, ask before you act), the retrieved knowledge and the live state. It is built as text, so it can be read in a test and shown to the maker.
- **The tools** (`src/ai/tools.ts`): **four**, and nothing else —
  - `run_command` — run one command of the app (the same line the maker types in the command bar);
  - `inspect_document` — read the live state;
  - `look_up_knowledge` — search the knowledge of the app;
  - `list_commands` — the command reference.
  A tool that is not on the list is refused in the code, not in the prompt.
- **The agent loop** (`src/ai/agent.ts`): the model asks for a tool, the tool runs inside the app, the result goes back to the model, and so on. The thinking of the model (`reasoning_content`) is kept and sent back with the assistant message, so a chain of tool calls continues. The **step budget** (8 steps per turn) stops a loop that never ends, and a failed call is reported as a failure — the assistant never claims it did something it did not do.
- **The approval broker**: when *Ask before every command* is on (the default), a command waits for the maker: the exact command line is shown with **Run** and **Dismiss**. A dismissed command never runs.

### The platform

- **The settings** (`src/platform/aiSettingsStorage.ts`, `src/app/aiStore.ts`): the key, the endpoint, the model, the thinking depth and the approval flag. **The key never enters the document** — a project file is shared, and a shared project file carries no private key.
- **The transport** (`src/platform/aiTransport.ts`): the request body of the OpenAI-compatible endpoint and the answer (`content`, `reasoning_content`, `tool_calls`). **The body is in the shape of the model** (`src/ai/providerModels.ts`) — NVIDIA checks the body against the schema of the model, and most of those schemas say `additionalProperties: false`, so a field the model does not know is refused. The table was read from the reference of NVIDIA (`docs.api.nvidia.com/nim/reference/<model>-infer.md`): `minimaxai/minimax-m3.1-flash` takes no `reasoning_effort` and no `tool_choice`, `moonshotai/kimi-k3.1-pro` takes a `reasoning_effort` (`low`, `medium`, `high`, `max`) but no `top_p`, `nvidia/nemotron-3.5-lightning-30b-a3b` takes no `tools` at all. The thinking depth is clamped to the depths the model knows, and a model that is not in the table gets the whole body — the endpoint then refuses a field and the transport tries again with a plainer body, so a model NVIDIA adds later works before the table knows it.
- **The desktop bridge** (`electron/main.cjs`, `electron/preload.cjs`, `src/desktop/updateBridge.ts`): in the desktop build the settings live in `ai-settings.json` in the user-data folder, and **the key never comes back to the renderer** — the load returns `hasKey`, and the model call is proxied through the main process, which adds the `Authorization` header. The body is built by the renderer in the shape of the model and forwarded by the main process, which takes the endpoint from the settings on disk — the key never travels to a host the renderer names. The browser build falls back to `localStorage` and a direct `fetch`.
- **The browser build and CORS**: NVIDIA sends no `Access-Control-Allow-Origin` header, so a browser page cannot call it — the call ends in *"Failed to fetch"* before it leaves the machine. The development server and the preview server therefore forward `/api/nvidia` to NVIDIA (`vite.config.ts`), and the browser transport uses that path first; the direct call stays as the fallback. The desktop build needs none of this: its call goes through the main process, which is not bound by CORS.

### The interface

- **The panel** (`src/app/AssistantPanel.tsx`, registered as `assistantPanel` in `src/app/panels/assistantPanel.tsx`): the panel registry (invariant I13) — the chat, the log of the commands the assistant ran, the approval card, the settings drawer and the wide overlay over the canvas.
- **The key test** (the settings drawer): a button that reads the catalogue of the provider (`GET /models`, public) and makes one tiny call with the saved key. It tells the maker what actually happened: *"the key works"*, *"the key works: NVIDIA refused the model X, but Y answered"* (the model is out of reach, the key is fine) or *"the endpoint refused the key (403)"*. A key that was pasted with a space or a newline at the end is refused by NVIDIA exactly like a wrong one — the app trims the key before it is sent (`cleanApiKey`), and the test tells the two apart. The catalogue joins the model list, so a model the account may not reach can be swapped there.
- **What the model can do** (the settings drawer): the drawer says when the chosen model takes no thinking depth (it thinks by itself, and the answer carries the thinking) and when it takes no tools (it can talk, but it cannot run the commands of the app).
- **The toolbar**: an **Assistant** button opens the wide chat over the canvas.
- **The command log**: every action of the assistant runs through `runCommandLine` → `parseCommandLine` → the command log, so it is undoable and replays with the document (invariant I1).

## Scope completed

| Task | Status | Note |
|---|---|---|
| E29-T1 knowledge base | done | `src/ai/knowledge/*.md` — ten documents; the workflow, the commands, the numbers of the workshop, the techniques, the jig and the bench, the checks, the tips and tricks, the troubleshooting, the map of the app, the boundaries |
| E29-T2 retrieval and context | done | `src/ai/knowledge.ts` (`searchKnowledge`), `src/ai/context.ts` (`documentContext`) — the live document as plain lines |
| E29-T3 the assistant | done | `src/ai/types.ts`, `src/ai/prompt.ts`, `src/ai/tools.ts` (four tools), `src/ai/agent.ts` (the loop, the step budget, the reasoning pass-through) |
| E29-T4 platform + desktop | done | `src/platform/aiSettingsStorage.ts`, `src/platform/aiTransport.ts`, the Electron proxy (`wireworks:ai-settings-load`, `wireworks:ai-settings-save`, `wireworks:ai-chat`) — the key stays in the main process |
| E29-T5 the interface | done | `src/app/AssistantPanel.tsx`, `src/app/panels/assistantPanel.tsx` (panel registry), `src/app/assistantStore.ts`, `src/app/aiStore.ts`, the toolbar button, the CSS |
| E29-T6 tests | done | `tests/e29-assistant.test.ts` (30) + `tests/e29-assistant-ui.test.tsx` (8) |
| E29-T7 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-119…123; `docs/packaging.md` untouched |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 62 passed (62)  Tests 836 passed (836)
                       (was 60/798; +2 E29 files, +38 E29 tests)
npx vite build     -> ✓ built (production build served by vite preview)
```

New tests:

- `tests/e29-assistant.test.ts` (30) — the knowledge (the ten documents, the retrieval of the bend radius, of the bead bore and of the bench tips, never empty, **every verb of the command line is in the knowledge and in the command reference of the tool**); the prompt (the role, the rules, the live state); the tools (exactly four, an unknown tool is refused, the document is read, the commands are listed, the knowledge is searched, a command runs, **a dismissed command does not run**); the agent loop (a tool call and its answer, **the thinking of the model stays in the history**, the step budget stops a loop, a failed call is reported as a failure); the endpoint (the content, the thinking, the tool calls, the error); the settings (a broken file is repaired); and the **command log** (an action of the assistant lands in the log as a `sketch.add`, a command the app does not know changes nothing, the live context shows the document).
- `tests/e29-assistant-ui.test.tsx` (8) — the panel registers itself in the inspector, the composer and the settings are there, **the panel never changes the document by itself**, the assistant asks before it runs a command and runs it after the maker says yes (the log grows by one `sketch.add`), a dismissed command does not run, the wide overlay opens and closes, a failed call is reported.

Browser verification on the running production build (`vite preview`, Chrome, **zero console errors** in the whole session):

- the inspector carries the **Bench assistant** panel with the composer, the settings drawer and the wide overlay; the toolbar carries the **Assistant** button;
- with no key saved the panel shows the **no key** badge and answers nothing (the model is never called without a key);
- the assistant panel renders in the inspector and the overlay opens over the canvas; the console stays clean.

## Defects found and fixed during the gate

- **The body of the call carried fields the model does not take.** NVIDIA checks the body against the schema of the model, and most of those schemas say `additionalProperties: false`. The app sent `tool_choice`, `reasoning_effort` and `top_p` to every model: `minimaxai/minimax-m3.1-flash` takes none of them (only `messages`, `model`, `tools`, `max_tokens`, `seed`, `stream`, `stream_options`, `temperature`, `top_p`), `moonshotai/kimi-k3.1-pro` takes no `top_p`, and `nvidia/nemotron-3.5-lightning-30b-a3b` takes no `tools` at all. The key was refused first (403), so this wall stood behind it. The body is now in the shape of the model (`src/ai/providerModels.ts`), the thinking depth is clamped to the depths the model knows, and a model that is not in the table falls back to a plainer body when the endpoint refuses a field.
- **`measure reject` could never be run.** The command line parses `measure …` before `measure reject …`, so the rejection of a measurement fell into the measurement parser and was refused with *"measure requires batch=…"*. The rejection verb is now parsed first (`src/app/commandLine.ts`), so the assistant — and the maker — can reject a measurement. The test that lists every verb of the command line caught it.
- **The `fixture` verb was documented wrongly.** The knowledge and the command reference said `fixture <name> <materialId> [type=…]`; the parser reads the second token as the **type** (`mandrel`, `angle-bend`, `coil`, `pull-through`, `surface`, `other`). Both documents now carry the real syntax.
- **The error of a turn was shown twice** in the panel (once in the transcript, once in the error strip). The strip only appears when the transcript does not already carry the failure.
- **A settings file written by a Windows editor was read as empty.** Notepad and other Windows editors write UTF-8 with a byte-order mark, and `JSON.parse` refuses such a file: the app fell back to the defaults and the maker's key looked as if it had never been saved. The reader now strips the mark before it parses (`readJsonFile` in `electron/main.cjs`) — the library file is read the same way.

## Deviations from the plan

- **No weights are trained.** The plan said *"first train the ai so it would know all about the app"*. Fine-tuning a model is not something an app can do on the maker's machine without a corpus and a training service, and it would put the maker's designs somewhere they do not belong. What E29 delivers instead is the **grounding**: a curated knowledge base that ships with the build, retrieved per question and put into the prompt. The maker can extend it (the documents are markdown in the source tree) and the assistant can be asked to look things up at any time.
- **The knowledge is retrieved by keyword, not by embeddings.** A vector store would need a dependency and an index; the questions of a maker are about the app and its words, so the keyword score finds the right chunk. The seam is one function (`searchKnowledge`), so a better retrieval can be dropped in behind it.
- **The assistant is a panel, not a separate window.** The plan spoke of a wide floating overlay: the chat is in the inspector and the wide overlay is a fixed layer over the canvas, which keeps the document visible and avoids a second window (and a second Electron surface).
- **The browser build calls the endpoint directly.** A browser may refuse the request (CORS); the desktop build — the shipped product — proxies it through the main process, where the key lives. The browser path is the fallback for development.

## Boundary

- The assistant **may only act through the command line of the app**. There is no tool that reads a file, runs a shell, writes code or reaches anything but the model endpoint.
- Every action is a **command in the log**: undo works like it always does, and a saved file replays to the same document.
- The assistant is **advisory**: it explains, it proposes, it warns — the checks stay advisory and the metal still decides. The assistant cannot label a feature `ManufacturingValidated` without the evidence the app itself requires.
- The **key belongs to the maker** and stays on their machine: in the user-data folder of the desktop build, in the browser storage otherwise. It never travels with a project file.
- The assistant **does not remember** between sessions: the conversation lives in the window. The document is the memory of the piece, the library is the memory of the maker.
- The knowledge of the app is **curated, not exhaustive**: it covers the workflow, the commands, the numbers, the techniques, the jig, the checks and the bench tips. When it does not know, it says so — and the maker's own measurement is always better than a rule.

## E29 exit criteria

- [x] The assistant knows the app: the knowledge base ships with the build, is retrieved per question and is in the prompt.
- [x] The assistant is agentic but limited: four tools, a step budget, an approval before every command, and no other reach.
- [x] Every action of the assistant is a command in the log (invariant I1) and is undoable.
- [x] The key never enters the document; in the desktop build it never enters the renderer.
- [x] The panel goes through the panel registry (invariant I13).
- [x] No new dependency (invariant I5).
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] `docs/e29-assistant-gate.md` written; traceability rows REQ-119…123 added.
- [x] `docs/packaging.md` untouched — the packaging run stays a separate, deliberate step.

## Not included

- **Fine-tuning** — the app grounds the model; it does not train it.
- **A memory between sessions** and a **vector search** behind the retrieval seam.
- **Voice, images and video** in the chat.
- **The weave fork** — E28 delivered the contract; the assistant does not change that.
