import { isPlace, type Place } from './places'

type Row = { score:number, place:Place, date:string }
const key = 'snake.records'
function valid(row:unknown):row is Row {
  if (!row || typeof row !== 'object' || !('place' in row) || !isPlace(row.place) ||
    !('score' in row) || typeof row.score !== 'number' || !Number.isSafeInteger(row.score) || row.score < 0 ||
    !('date' in row) || typeof row.date !== 'string' || row.date.length > 24) return false
  const date = new Date(row.date)
  return Number.isFinite(date.getTime()) && date.toISOString() === row.date
}
function top(rows:Row[]) {
  return rows.sort((a,b) => b.score - a.score).slice(0,10)
}
export function read():Row[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw || raw.length > 16384) return []
    const data:unknown = JSON.parse(raw)
    if (Array.isArray(data)) return top(data.filter(valid).map(({ score,place,date }) => ({ score,place,date })))
  } catch { return [] }
  return []
}
export function best(rows:Row[], place:Place) {
  let score = rows.find(r => r.place === place)?.score ?? 0
  try {
    const saved = Number(localStorage.getItem(key + '.' + place))
    if (Number.isSafeInteger(saved)) score = Math.max(score,saved)
  } catch { return score }
  return score
}
export function save(rows:Row[], place:Place, score:number) {
  // Another tab may have saved since this page read the list.
  const saved = read()
  const next = top([{ place,score,date:new Date().toISOString() }, ...(saved.length ? saved : rows)])
  try {
    localStorage.setItem(key,JSON.stringify(next))
    localStorage.setItem(key + '.' + place,String(Math.max(score,best(rows,place))))
  } catch { return next }
  return next
}
