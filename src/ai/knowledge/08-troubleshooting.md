# Troubleshooting

## The app

| Symptom | What it usually means |
|---|---|
| A form says the action was refused | The value is outside its allowed range or depends on a missing selection. The message in the form or status bar names the rule. |
| A drawing action says no sketch is active | Select or create a sketch first with **Create → Sketch…**, then choose the drawing action again. |
| An action is rejected and the reason is in the status bar | The document refused the change — a value out of range, an unknown id, or a cycle. The reason names the rule. |
| The design-health strip is full of warnings | The checks are advisory. Click a finding: it selects the entity that causes it. |
| The app did not remember my library | The library lives outside the document (the user-data folder in the desktop build, `localStorage` in the browser build). It is not part of a shared project file. |
| A picture under the sketch is the wrong size | The scale is `mmPerPx`. Measure the picture against something you know and set it again. |

## The geometry

| Symptom | What it usually means |
|---|---|
| The frame around the stone does not close | The corner radius is too tight for the wire. Widen the offset (the app does this for you when the frame is derived from a recipe) or use a thinner wire. |
| The wire goes through the stone | The seat gap was not respected: the wire is 0.2 mm too close. Move the frame out or shrink the stone. |
| The bead does not fit the wire | The bore is too small for the gauge. 20 g (0.81 mm) needs a bore of at least 0.91 mm with the clearance. |
| The wrap keeps sliding off | The post is thinner than 6 × the wire diameter, or the wire was pulled instead of pushed. |
| The curve looks bent in the wrong place | The wire diameter of the curve is not set. Select the curve and use **Wire Ø override** in the Inspector. The bend radius depends on it. |

## The bench

| Symptom | What it usually means |
|---|---|
| The corner cracked | The radius was too tight for the temper, or the wire was work-hardened by the bend itself. Bend over a peg, not over an edge. |
| The piece sprang open after it came off the board | Springback. The app predicts 1.0 until there is a measurement — measure the bend on the mandrel and record it. |
| The stone fell out | The seat gap was too wide, or the frame was not closed. A 0.2 mm gap holds. |
| The jump ring opens | It was twisted instead of opened sideways. |
| The hole is 3 mm out | The print was scaled. Print at 100 % and measure the verification bar. |
| The wire was too short | The cut list adds 10 mm of trim allowance — take the number from the cut list, not from the drawing. |
| The bend does not match the drawing | The springback is not modelled yet. Make a test piece, measure it, record the result. |

## The assistant

| Symptom | What it usually means |
|---|---|
| The assistant says it has no key | Save the NVIDIA API key in the assistant's settings (the key comes from `build.nvidia.com`). In the desktop build it stays in the user-data folder; in the browser build it stays in `localStorage`. |
| The assistant answers with a 401 | The key is wrong or belongs to another provider — NVIDIA and the old MiniMax account use different keys. Paste the NVIDIA key again. |
| The assistant answers with a 404 | The model name is not on NVIDIA any more. Set the model back to `minimaxai/minimax-m3.1-flash`. |
| The assistant answers "Failed to fetch" | NVIDIA does not answer a browser page (no CORS headers). Use the desktop build — it proxies the call and keeps the key in the main process. In the browser build the local development server forwards the call instead. |
| The assistant answers 403 "Authorization failed" | NVIDIA refused the key. Press **Test the key** in the assistant settings: it says whether the key itself is refused or only the model. A key that was pasted with a space or a newline at the end is refused the same way — the app trims it now, but paste it again to be sure. The key comes from `build.nvidia.com` and starts with `nvapi-`. |
| The assistant answers 400 "Extra inputs are not permitted" | NVIDIA refused a field of the body that the model does not take. The app sends each model only the fields its schema declares and tries again with a plainer body, so this should not happen — if it does, the model is newer than the app knows it: pick another model in the list, or report the model name. |
| The assistant cannot answer | The model call failed — the message in the panel names the reason (the key, the network, the endpoint). |
| The assistant proposes a command I do not want | Dismiss it. Nothing runs until it is approved, and every command that ran can be undone like any other change. |
| The assistant gives a number without its confidence | Ask it for the source. Every number in the app carries a label: `Exact`, `Measured`, `Interpolated`, `Extrapolated`, `Heuristic`, `Unavailable`. |
