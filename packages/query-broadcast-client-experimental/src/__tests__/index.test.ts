import { broadcastQueryClient } from '@tanstack/query-broadcast-client-experimental'
import { QueryClient } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BroadcastErrorEvent } from '@tanstack/query-broadcast-client-experimental'
import type { QueryCache } from '@tanstack/query-core'
import type { BroadcastChannel } from 'broadcast-channel'

const mockPostMessage = vi
  .fn<BroadcastChannel['postMessage']>()
  .mockResolvedValue(undefined)
const mockClose = vi.fn<BroadcastChannel['close']>()
let lastCreatedChannel: { onmessage: ((action: any) => void) | null }

vi.mock(import('broadcast-channel'), async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    BroadcastChannel: class MockBroadcastChannel {
      readonly id = 0
      readonly name: string
      readonly options = {}
      readonly type = 'simulate'
      readonly isClosed = false
      onmessage = null
      postMessage = mockPostMessage
      close = mockClose
      addEventListener = vi.fn<BroadcastChannel['addEventListener']>()
      removeEventListener = vi.fn<BroadcastChannel['removeEventListener']>()
      constructor(name: string) {
        this.name = name
        lastCreatedChannel = this
      }
    },
  }
})

describe('broadcastQueryClient', () => {
  let queryClient: QueryClient
  let queryCache: QueryCache

  beforeEach(() => {
    queryClient = new QueryClient()
    queryCache = queryClient.getQueryCache()
    mockPostMessage.mockResolvedValue(undefined)
    mockClose.mockReset()
  })

  it('should subscribe to the query cache', () => {
    broadcastQueryClient({
      queryClient,
      broadcastChannel: 'test_channel',
    })
    expect(queryCache.hasListeners()).toBe(true)
  })

  it('should not have any listeners after cleanup', () => {
    const unsubscribe = broadcastQueryClient({
      queryClient,
      broadcastChannel: 'test_channel',
    })
    unsubscribe()
    expect(queryCache.hasListeners()).toBe(false)
  })

  it('should close the channel after cleanup', () => {
    const unsubscribe = broadcastQueryClient({
      queryClient,
      broadcastChannel: 'test_channel',
    })
    expect(mockClose).not.toHaveBeenCalled()

    unsubscribe()
    expect(mockClose).toHaveBeenCalledTimes(1)
  })

  describe('incoming message handling', () => {
    it('should keep broadcasting local changes after applying an incoming message throws', () => {
      const remoteKey = createKey()
      const localKey = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      // Simulate some other part of the app (e.g. another cache subscriber)
      // throwing synchronously while an incoming cross-tab message is being
      // applied locally.
      const explodingUnsubscribe = queryCache.subscribe(() => {
        throw new Error('boom from an unrelated cache listener')
      })

      expect(() => {
        lastCreatedChannel.onmessage?.({
          type: 'added',
          queryHash: JSON.stringify(remoteKey),
          queryKey: remoteKey,
          state: { data: 1 },
        })
      }).toThrow('boom')

      explodingUnsubscribe()
      mockPostMessage.mockClear()

      // A later local change must still be broadcast to other tabs, instead
      // of being silently swallowed because the transaction flag got stuck.
      queryClient.setQueryData(localKey, { value: 1 })
      expect(mockPostMessage).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: localKey }),
      )
    })

    it('should keep broadcasting local changes after query.setState throws for an existing query', () => {
      const existingKey = createKey()
      const localKey = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      // Populate the cache with an existing query so the incoming message
      // below is applied via `query.setState` rather than `queryCache.build`.
      queryClient.setQueryData(existingKey, { value: 0 })
      const existingQuery = queryCache.find({ queryKey: existingKey })!

      const explodingUnsubscribe = queryCache.subscribe(() => {
        throw new Error('boom from an unrelated cache listener')
      })

      expect(() => {
        lastCreatedChannel.onmessage?.({
          type: 'updated',
          queryHash: existingQuery.queryHash,
          queryKey: existingKey,
          state: { data: 2 },
        })
      }).toThrow('boom')

      explodingUnsubscribe()
      mockPostMessage.mockClear()

      queryClient.setQueryData(localKey, { value: 1 })
      expect(mockPostMessage).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: localKey }),
      )
    })

    it('should not overwrite an existing query with data when an "added" message arrives for it', () => {
      const existingKey = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      // A query that already resolved in this tab (e.g. it fetched before
      // another tab mounted the same key).
      queryClient.setQueryData(existingKey, { value: 'resolved' })
      const existingQuery = queryCache.find({ queryKey: existingKey })!

      // Another tab just mounted the same key for the first time, so its
      // `build()` broadcasts an `added` message with a pending state and
      // no data.
      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: existingQuery.queryHash,
        queryKey: existingKey,
        state: { status: 'pending', data: undefined },
      })
      expect(queryClient.getQueryData(existingKey)).toStrictEqual({
        value: 'resolved',
      })
      expect(queryClient.getQueryState(existingKey)?.status).toBe('success')
    })

    it('should accept newer incoming data for an errored query without data', () => {
      const key = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      const q = queryCache.build(queryClient, { queryKey: key })
      q.setState({
        status: 'error',
        error: new Error('request failed'),
        errorUpdatedAt: 100,
        fetchStatus: 'idle',
      })

      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: q.queryHash,
        queryKey: key,
        state: {
          status: 'success',
          data: { value: 'from other tab' },
          dataUpdatedAt: 200,
          error: null,
        },
      })

      expect(q.state.status).toBe('success')
      expect(q.state.data).toStrictEqual({ value: 'from other tab' })
    })

    it('should preserve cached data in a pending query', () => {
      const key = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      queryClient.setQueryData(key, { value: 'cached' })
      const q = queryCache.find({ queryKey: key })!
      q.setState({ status: 'pending' })

      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: q.queryHash,
        queryKey: key,
        state: { status: 'pending', data: undefined },
      })

      expect(q.state.data).toStrictEqual({ value: 'cached' })
    })

    it('should not overwrite a newer error with older incoming data', () => {
      const key = createKey()
      const err = new Error('request failed')

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      const q = queryCache.build(queryClient, { queryKey: key })
      q.setState({
        status: 'error',
        error: err,
        errorUpdatedAt: 200,
        fetchStatus: 'idle',
      })

      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: q.queryHash,
        queryKey: key,
        state: {
          status: 'success',
          data: { value: 'old data' },
          dataUpdatedAt: 100,
          error: null,
        },
      })

      expect(q.state.status).toBe('error')
      expect(q.state.error).toBe(err)
      expect(q.state.data).toBeUndefined()
    })

    it('should preserve an error when an added message has no data', () => {
      const key = createKey()
      const err = new Error('request failed')

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      const q = queryCache.build(queryClient, { queryKey: key })
      q.setState({ status: 'error', error: err, fetchStatus: 'idle' })

      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: q.queryHash,
        queryKey: key,
        state: { status: 'pending', data: undefined, error: null },
      })

      expect(q.state.status).toBe('error')
      expect(q.state.error).toBe(err)
    })

    it('should reuse a local request when another tab updates its data', async () => {
      const queryKey = createKey()
      const queryFn = vi
        .fn<() => Promise<string>>()
        .mockResolvedValue('local data')
      const options = { queryKey, queryFn }
      const remote = new QueryClient()
      remote.setQueryData(queryKey, 'remote data')
      broadcastQueryClient({ queryClient })

      const first = queryClient.query(options)
      lastCreatedChannel.onmessage?.({
        type: 'updated',
        queryHash: JSON.stringify(queryKey),
        queryKey,
        state: remote.getQueryState(queryKey),
      })
      expect(queryClient.getQueryData(queryKey)).toBe('remote data')
      const second = queryClient.query(options)

      await Promise.all([first, second])
      expect(queryFn).toHaveBeenCalledTimes(1)
    })

    it('should not count a remote request as a local fetch', async () => {
      const queryKey = createKey()
      const remote = new QueryClient()
      broadcastQueryClient({ queryClient: remote })
      const request = remote.query({
        queryKey,
        queryFn: () => Promise.reject(new Error('offline')),
      })
      remote.setQueryData(queryKey, 'optimistic data')
      const update = mockPostMessage.mock.calls.at(-1)?.[0]
      await expect(request).rejects.toThrow('offline')

      broadcastQueryClient({ queryClient })
      lastCreatedChannel.onmessage?.(update)

      expect(queryClient.getQueryData(queryKey)).toBe('optimistic data')
      expect(queryClient.isFetching()).toBe(0)
    })

    it('should reuse an in-flight request when another tab adds the same query', async () => {
      const queryKey = createKey()
      const queryFn = vi
        .fn<() => Promise<string>>()
        .mockResolvedValue('local data')
      const options = { queryKey, queryFn }

      broadcastQueryClient({ queryClient })

      // A newly mounted query in the other tab starts with this idle state.
      const { queryHash, state } = queryCache.build(queryClient, { queryKey })
      const first = queryClient.query(options)
      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash,
        queryKey,
        state,
      })
      const second = queryClient.query(options)

      await Promise.all([first, second])
      expect(queryFn).toHaveBeenCalledTimes(1)
    })

    it('should adopt an "added" message\'s state for an existing query that has no data yet', () => {
      const existingKey = createKey()

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      // This tab has already built the query (e.g. an observer mounted it)
      // but hasn't fetched it yet.
      const existingQuery = queryCache.build(queryClient, {
        queryKey: existingKey,
      })

      // Another tab already had this key resolved (e.g. via `initialData`)
      // when it mounted, so its `added` message carries real data.
      lastCreatedChannel.onmessage?.({
        type: 'added',
        queryHash: existingQuery.queryHash,
        queryKey: existingKey,
        state: { status: 'success', data: { value: 'from other tab' } },
      })
      expect(queryClient.getQueryData(existingKey)).toStrictEqual({
        value: 'from other tab',
      })
    })
  })

  describe('postMessage error handling', () => {
    let originalEnv: string | undefined

    beforeEach(() => {
      originalEnv = process.env['NODE_ENV']
    })

    afterEach(() => {
      process.env['NODE_ENV'] = originalEnv
    })

    it('should not cause an unhandled rejection when onBroadcastError itself throws', async () => {
      const key = createKey()
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const unhandledRejections: Array<unknown> = []
      const onUnhandledRejection = (reason: unknown) => {
        unhandledRejections.push(reason)
      }
      process.on('unhandledRejection', onUnhandledRejection)

      try {
        const onBroadcastError = vi.fn<() => never>().mockImplementation(() => {
          throw new Error('boom')
        })

        broadcastQueryClient({
          queryClient,
          broadcastChannel: 'test_channel',
          onBroadcastError,
        })

        queryClient.setQueryData(key, { value: 1 })
        await sleep(0)
        expect(onBroadcastError).toHaveBeenCalledWith(
          cloneError,
          expect.objectContaining<BroadcastErrorEvent>({
            type: 'added',
            queryHash: expect.any(String) as string,
            queryKey: key,
          }),
        )
        expect(unhandledRejections).toHaveLength(0)
      } finally {
        process.off('unhandledRejection', onUnhandledRejection)
      }
    })

    it('should warn in dev when onBroadcastError itself throws', async () => {
      const key = createKey()
      process.env['NODE_ENV'] = 'development'
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      const callbackError = new Error('boom')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {})

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
        onBroadcastError: () => {
          throw callbackError
        },
      })

      queryClient.setQueryData(key, { value: 1 })
      await sleep(0)
      expect(consoleWarnMock).toHaveBeenCalledWith(
        expect.stringContaining('onBroadcastError threw while handling'),
        callbackError,
      )
    })

    it('should not cause an unhandled rejection when async onBroadcastError rejects', async () => {
      const key = createKey()
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const unhandledRejections: Array<unknown> = []
      const onUnhandledRejection = (reason: unknown) => {
        unhandledRejections.push(reason)
      }
      process.on('unhandledRejection', onUnhandledRejection)

      try {
        const onBroadcastError = vi
          .fn<() => Promise<never>>()
          .mockRejectedValueOnce(new Error('async boom'))

        broadcastQueryClient({
          queryClient,
          broadcastChannel: 'test_channel',
          onBroadcastError,
        })

        queryClient.setQueryData(key, { value: 1 })
        await sleep(10)
        expect(onBroadcastError).toHaveBeenCalledWith(
          cloneError,
          expect.objectContaining<BroadcastErrorEvent>({
            type: 'added',
            queryHash: expect.any(String) as string,
            queryKey: key,
          }),
        )
        expect(unhandledRejections).toHaveLength(0)
      } finally {
        process.off('unhandledRejection', onUnhandledRejection)
      }
    })

    it('should warn in dev when async onBroadcastError rejects', async () => {
      const key = createKey()
      process.env['NODE_ENV'] = 'development'
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      const asyncError = new Error('async boom')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {})

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
        onBroadcastError: () => Promise.reject(asyncError),
      })

      queryClient.setQueryData(key, { value: 1 })
      await sleep(10)
      expect(consoleWarnMock).toHaveBeenCalledWith(
        expect.stringContaining('onBroadcastError threw while handling'),
        asyncError,
      )
    })

    it('should call onBroadcastError when postMessage fails', async () => {
      const key = createKey()
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const onBroadcastError =
        vi.fn<
          (error: unknown, event: BroadcastErrorEvent) => void | Promise<void>
        >()
      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
        onBroadcastError,
      })

      queryClient.setQueryData(key, { value: 1 })
      await sleep(0)
      expect(onBroadcastError).toHaveBeenCalledWith(
        cloneError,
        expect.objectContaining<BroadcastErrorEvent>({
          type: 'added',
          queryHash: expect.any(String) as string,
          queryKey: key,
        }),
      )
    })

    it('should warn in dev when postMessage fails and onBroadcastError is not provided', async () => {
      const key = createKey()
      process.env['NODE_ENV'] = 'development'
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {})

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      queryClient.setQueryData(key, { value: 1 })
      await sleep(0)
      expect(consoleWarnMock).toHaveBeenCalledWith(
        expect.stringContaining('cross-tab sync for this query was skipped'),
        cloneError,
      )
    })

    it('should not warn in production when postMessage fails', async () => {
      const key = createKey()
      process.env['NODE_ENV'] = 'production'
      const cloneError = new DOMException('DataCloneError', 'DataCloneError')
      mockPostMessage.mockRejectedValueOnce(cloneError)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {})

      broadcastQueryClient({
        queryClient,
        broadcastChannel: 'test_channel',
      })

      queryClient.setQueryData(key, { value: 1 })
      await sleep(0)
      expect(consoleWarnMock).not.toHaveBeenCalled()
    })
  })
})
