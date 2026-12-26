export type Ease = (t: number) => number
export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t,
  both: (t: number) => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2,
  /** Ends with one small bounce back. */
  settle: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  bounce: (t: number) => t < .7 ? (t / .7) ** 2 : 1 - .12 * Math.sin((t - .7) / .3 * Math.PI),
}

/** Time for pictures only. Tasks run on update(), so a hidden tab or a test can hold or push it. */
export function createClock() {
  const tasks = new Set<{ at: number, length: number, run: (t: number) => void, done: () => void }>()
  const clock = {
    /** Above 1 while the player hurries a round along. */
    speed: 1,
    update(ms: number) {
      for (const task of [...tasks]) {
        task.at += ms * clock.speed
        if (task.at < 0) continue
        const t = task.length ? Math.min(1, task.at / task.length) : 1
        task.run(t)
        if (t === 1) { tasks.delete(task); task.done() }
      }
    },
    tween(length: number, run: (t: number) => void, curve: Ease = ease.linear, delay = 0) {
      return new Promise<void>(done => { tasks.add({ at: -delay, length, run: t => run(curve(t)), done }) })
    },
    wait: (length: number) => clock.tween(length, () => {}),
    /** Drops everything that is running. Their promises stay open and are collected with the screen. */
    clear: () => tasks.clear(),
  }
  return clock
}
export type Clock = ReturnType<typeof createClock>
