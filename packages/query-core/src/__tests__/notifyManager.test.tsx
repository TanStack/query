import {
  defaultScheduler,
  notifyManager,
  subscribeToSnapshot,
} from '@tanstack/query-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
    expect(scheduled).toHaveLength(1)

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
    expect(scheduled).toHaveLength(1)

    scheduled.shift()!()
    expect(calls).toStrictEqual(['query observer', 'snapshot'])
  })
})
