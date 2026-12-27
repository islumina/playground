import { afterEach, expect, test, vi } from 'vitest'
import { best, read, save } from '../records'

afterEach(() => vi.unstubAllGlobals())

function storage(raw:string) {
  const data = new Map([['snake.records',raw]])
  vi.stubGlobal('localStorage',{ getItem:(k:string) => data.get(k) ?? null, setItem:(k:string,v:string) => data.set(k,v) })
  return data
}

test('malformed, missing and oversized storage is harmless',() => {
  for (const raw of ['{','null','false','123','"hello"','{}',' '.repeat(20000)]) {
    storage(raw)
    expect(read()).toEqual([])
  }
})

test('drop bad rows, including invalid dates and inherited property names',() => {
  const row = { place:'city',score:90,date:'2026-12-27T08:00:00.000Z' }
  storage(JSON.stringify([null,'',1,{},[],{ ...row,extra:'x' },
    ...['constructor','__proto__',1,{},null].map(place => ({...row,place})),
    ...[1.5,-1,2**53,'10',null].map(score => ({...row,score})),
    ...['today','2026-02-31T08:00:00.000Z',null,0].map(date => ({...row,date})),
  ]))
  expect(read()).toEqual([row])
})

test('ten highest scores across places and separate personal bests',() => {
  const data = storage('[]')
  save([], 'space',10)
  for (let n=12;n>1;n--) save(read(),'city',10*n)
  const rows = read()
  expect(rows.map(r => r.score)).toEqual([120,110,100,90,80,70,60,50,40,30])
  expect(JSON.parse(data.get('snake.records')!)).toEqual(rows)
  expect(best(rows,'space')).toBe(10)
  expect(best(rows,'city')).toBe(120)
  expect(best(rows,'meadow')).toBe(0)
})

test('storage denial leaves a usable session',() => {
  function deny() { throw Error('denied') }
  vi.stubGlobal('localStorage',{ getItem:deny,setItem:deny })
  expect(read()).toEqual([])
  expect(best(save([],'meadow',40),'meadow')).toBe(40)
})

test('a page with an old list keeps what another tab saved',() => {
  storage('[]')
  const old = read()
  save(old,'city',100)
  expect(save(old,'city',10).map(r => r.score)).toEqual([100,10])
  expect(read().map(r => r.score)).toEqual([100,10])
})
