import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { config } from '../src/shared/config'
import { createSandbox, launchApp, type Sandbox } from './launch'

type Point = { x: number; y: number }

let sandbox: Sandbox
let app: ElectronApplication
let page: Page
test.beforeEach(async () => {
  sandbox = createSandbox()
  await open(sandbox.disk)
})
test.afterEach(async () => {
  await app.close()
  sandbox.remove()
})

async function open(disk: string): Promise<void> {
  app = await launchApp(disk, sandbox.data)
  page = await app.firstWindow()
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
}

/** Where each building is in the window; null if it is out of view. */
function buildingPoints(): Promise<(Point | null)[]> {
  return page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    return snapshot?.city.buildings.map(({ id }) => window.cityScene?.screenPointOf(id) ?? null) ?? []
  })
}

async function firstPoint(): Promise<Point> {
  const [point] = await buildingPoints()
  if (!point) throw new Error('The first building is out of view')
  return point
}

async function visibleBuildings(): Promise<number> {
  return (await buildingPoints()).filter((point) => point !== null).length
}

/** The largest distance between two pictures of the city, in pixels. */
function difference(a: (Point | null)[], b: (Point | null)[]): number {
  return Math.max(
    ...a.map((from, index) => {
      const to = b[index]
      if (!from && !to) return 0
      return from && to ? Math.hypot(from.x - to.x, from.y - to.y) : Infinity
    })
  )
}

/**
 * The first drag is made with the mouse. The mouse waits for a frame after every step, and without a graphics card,
 * as in CI, a frame takes up to half a second. So the other drags come as events within one frame.
 */
async function drag(dx: number, dy: number, times: number, button: 'left' | 'right' = 'left'): Promise<void> {
  await dragWithMouse(dx, dy, button)
  await page.evaluate(
    ({ dx, dy, count, button }) => {
      const canvas = document.querySelector('#scene')!
      const [x, y] = [innerWidth / 2, innerHeight / 2]
      const send = (type: string, share: number, pressed: boolean): void => {
        const isMove = type === 'pointermove'
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            button: isMove ? -1 : button === 'left' ? 0 : 2,
            buttons: pressed ? (button === 'left' ? 1 : 2) : 0,
            clientX: x + dx * share,
            clientY: y + dy * share,
            bubbles: true,
            cancelable: true
          })
        )
      }
      for (let i = 0; i < count; i += 1) {
        send('pointermove', 0, false)
        send('pointerdown', 0, true)
        send('pointermove', 0.5, true)
        send('pointermove', 1, true)
        send('pointerup', 1, false)
      }
    },
    { dx, dy, count: times - 1, button }
  )
}

async function dragWithMouse(dx: number, dy: number, button: 'left' | 'right' = 'left'): Promise<void> {
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.down({ button })
  await page.mouse.move(width / 2 + dx, height / 2 + dy, { steps: 2 })
  await page.mouse.up({ button })
}

async function zoomOutFully(): Promise<void> {
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 3000)
}

/** Drags, turns and zooms, so that nothing about the first view is left. */
async function getLost(): Promise<void> {
  await drag(-400, -200, 40)
  await drag(300, 60, 1, 'right')
  await zoomOutFully()
}

const homeButton = () => page.getByRole('button', { name: 'До центру' })

// Without this, the tests below could pass because the city did not move at all.
test('drags within one frame move the city like the mouse', async () => {
  const start = await buildingPoints()
  await drag(20, 10, 3)
  const fast = await buildingPoints()
  expect(difference(start, fast)).toBeGreaterThan(30)
  await homeButton().click()
  await expect.poll(async () => difference(start, await buildingPoints())).toBeLessThan(0.01)
  for (let i = 0; i < 3; i += 1) await dragWithMouse(20, 10)
  expect(difference(fast, await buildingPoints())).toBeLessThan(1)
})

for (const [direction, dx, dy] of [
  ['left', -400, 0],
  ['right', 400, 0],
  ['up', 0, -300],
  ['down', 0, 300]
] as const) {
  test(`cannot get lost: ${direction}`, async () => {
    await drag(dx, dy, 40)
    await zoomOutFully()
    await expect.poll(visibleBuildings).toBeGreaterThan(0)
  })
}

test('cannot get lost in a corner after a turn', async () => {
  await app.close()
  const disk = join(sandbox.data, 'many')
  for (let i = 0; i < 30; i += 1) {
    mkdirSync(join(disk, `folder${i}`), { recursive: true })
    writeFileSync(join(disk, `folder${i}`, 'a.txt'), 'x'.repeat(i * 50))
  }
  await open(disk)
  await drag(300, 60, 1, 'right')
  await drag(400, -300, 40)
  await zoomOutFully()
  await expect.poll(visibleBuildings).toBeGreaterThan(0)
})

test('the view stops at the edge instead of tilting', async () => {
  await drag(-400, 0, 40)
  await zoomOutFully()
  const atEdge = await buildingPoints()
  await drag(-400, 0, 5)
  expect(difference(atEdge, await buildingPoints())).toBeLessThan(1)
})

test('a city of one folder stays visible', async () => {
  await app.close()
  const disk = join(sandbox.data, 'small')
  mkdirSync(join(disk, 'only'), { recursive: true })
  writeFileSync(join(disk, 'only', 'a.txt'), 'x')
  await open(disk)

  const start = await buildingPoints()
  expect(start).toHaveLength(1)
  await firstPoint()
  await drag(-400, 0, 40)
  await zoomOutFully()
  await expect.poll(visibleBuildings).toBe(1)
  await homeButton().click()
  await expect.poll(async () => difference(start, await buildingPoints())).toBeLessThan(5)
})

test('goes home', async () => {
  const start = await buildingPoints()
  await getLost()
  expect(difference(start, await buildingPoints())).toBeGreaterThan(50)
  await page.screenshot({ path: 'test-results/camera-lost.png' })
  await homeButton().click()
  await expect.poll(async () => difference(start, await buildingPoints())).toBeLessThan(5)
  await page.screenshot({ path: 'test-results/camera-home.png' })
})

test('goes home with the Home key', async () => {
  const start = await buildingPoints()
  await getLost()
  await page.keyboard.press('Home')
  await expect.poll(async () => difference(start, await buildingPoints())).toBeLessThan(5)
})

test('goes home at once when the system asks for less motion', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const id = await page.evaluate(async () => (await window.cityApi.getState()).snapshot?.city.buildings[0]?.id ?? '')
  const start = await firstPoint()
  await getLost()
  const after = await page.evaluate((placeId) => {
    window.cityScene?.goHome()
    return window.cityScene?.screenPointOf(placeId) ?? null
  }, id)
  expect(difference([start], [after])).toBeLessThan(5)
})

test('the mouse cancels the move home', async () => {
  const start = await buildingPoints()
  await getLost()
  await page.mouse.move(400, 400)
  await page.evaluate(async () => {
    window.cityScene?.goHome()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const wheel = { deltaY: 100, clientX: 400, clientY: 400, bubbles: true, cancelable: true }
    document.querySelector('#scene')?.dispatchEvent(new WheelEvent('wheel', wheel))
  })
  const stopped = await buildingPoints()
  await page.waitForTimeout(config.camera.homeMs + 200)
  const later = await buildingPoints()
  expect(difference(stopped, later)).toBeLessThan(1)
  expect(difference(start, later)).toBeGreaterThan(5)
})

test('a resized window and an open glossary do not disturb the move home', async () => {
  const start = await buildingPoints()
  await getLost()
  const id = await page.evaluate(async () => (await window.cityApi.getState()).snapshot?.city.buildings[0]?.id ?? '')
  const onTheWay = await page.evaluate(async (placeId) => {
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const canvas = document.querySelector<HTMLElement>('#scene')!
    // Runs right after the scene's own observer, so it sees even a jump of a single frame.
    let onResize: { x: number; y: number } | null = null
    new ResizeObserver(() => {
      onResize = window.cityScene?.screenPointOf(placeId) ?? null
    }).observe(canvas)
    window.cityScene?.goHome()
    await frames()
    document.querySelector<HTMLElement>('#glossary-button')?.click()
    canvas.style.height = '80%'
    await frames()
    return onResize
  }, id)
  await page.waitForTimeout(config.camera.homeMs + 200)
  // A jump would have put the city in its final place at once.
  expect(difference([onTheWay], [await firstPoint()])).toBeGreaterThan(5)

  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#scene')!.style.height = ''
  })
  await expect.poll(async () => difference(start, await buildingPoints())).toBeLessThan(5)
})

test('the information follows the city that moves under the cursor', async () => {
  const from = await firstPoint()
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 150, from.y + 120, { steps: 5 })
  await page.mouse.up()
  const info = page.locator('#info')
  await expect(info).toBeVisible()
  const before = await info.locator('h2').textContent()

  await page.keyboard.press('Home')
  await page.waitForTimeout(config.camera.homeMs + 200)
  const name = await page.evaluate(({ x, y }) => {
    const place = window.cityScene?.pick(x + 150, y + 120)
    if (!place) return null
    return (place.type === 'building' ? place.building : place.district).info.name
  }, from)
  expect(name).not.toBe(before)
  if (name === null) await expect(info).toBeHidden()
  else await expect(info.locator('h2')).toHaveText(name)
})
