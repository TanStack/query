import { AsyncLocalStorage } from 'node:async_hooks'
import {
  defaultScheduler,
  notifyManager,
  subscribeToSnapshot,
} from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Core from '@tanstack/query-core'

describe('subscribeToSnapshot', () => {
  const scheduled: Array<() => void> = []

  beforeEach(() => {
    vi.useFakeTimers()
    notifyManager.setScheduler((callback) => {
      scheduled.push(callback)
    })
  })

  afterEach(() => {
    notifyManager.setScheduler(defaultScheduler)
    scheduled.length = 0
    vi.useRealTimers()
  })

  it('should notify once per notify manager flush and follow the configured scheduler', async () => {
    let emit = () => {}
    const onStoreChange = vi.fn<() => void>()
    const unsubscribe = subscribeToSnapshot((listener) => {
      emit = listener
      return () => {}
    }, onStoreChange)

    emit()
    emit()
    emit()
    await vi.advanceTimersByTimeAsync(0)

    expect(onStoreChange).not.toHaveBeenCalled()

    scheduled.shift()!()
    expect(onStoreChange).toHaveBeenCalledTimes(1)

    emit()
    unsubscribe()
    scheduled.shift()!()
    expect(onStoreChange).toHaveBeenCalledTimes(1)
  })

  it('should notify in the same batch as earlier notify manager callbacks, in order', async () => {
    const calls: Array<string> = []
    let emit = () => {}
    subscribeToSnapshot(
      (listener) => {
        emit = listener
        return () => {}
      },
      () => calls.push('snapshot'),
    )
    const notifyQueryObserver = notifyManager.batchCalls(() =>
      calls.push('query observer'),
    )

    notifyManager.batch(() => {
      notifyQueryObserver()
      emit()
    })
    await vi.advanceTimersByTimeAsync(0)

    scheduled.shift()!()
    expect(calls).toStrictEqual(['query observer', 'snapshot'])
  })
})

describe('notifyManager', () => {
  let core: typeof Core

  beforeEach(async () => {
    // The settings of the notify manager can't be removed again, so every test needs fresh modules
    vi.resetModules()
    core = await import('@tanstack/query-core')
  })

  it('should deliver a combined result before a framework renders the other results', async () => {
    const queryClient = new core.QueryClient()
    const query = {
      queryKey: ['shared'],
      queryFn: () => 'data',
      enabled: false,
    }
    const calls: Array<string> = []

    new core.QueryObserver(queryClient, query).listen(() => {
      calls.push('query')
      // React renders in a microtask as well. If the combined result came after it, the page would
      // show new and old data of the same query at once.
      queueMicrotask(() => calls.push('render'))
    })
    new core.QueriesObserver(queryClient, [query], {
      combine: ([result]) => result?.data,
    }).listen(() => calls.push('combined'))
    queryClient.setQueryData(['shared'], 'data')
    await sleep(0)

    expect(calls).toStrictEqual(['query', 'combined', 'render'])
  })

  it.each([
    { setup: 'the default scheduler', configure: () => {} },
    {
      setup: 'a custom scheduler',
      configure: () =>
        core.notifyManager.setScheduler((callback) => setTimeout(callback, 0)),
    },
    {
      setup: 'a batch function',
      configure: () =>
        core.notifyManager.setBatchNotifyFunction((callback) => callback()),
    },
  ])(
    'should notify every request on a server in its own async context with $setup',
    async ({ configure }) => {
      core.environmentManager.setIsServer(() => true)
      configure()
      const user = new AsyncLocalStorage<string>()
      const combineUsers: Record<string, string | undefined> = {}
      const listenerUsers: Record<string, string | undefined> = {}
      // Both requests wait for the same promise, so they get their data in the same tick
      const { promise, resolve } = Promise.withResolvers<string>()

      for (const name of ['Ann', 'Bob']) {
        user.run(name, () => {
          const queryClient = new core.QueryClient()
          const observer = new core.QueriesObserver(
            queryClient,
            [{ queryKey: ['shared'], queryFn: () => promise }],
            {
              combine: ([result]) => {
                if (result?.data) {
                  combineUsers[name] = user.getStore()
                }
                return result
              },
            },
          )
          observer.subscribe(() => {})
          queryClient.getQueryCache().subscribe(
            core.notifyManager.batchCalls(() => {
              listenerUsers[name] = user.getStore()
            }),
          )
        })
      }
      resolve('data')
      await sleep(10)

      expect(combineUsers).toStrictEqual({ Ann: 'Ann', Bob: 'Bob' })
      expect(listenerUsers).toStrictEqual({ Ann: 'Ann', Bob: 'Bob' })
    },
  )
})
