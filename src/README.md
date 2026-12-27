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

Each game declares `bindings` in `controls.ts`. The five virtual-point tables
share `table/controls.ts`. Mount one `createInput({ ...bindings, change })` from
`src/input` and call `dispose()` on unmount.

- `keys` maps physical codes to actions. KeyZ is Y on a German keyboard.
  Digit1 also accepts Numpad1. Use `'?'` for help and `'Shift+ArrowLeft'`
  for a shifted binding. Editing and keyboard-focused buttons keep their keys.
- `pad` maps standard button names to the same actions. The D-pad and left
  stick hold each direction independently. A short tap between polls can be lost.
- `repeat` lists actions that accept keyboard and pad repeats. The OS repeats
  keys. Only the last repeatable pad control repeats, at most once per poll.
- `gestures` describes the surface marked with `{@attach input.area}`.
  Attach it only during play for phase-specific gestures. A `swipe` maps
  directions to actions and can turn mid-stroke. Use `once` for a single
  guess or `belowHeader` to cover the whole play page. A two-way `drag`
  steers horizontally, a four-way one follows the isometric diagonals.
  Add `rightHalf` for a held button on that side. A `press` picker maps
  normalised coordinates to a held action. `tap`, `longPress` and
  `secondary` deliver the contact point in viewport CSS pixels.
- Use `{@attach input.touch(action)}` for held buttons. With `{ follow:true }`
  a finger slides between participating buttons and keeps its action across
  gaps. A picker receives x and y from -1 to 1 and the current action,
  initially undefined. With follow it runs again on each move.
- Override individual defaults from `input/settings.ts` in `settings`.
  Dice opts into `keyboard.rangeArrows` so its Shift shortcuts work even
  with focus on the slider. Pad press/release thresholds are 0.5/0.35 and delay/interval are 400/100 ms.
  Pointer swipe distance is 24 CSS px, drag radius 9 px and long press 380 ms.
  A finger may slip 16 px and still tap.

Use `change(action, down, point?)` for immediate commands. For continuous
movement read `sample()` at the next tick that can accept a move. Its JSON
arrays contain held actions in press order and distinct actions pressed since
the last sample, including taps. Repeats only call change. Call `reset()`
to drop pending actions and holds. A held pad control must be released before
it can fire again. Open dialogs own keyboard focus and close on east or start.

Sources share a state sink and an abort signal. Set an action under a unique
source id and omit the action to release it. The last release ends the hold.
Register devices in `input/devices.ts` within `src/input`, which has no runtime imports outside
that directory.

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
