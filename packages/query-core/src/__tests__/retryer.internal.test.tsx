import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusManager } from '../focusManager'
import { onlineManager } from '../onlineManager'
import { CancelledError, createRetryer } from '../retryer'
import { noop } from '../utils'
import type { RetryOptions } from '../retryer'

function setup<TData>(
  options: RetryOptions<Error>,
  fn: () => TData | Promise<TData>,
) {
  const onFail = vi.fn<(failureCount: number, error: Error) => void>()
  const onPause = vi.fn<(isPaused: boolean) => void>()
  const retryer = createRetryer(options, fn, onFail, onPause, () => true)
  return { retryer, onFail, onPause }
}

describe('createRetryer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    onlineManager.setOnline(true)
    focusManager.setFocused(undefined)
  })

  afterEach(() => {
    onlineManager.setOnline(true)
    focusManager.setFocused(undefined)
    vi.useRealTimers()
  })

  it.each([
    {
      condition: 'offline',
      setUnavailable: () => onlineManager.setOnline(false),
    },
    {
      condition: 'unfocused',
      setUnavailable: () => focusManager.setFocused(false),
    },
  ])(
    'should not pause a cancelled retry after its delay expires ($condition)',
    async ({ setUnavailable }) => {
      const fn = vi
        .fn<() => Promise<never>>()
        .mockRejectedValue(new Error('synthetic failure'))
      const { retryer, onPause } = setup({ retry: 1, retryDelay: 100 }, fn)
      const promise = retryer.start()
      await vi.advanceTimersByTimeAsync(0)
      retryer.cancelled = new CancelledError()
      retryer.cancel()
      await expect(promise).rejects.toBeInstanceOf(CancelledError)
      setUnavailable()
      await vi.advanceTimersByTimeAsync(100)
      expect(onPause).not.toHaveBeenCalled()
      expect(fn).toHaveBeenCalledTimes(1)
    },
  )

  it('should resolve with the result of fn', async () => {
    const fn = vi.fn<() => Promise<string>>().mockResolvedValue('success')
    const { retryer } = setup({}, fn)

    await expect(retryer.start()).resolves.toBe('success')
    expect(retryer.promise).toBe(retryer.start())
  })

  it('should reject after exhausting the retry limit and report each failure', async () => {
    const error = new Error('failed')
    const fn = vi.fn<() => Promise<never>>().mockRejectedValue(error)
    const { retryer, onFail } = setup({ retry: 2 }, fn)

    const promise = retryer.start()
    promise.catch(noop)
    await vi.advanceTimersByTimeAsync(10000)
    await expect(promise).rejects.toBe(error)
    expect(fn).toHaveBeenCalledTimes(3)
    expect(onFail.mock.calls).toStrictEqual([
      [1, error],
      [2, error],
    ])
  })

  it('should retry a synchronous throw and resolve once fn succeeds', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValue('success')
      .mockImplementationOnce(() => {
        throw new Error('sync throw')
      })
    const { retryer } = setup({ retry: 1 }, fn)

    const promise = retryer.start()
    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('should use 80% to 100% of the default backoff delay, including at the cap', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    for (const value of [0, 0.99999, 0.5, 0.5, 0.5, 0.99999]) {
      random.mockReturnValueOnce(value)
    }

    try {
      const delays: Array<number> = []
      let lastAttemptTime = Date.now()
      const { retryer } = setup({ retry: 7 }, () => {
        const now = Date.now()
        delays.push(now - lastAttemptTime)
        lastAttemptTime = now
        throw new Error('failed')
      })

      const promise = retryer.start()
      promise.catch(noop)
      await vi.advanceTimersByTimeAsync(100000)
      await expect(promise).rejects.toThrow('failed')
      expect(delays).toStrictEqual([
        0, 1000, 1600, 3600, 7200, 14400, 24000, 30000,
      ])
    } finally {
      random.mockRestore()
    }
  })

  it('should reject with the error passed to cancel', async () => {
    const error = new CancelledError({ revert: true, silent: true })
    const { retryer } = setup({}, () => new Promise(() => {}))

    const promise = retryer.start()
    retryer.cancelled = error
    retryer.cancel()

    await expect(promise).rejects.toBe(error)
    expect(error).toMatchObject({ revert: true, silent: true })
  })

  it('should ignore cancel after the retryer resolved', async () => {
    const { retryer } = setup({}, () => Promise.resolve('success'))

    const promise = retryer.start()
    await vi.advanceTimersByTimeAsync(0)
    retryer.cancelled = new CancelledError()
    retryer.cancel()
    await expect(promise).resolves.toBe('success')
  })

  it('should reject the pending retry instead of re-running when cancelled is null', async () => {
    const error = new Error('failed')
    const fn = vi.fn<() => Promise<never>>().mockRejectedValue(error)
    const { retryer } = setup({ retry: 1 }, fn)

    const promise = retryer.start()
    promise.catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(1)

    retryer.cancelled = null
    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).rejects.toBe(error)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('should resume retrying when cancelled is undefined again before the retry', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValue('success')
      .mockRejectedValueOnce(new Error('failed'))
    const { retryer } = setup({ retry: 1 }, fn)

    const promise = retryer.start()
    await vi.advanceTimersByTimeAsync(0)
    retryer.cancelled = null
    retryer.cancelled = undefined
    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('should pause when offline during a retry and continue when back online', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValue('success')
      .mockRejectedValueOnce(new Error('failed'))
    const { retryer, onPause } = setup({ retry: 1 }, fn)

    const promise = retryer.start()
    onlineManager.setOnline(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(onPause.mock.calls).toStrictEqual([[true]])
    expect(fn).toHaveBeenCalledTimes(1)

    // Still offline
    void retryer.continue()
    expect(onPause.mock.calls).toStrictEqual([[true]])

    onlineManager.setOnline(true)
    void retryer.continue()
    await vi.advanceTimersByTimeAsync(0)
    expect(onPause.mock.calls).toStrictEqual([[true], [false]])
    await expect(promise).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('should not start another attempt when continued while it is not paused', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValue('success')
      .mockRejectedValueOnce(new Error('failed'))
    const { retryer } = setup({ retry: 1 }, fn)

    void retryer.continue()
    expect(fn).not.toHaveBeenCalled()

    const promise = retryer.start()
    void retryer.continue()
    await vi.advanceTimersByTimeAsync(0)
    void retryer.continue()
    expect(fn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('should run even when offline with networkMode "always"', async () => {
    onlineManager.setOnline(false)
    const fn = vi.fn<() => Promise<string>>().mockResolvedValue('success')
    const { retryer } = setup({ networkMode: 'always' }, fn)

    await expect(retryer.start()).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('should start offline with networkMode "offlineFirst" but pause when the retry stays offline', async () => {
    onlineManager.setOnline(false)
    const fn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValue('success')
      .mockRejectedValueOnce(new Error('failed'))
    const { retryer, onPause } = setup(
      { retry: 1, networkMode: 'offlineFirst' },
      fn,
    )

    void retryer.start()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(onPause.mock.calls).toStrictEqual([[true]])
  })

  it('should reflect network availability in canStart', () => {
    onlineManager.setOnline(false)
    const { retryer: onlineRetryer } = setup({ networkMode: 'online' }, vi.fn())
    expect(onlineRetryer.canStart()).toBe(false)

    const { retryer: offlineFirstRetryer } = setup(
      { networkMode: 'offlineFirst' },
      vi.fn(),
    )
    expect(offlineFirstRetryer.canStart()).toBe(true)

    onlineManager.setOnline(true)
    expect(onlineRetryer.canStart()).toBe(true)
  })

  it('should run once when a listener brings the client back online while it pauses', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValue('success')
    const { retryer, onPause } = setup({ retry: 1, retryDelay: 10 }, fn)
    onPause.mockImplementation((isPaused) => {
      if (isPaused) {
        onlineManager.setOnline(true)
        void retryer.continue()
      }
    })

    const promise = retryer.start()
    await vi.advanceTimersByTimeAsync(0)
    onlineManager.setOnline(false)
    await vi.advanceTimersByTimeAsync(10)

    await expect(promise).resolves.toBe('success')
    expect(fn).toHaveBeenCalledTimes(2)
    expect(onPause.mock.calls).toStrictEqual([[true], [false]])
  })

  it('should use the defaults when retry and retryDelay are null', async () => {
    const fn = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error('synthetic failure'))
    const { retryer } = setup(
      { retry: null, retryDelay: null } as unknown as RetryOptions<Error>,
      fn,
    )
    const promise = retryer.start()
    promise.catch(noop)

    await vi.advanceTimersByTimeAsync(100)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(4)
    await expect(promise).rejects.toThrow('synthetic failure')
  })
})
