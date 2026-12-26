import { writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

// The lab's bundler imports omit extensions. Resolve only the two local TypeScript modules.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === './sim' || name === './levels' ? name + '.ts' : name, context)
  },
})
const { route } = await import('./bot.ts')
const { levels } = await import('./levels.ts')
hooks.deregister()

const paths = levels.map(({ name }, i) => {
  console.time(name)
  const path = route(i)
  console.timeEnd(name)
  return '  ' + JSON.stringify(path) + ','
})
writeFileSync(new URL('solutions.ts', import.meta.url),
  "import type { Run } from './bot'\n\nexport const solutions: Run[][] = [\n" + paths.join('\n') + '\n]\n')
