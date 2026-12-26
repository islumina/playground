# Game integration

Add a directory containing index.html under games. Sibling HTML
pages are served in development and in the tests, but not published. Use mountPage(App) from
ui/mount and release page resources in the component's teardown. Shell.svelte
takes title, muted, toggle and children.

- createRng(seed).next() returns a fraction in [0, 1). Read or assign state
  to checkpoint the stream. hash(value) uses UTF-8 canonical JSON.
- record(sim, inputs) returns inputs, steps, hash and events. Pass that result
  to replay(freshSim, tape). Both advance the supplied sim, drain events after
  each step and leave disposal to the caller. Inputs must round-trip as JSON.
- createRunner(sim, { fixed, input, events, render }) takes seconds per tick
  (default 1/60). Call start for live play or step(inputs) for manual batches.
  render receives interpolation alpha, 1 for the latest manual state.
  dispose stops the loop and disposes the sim.
- Assign window.__lab before async initialisation. Set ready after the first
  draw, validate inputs in step, and delete the handle on unmount. Use
  testMode from core/lab to suppress live clocks.
- Import stage, sound and sparks from #platform. See platform/types.ts.
  Await stage.app before drawing. The ticker starts stopped, so call
  app.render() explicitly. A stage of your own must import pixi.js/unsafe-eval,
  or the site's Content-Security-Policy stops it. Dispose sparks before the stage.
- A clip is an array of notes. Times are seconds, frequency and glide are
  start and end Hz, harmonics are amplitudes starting at the fundamental.
  Check load().failed. Use one sound controller per page because Howler
  master volume is global. Spark updates take milliseconds.

## Language

`?lang=zh` or `?lang=en` picks the language, otherwise the browser's language does. Write visible
text as `t(english, chinese)` from ui/locale. State, hashes and events never hold translated text.

## Motion

`still` from ui/still is true when the player asked the system for less motion. Skip decoration
then: bobbing, blinking, dust, parallax. Keep what the player must see move.

## Input

Create one controller per mounted game with `createInput({ keys, pad, repeat, change })`
from `src/input`. Map physical keyboard codes and standard pad names to action
strings. List only mapped actions in `repeat`. Use `change(action, down)` for
immediate commands and releases, including rhythm hits. For continuous input
read `sample()` at the next tick that can accept a move. It returns JSON arrays
of held actions in press order and distinct actions pressed since the last
sample, including short taps. Repeats call `change` only. The operating system
handles key repeat. The last repeatable pad control pressed repeats after
400 ms and then every 100 ms, at most once per poll. Touch never repeats.

Letter labels refer to physical positions. On a German keyboard, `KeyZ` is
the key marked Y. Only pads with the standard mapping are supported. The
D-pad and left stick share `left`, `right`, `up` and `down` but hold them
independently. A short press can be lost between polls.

Attach `{@attach input.touch(action)}` to a control. Add `{ follow: true }` to
slide between buttons that opt in. Gaps keep the last action. A picker
receives coordinates from -1 to 1 and the pointer's current action, initially
`undefined`. With `follow` it runs again on each move.

Use `reset()` to discard held and pending input on a phase change. Release
held pad controls before pressing them again. Call `dispose()` on unmount.
The runtime has no imports outside this folder.

Pass an optional `tape` array to `createRunner` to append each simulation input,
including manual commands. Platformer and heist expose it as `window.__lab.tape`
only with `?tape=1`. Capture it with the hash in one browser task and call
`replay(freshSim, { inputs: tape })` in Node.

## Virtual points

`table/table.ts` runs one round at a time on a balance of virtual points: a game gives it `Rules`
that start a round, change it with a move and say what it pays. Points and multipliers are whole
hundredths, and `draw(n)` is unbiased. A round is decided by the rules alone. Pictures only show it.
`table/Table.svelte` is the page around it: balance, stake, main button, keys, help and mute.

- Without `turns` or `tick`, a round ends when the view's `advance` returns true.
- With `tick`, that move is sent sixty times a second until the round ends.
- With `turns`, the round waits for the player.
- Prove the return of every bet in the game's tests, then check it by simulation.
