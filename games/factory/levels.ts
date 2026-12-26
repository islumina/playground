export const tools = ['Belt', 'Saw', 'Kiln', 'Lift', 'Crane'] as const
export type Kind = typeof tools[number] | 'Wood' | 'Clay' | 'Port'
export type Machine = { kind: Kind, dir: number }
export type Good = 'Wood' | 'Clay' | 'Plank' | 'Brick'

function island(name: string, rows: string[], planks: number, bricks: number, hint: string) {
  const fixed = new Map<number, Machine>()
  const heights = [...rows.join('')].map((c, i) => {
    if (c === 'W' || c === 'C' || c === 'P' || c === 'p')
      fixed.set(i, { kind: c === 'W' ? 'Wood' : c === 'C' ? 'Clay' : 'Port', dir: 0 })
    return c === '.' ? -1 : c === 'P' ? 1 : Number(c) || 0
  })
  return { name, heights, fixed, planks, bricks, hint }
}

export const levels = [
  island('Pine Quay', ['.....','.000.','W000p','.000.','.....'], 3, 0,
    'Follow the log arrow. Place Belt, Saw, Belt in a straight line to the flag.'),
  island('Ember Steps', ['.00..','C0011','.0011','..1P1','...1.'], 0, 4,
    'Fire clay in a kiln. Put a lift on low ground pointing up one tier. Turn a belt towards the flag.'),
  island('Split Sound', ['...11','00.11','W0.1P','00.11','...11'], 5, 0,
    'A crane crosses one water tile to either height. Saw the logs on the far shore.'),
  island('Twin Harbours', ['W00.0','00..0','...1P','C0011','00.P1'], 6, 6,
    'Supply both routes. Bridge the north gap, then lift. Turn the southern line down to its own flag.'),
]
export type Level = typeof levels[number]
