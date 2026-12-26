import { Howler } from 'howler'

export const canPlay = () => navigator.userActivation?.hasBeenActive ?? true
export const audioRunning = () => Howler.ctx?.state === 'running'

export async function unlockAudio(audio: { unlock(): Promise<void> }) {
  if (audioRunning()) return true
  // Autoplay policy may leave resume pending indefinitely.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([audio.unlock(), new Promise<void>(resolve => {
      timer = setTimeout(resolve, 600)
    })])
    return audioRunning()
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
