import { Howler } from 'howler'
import { createStage } from '#platform'
import { unlockAudio } from '../../src/core/audio'
import { hash } from '../../src/core/hash'
import { testMode } from '../../src/core/lab'
import { createRunner } from '../../src/core/runner'
import { t } from '../../src/ui/locale'
import { song, duration, type Difficulty } from './chart'
import { music } from './music'
import { createSim, type Input, type State } from './sim'
import { createView } from './view'

function valid(value: unknown): value is Input {
  if (typeof value === 'string') return ['easy', 'hard', 'ready', 'pause', 'resume', 'title'].includes(value)
  if (!value || typeof value !== 'object' || !('songMs' in value) ||
    typeof value.songMs !== 'number' || !(value.songMs >= 0 && value.songMs <= duration)) return false
  return !('lane' in value) ? !('down' in value) :
    typeof value.lane === 'number' && Number.isInteger(value.lane) && value.lane >= 0 && value.lane < 4 &&
    'down' in value && typeof value.down === 'boolean'
}

export function connect(canvas: HTMLCanvasElement, ui: {
  reset(): void
  update(state: State): void
  progress(n: number): void
  error(message: string): void
  offset(): number
}) {
  const stage = createStage(canvas, { width: 400, height: 540, background: 0x171329 })
  const sound = testMode ? undefined : music(ui.progress)
  let view: ReturnType<typeof createView> | undefined
  let disposed = false, request = 0
  let sim = createSim(song, ui.offset())
  // The simulation scores releases. Hide paused releases until a fresh down
  // can take over the hold or start a new note.
  const released = new Set<number>()
  function state() {
    const snapshot = sim.state()
    for (const lane of released) snapshot.lanes[lane]!.pressed = false
    return snapshot
  }
  let current = state(), previous = current
  const events: string[] = []
  function makeRunner() {
    return createRunner(sim, {
      fixed: 1 / 120,
      input: () => ({ songMs: sound!.read() }),
      events(batch) {
        events.push(...batch)
        previous = current
        current = state()
      },
      render(alpha) {
        ui.update(current)
        view?.draw(current, previous, alpha)
        // A manual key step has already painted the full interval.
        if (alpha === 1) previous = current
        if (current.phase === 'failed' || current.phase === 'results') {
          runner.stop()
          sound?.stop()
        }
      },
    })
  }
  let runner = makeRunner()
  function pause() {
    request++
    if (current.phase !== 'playing') {
      if (document.hidden) sound?.bank.sound('menu')?.stop()
      return
    }
    runner.stop()
    sound?.pause()
    runner.step(['pause'])
  }
  function visibility() {
    if (document.hidden) pause()
  }
  // Pause before the controller releases its sources on visibility loss.
  document.addEventListener('visibilitychange', visibility, true)
  function audioChanged() {
    if (Howler.ctx.state !== 'running') pause()
  }
  async function unlock(id: number) {
    if (!sound || await unlockAudio(sound.bank.audio)) return true
    if (id === request) ui.error(t('Tap Play or Resume, or press Enter to enable audio.','點「開始」或「繼續」，或按 Enter 開啟聲音。'))
    return false
  }
  async function resume() {
    if (disposed || current.phase !== 'paused' || document.hidden) return
    const id = ++request
    if (!await unlock(id) || id !== request || document.hidden) return
    ui.error('')
    sound?.resume()
    runner.step(['resume'])
    if (sound) runner.start()
  }
  function title() {
    request++
    released.clear()
    runner.stop()
    sound?.stop()
    runner.step(['title'])
  }
  async function start(level: Difficulty) {
    if (disposed || !lab.ready || current.phase === 'loading') return
    const id = ++request
    if (!await unlock(id) || id !== request) return
    ui.error('')
    released.clear()
    if (current.phase !== 'title') sound?.stop()
    runner.dispose()
    sim = createSim(song, ui.offset())
    runner = makeRunner()
    events.length = 0
    ui.progress(0)
    runner.step([level])
    ui.reset()
    try {
      await sound?.start()
      if (disposed) return
      if (sound) Howler.ctx.addEventListener('statechange', audioChanged)
      runner.step(['ready'])
      if (document.hidden || sound && Howler.ctx.state !== 'running') pause()
      else if (sound) runner.start()
    } catch {
      if (!disposed) {
        title()
        ui.error(t('Could not load the song. Try again.','歌曲載入失敗，請再試一次。'))
      }
    }
  }
  const lab = {
    id: 'rhythm', ready: false, events,
    get phase() { return current.phase },
    state,
    hash: () => hash(state()),
    step(inputs: readonly unknown[]) {
      if (!lab.ready || !testMode) return
      if (!inputs.every(valid)) throw TypeError('Invalid rhythm input')
      released.clear()
      runner.step(inputs)
    },
  }
  window.__lab = lab
  void Promise.all([stage.app, sound?.bank.load()]).then(([app, report]) => {
    if (disposed) return
    if (report?.failed.length) throw Error('Menu audio')
    view = createView(app)
    lab.ready = true
    runner.step([])
  }).catch(() => {
    if (!disposed) ui.error(t('Could not initialise graphics or audio.','無法啟動畫面或聲音。'))
  })
  return {
    start, title, pause, resume, sound,
    press(lane: number, down: boolean) {
      if (current.phase === 'paused' && (down ? released.delete(lane) : current.lanes[lane]!.pressed)) {
        if (!down) released.add(lane)
        current = state()
        runner.step([])
        return
      }
      if (current.phase !== 'playing') return
      const songMs = sound?.read() ?? current.songMs
      if (down && released.delete(lane)) {
        sim.step({ songMs })
        if (!sim.state().lanes[lane]!.holding) sim.step({ lane, down:false, songMs })
      }
      runner.step([{ lane, down, songMs }])
    },
    dispose() {
      disposed = true
      request++
      document.removeEventListener('visibilitychange', visibility, true)
      delete window.__lab
      runner.dispose()
      if (sound) Howler.ctx?.removeEventListener('statechange', audioChanged)
      sound?.dispose()
      view?.dispose()
      stage.dispose()
    },
  }
}
