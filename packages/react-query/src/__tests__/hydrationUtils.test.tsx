import { sleep } from '@tanstack/query-test-utils'
import { fireEvent, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HydrateLate, renderOnServer } from './hydrationUtils'

// These use plain React without Query, to show that the other hydration tests can be trusted
describe('hydrationUtils', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function Counter() {
    const [count, setCount] = React.useState(0)
    return <button onClick={() => setCount(count + 1)}>count: {count}</button>
  }

  function click() {
    fireEvent.click(screen.getByRole('button'))
  }

  it('should hold back a late part until it is released', async () => {
    const page = await renderOnServer(() => (
      <main>
        <React.Suspense fallback="loading">
          <HydrateLate>
            <Counter />
          </HydrateLate>
        </React.Suspense>
      </main>
    ))
    await page.hydrate()
    click()
    expect(page.container.textContent).toBe('count: 0')

    await page.hydrateLateParts()
    page.expectCleanHydration()
    click()
    expect(page.container.textContent).toBe('count: 1')
  })

  it('should catch a mismatch', async () => {
    let text = 'server'
    const page = await renderOnServer(() => <p>{text}</p>)
    text = 'browser'
    await page.hydrate()

    expect(() => page.expectCleanHydration()).toThrow('Hydration errors')
    expect(page.takeHydrationErrors()).toStrictEqual([
      expect.objectContaining({
        message: expect.stringContaining('Hydration failed'),
      }),
    ])
  })

  it.fails('should fail a test that does not check for a mismatch', async () => {
    let text = 'server'
    const page = await renderOnServer(() => <p>{text}</p>)
    text = 'browser'
    await page.hydrate()
    expect(page.container.textContent).toBe('browser')
  })

  it.fails('should fail a test that does not check for a mismatch in an attribute', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    let className = 'server'
    const page = await renderOnServer(() => <p className={className}>text</p>)
    className = 'browser'
    await page.hydrate()
    expect(page.container.textContent).toBe('text')
  })

  it('should throw when a test spies on console.error after the render', async () => {
    const page = await renderOnServer(() => <p>text</p>)
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    await expect(page.hydrate()).rejects.toThrow('Spy on console.error before')
  })

  it('should let a test restore its own console.error spy', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    const page = await renderOnServer(() => <p>text</p>)
    await page.hydrate()
    page.expectCleanHydration()
    expect(consoleErrorMock).toHaveBeenCalledTimes(0)
    consoleErrorMock.mockRestore()
  })

  it('should catch a mismatch in an attribute', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    let className = 'server'
    const page = await renderOnServer(() => <p className={className}>text</p>)
    className = 'browser'
    await page.hydrate()

    expect(() => page.expectCleanHydration()).toThrow('Hydration errors')
    expect(page.takeHydrationErrors()).toHaveLength(1)
  })

  it('should catch replaced DOM nodes', async () => {
    function Replaced() {
      const [key, setKey] = React.useState('server')
      React.useEffect(() => {
        // oxlint-disable-next-line react/set-state-in-effect -- replaces the element right after hydration
        setKey('browser')
      }, [])
      return <p key={key}>text</p>
    }

    const page = await renderOnServer(() => <Replaced />)
    await page.hydrate()

    expect(page.container.textContent).toBe('text')
    expect(() => page.expectCleanHydration()).toThrow('Replaced server nodes')
  })

  it('should wait for the server and show large content', async () => {
    const serverPromise = sleep(100)
    let isServer = true
    const content = 'text '.repeat(10_000)

    function Slow() {
      if (isServer) {
        React.use(serverPromise)
      }
      return <p>{content}</p>
    }

    const page = await renderOnServer(() => (
      <main>
        <React.Suspense fallback="loading">
          <Slow />
        </React.Suspense>
      </main>
    ))
    expect(page.container.textContent).toBe(content)

    isServer = false
    await page.hydrate()
    page.expectCleanHydration()
  })
})
