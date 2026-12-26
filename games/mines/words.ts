import { count } from './rules.ts'
import type { Board } from './sim'
import { zh } from '../../src/ui/locale.ts'

/** The hint, or what a slip missed, in one or two sentences. */
export function explain(b: Pick<Board, 'mines' | 'flags' | 'hit' | 'hint'>): string {
  const { hint, hit } = b
  if (!hint) return ''
  const mines = new Set(b.mines), n = hint.clues.length ? count(mines, hint.clues[0]!) : 0, one = hint.cells.length === 1
  const own = hit !== null && hint.cells.includes(hit)
  const wrong = hint.mine ? 0 : hint.cells.filter(i => b.flags.includes(i)).length
  if (zh) {
    const why = hint.rule === 'pair' ? '把亮起的兩個數字一起看'
      : hint.rule === 'count' ? hint.clues.length ? `看亮起的 ${n} 和剩下的地雷數`
        : hint.mine ? '剩下的地雷和沒翻的格子一樣多' : '地雷都找到了'
      : hint.mine ? `亮起的 ${n} 旁邊只剩 ${n} 格沒翻` : `亮起的 ${n} 已經湊滿地雷`
    const lead = own ? '踩到了，但這格推得出來：' : hit !== null ? '踩到了，其實另一步推得出來：' : ''
    return `${lead}${why}，所以標出的格子${hint.mine ? '是地雷' : '安全'}。${wrong ? '先把插錯的旗子拿掉。' : ''}`
  }
  const why = hint.rule === 'pair' ? 'the two lit clues together settle it'
    : hint.rule === 'count' ? hint.clues.length ? `the lit ${n} and the number of mines left settle it`
      : hint.mine ? 'there are as many mines left as closed tiles' : 'every mine is found'
    : hint.mine ? `the lit ${n} touches only ${n} closed tile${n === 1 ? '' : 's'}` : `the lit ${n} has all its mines`
  const so = `${one ? 'the marked tile is' : 'the marked tiles are'} ${hint.mine ? one ? 'a mine' : 'mines' : 'clear'}`
  const lead = own ? 'A mine, and it could be proven: ' : hit !== null ? 'A mine. Another step could be proven: ' : ''
  const text = `${lead}${lead ? why : why[0]!.toUpperCase() + why.slice(1)}, so ${so}.`
  return text + (wrong ? wrong === 1 && one ? ' Take its flag off first.' : ' Take the wrong flags off first.' : '')
}
