import { expect, test, type Page } from '@playwright/test'

export function phoneTests(game:'heist'|'racer',landscape:(page:Page)=>Promise<void>) {
  const path='/games/'+game+'/'
  test.describe(game+' phone',()=>{
    test.use({hasTouch:true})
    test('controls fit and landscape touch works',async({page})=>{
      for(const [width,height] of [[390,844],[360,640],[844,390]] as const) {
        await page.setViewportSize({width,height})
        await page.goto(path)
        await page.waitForFunction(()=>window.__lab?.ready)
        await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content',/viewport-fit=cover/)
        for(const phase of ['title','play']) {
          if(phase==='play') {
            await page.getByRole('button',{name:/Start/}).tap()
            await expect(page.locator('article')).toHaveCount(0)
          }
          const issues=await page.evaluate(()=>{
            const errors:string[]=[]
            if(document.documentElement.scrollHeight>innerHeight || document.documentElement.scrollWidth>innerWidth) errors.push('scroll')
            const canvas=document.querySelector('canvas')!.getBoundingClientRect()
            for(const el of document.querySelectorAll('button,a,.pad,canvas')) {
              const r=el.getBoundingClientRect()
              if(r.width<44 || r.height<44 || r.x<0 || r.y<0 || r.right>innerWidth || r.bottom>innerHeight ||
                !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) && !el.matches('canvas') ||
                innerWidth>innerHeight && el.matches('nav button,footer button,.pad') && r.left<canvas.right && r.right>canvas.left)
                errors.push((el.textContent || el.tagName)+' '+JSON.stringify(r))
            }
            return errors
          })
          expect(issues,game+' '+width+' '+phase).toEqual([])
          if(width>height && phase==='play') await landscape(page)
          await page.screenshot({path:'artifacts/'+game+'/'+width+'-'+phase+'.png'})
        }
      }
    })
  })

  test(game+' visibility loss and audio suspension freeze the clock until resumed',async({page})=>{
    await page.addInitScript(()=>{
      window.AudioContext=class extends AudioContext {
        constructor(options?:AudioContextOptions) {
          super(options)
          Object.assign(window,{suspendAudio:()=>this.suspend()})
        }
      }
    })
    await page.goto(path)
    await page.waitForFunction(()=>window.__lab?.ready)
    await page.keyboard.press('Enter')
    const hash=()=>page.evaluate(()=>window.__lab!.hash())
    for(const reason of ['hidden','audio']) {
      const before=await hash()
      await expect.poll(hash).not.toBe(before)
      if(reason==='hidden') {
        // The shared headless browser keeps background pages visible.
        await page.evaluate(()=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:true})
          document.dispatchEvent(new Event('visibilitychange'))
          Reflect.deleteProperty(document,'hidden')
          document.dispatchEvent(new Event('visibilitychange'))
        })
      } else await page.evaluate(()=>Reflect.get(window,'suspendAudio')())
      const resume=page.getByRole('button',{name:'Resume'})
      await expect(resume).toBeVisible()
      const frozen=await hash()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(200)
      expect(await hash()).toBe(frozen)
      await resume.click()
      await expect(resume).toHaveCount(0)
      await expect.poll(hash).not.toBe(frozen)
    }
  })
}
