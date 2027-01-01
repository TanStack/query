import {
  QueryClient,
  QueryObserver,
  defaultQueryFn,
  keepPreviousData,
  noop,
} from '@tanstack/query-core'
import { createKey } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('observer data outcome after reset', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
  })

  it('should not restore removed data when select throws for placeholderData after reset', async () => {
    const key = createKey()
    queryClient.setQueryData(key, { label: 'first' })
    const placeholder: { label: string | null } = { label: null }
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => new Promise<{ label: string | null }>(() => {}),
      enabled: false,
      placeholderData: placeholder,
      select: (row) => {
        if (row.label === null) throw new Error('label not ready')
        return row.label
      },
    })
    const unsubscribe = observer.subscribe(() => {})

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'first',
      isPlaceholderData: false,
    })

    await queryClient.resetQueries({ queryKey: key })

    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      data: undefined,
      isPlaceholderData: false,
    })
    unsubscribe()
  })

  it('should drop the last selection when a reset reuses a cached selector error', async () => {
    const key = createKey()
    queryClient.setQueryData(key, { name: 'Alice' })
    const error = new Error('Missing user')
    const select = vi.fn<(user: { name: string } | null) => string>((user) => {
      if (!user) throw error
      return user.name
    })
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
      queryFn: () => null,
      placeholderData: null,
      select,
    })
    const unsubscribe = observer.subscribe(noop)

    await observer.refetch()
    expect(observer.getCurrentResult()).toMatchObject({
      data: 'Alice',
      error,
      isRefetchError: true,
    })

    // The placeholder and the last response are both null.
    await queryClient.resetQueries({ queryKey: key })
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(observer.getCurrentResult()).toMatchObject({
      data: undefined,
      error,
      isLoadingError: true,
    })

    await observer.refetch()
    expect(observer.getCurrentResult().data).toBeUndefined()
    expect(select).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('should have no data when select throws for placeholderData', async () => {
    const key = createKey()
    const error = new Error('label not ready')
    const select = vi.fn<(row: { label: string | null }) => string>((row) => {
      if (row.label === null) throw error
      return row.label
    })
    const options = {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
      placeholderData: { label: null },
      select,
    } as const
    queryClient.setQueryData(key, { label: 'first' })
    const observer = new QueryObserver(queryClient, options)
    const unsubscribe = observer.subscribe(noop)
    try {
      const reader = observer.createResultReader(
        queryClient.defaultQueryOptions({ ...options, queryKey: createKey() }),
      )
      expect(reader.getSnapshot()).toMatchObject({
        status: 'error',
        data: undefined,
        error,
      })
      expect(select).toHaveBeenCalledTimes(2)

      await queryClient.resetQueries({ queryKey: key })

      expect(queryClient.getQueryData(key)).toBeUndefined()
      const callsAfterReset = select.mock.calls.length
      const afterReset = reader.getSnapshot()
      expect(afterReset.error).toBe(error)
      expect(select).toHaveBeenCalledTimes(callsAfterReset)
      expect(afterReset).toMatchObject({
        status: 'error',
        data: undefined,
        isPlaceholderData: false,
      })
    } finally {
      unsubscribe()
    }
  })
})

describe('observer callback errors', () => {
  it('should keep a factory error stable through repeated reads and commit', () => {
    const client = new QueryClient()
    const queryKey = createKey()
    const options = client.defaultQueryOptions<number>({
      queryKey,
      enabled: false,
    })
    const observer = new QueryObserver(client, options)
    const placeholderData = vi.fn<() => never>(() => {
      throw new Error('placeholder failed')
    })
    const reader = observer.createResultReader({ ...options, placeholderData })

    try {
      const result = reader.getSnapshot()
      expect(result).toMatchObject({
        status: 'error',
        error: new Error('placeholder failed'),
        data: undefined,
      })
      expect(reader.getSnapshot()).toBe(result)
      reader.commit()
      expect(observer.getCurrentResult().error).toBe(result.error)
      expect(placeholderData).toHaveBeenCalledExactlyOnceWith(
        undefined,
        undefined,
      )
      expect(client.getQueryState(queryKey)?.status).toBe('pending')

      client.setQueryData(queryKey, 1)
      expect(reader.getSnapshot()).toMatchObject({
        status: 'success',
        error: null,
        data: 1,
      })
    } finally {
      client.clear()
    }
  })

  it('should report a falsy selector error and clear it when select is removed', () => {
    const client = new QueryClient()
    const options = {
      queryKey: createKey(),
      queryFn: defaultQueryFn,
      initialData: 1,
      enabled: false,
    } as const
    const observer = new QueryObserver(client, {
      ...options,
      select: () => {
        throw undefined
      },
    })
    try {
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'error',
        error: undefined,
        data: undefined,
      })
      observer.setOptions(options)
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'success',
        error: null,
        data: 1,
      })
    } finally {
      client.clear()
    }
  })

  it('should recompute a selection when structural sharing changes', () => {
    const client = new QueryClient()
    const options = client.defaultQueryOptions({
      queryKey: createKey(),
      initialData: 1,
      enabled: false,
      select: (value: number) => value * 2,
    })
    const observer = new QueryObserver(client, options)
    const reader = observer.createResultReader({
      ...options,
      structuralSharing: (_previous, value) => Number(value) + 1,
    })

    try {
      expect(observer.getCurrentResult().data).toBe(2)
      const snapshot = reader.getSnapshot()
      expect(snapshot.data).toBe(3)
      expect(reader.getSnapshot()).toBe(snapshot)
      reader.commit()
      expect(observer.getCurrentResult().data).toBe(3)
    } finally {
      client.clear()
    }
  })

  it('should not pass a missing placeholder to a custom structuralSharing function', () => {
    const client = new QueryClient()
    const structuralSharing = vi.fn<
      (oldData: unknown, newData: unknown) => unknown
    >((_oldData, newData) => newData)
    const observer = new QueryObserver(client, {
      queryKey: createKey(),
      queryFn: () => 'data',
      enabled: false,
      placeholderData: keepPreviousData,
      structuralSharing,
    })

    expect(observer.getCurrentResult().status).toBe('pending')
    expect(structuralSharing).not.toHaveBeenCalled()
  })

  it('should reuse the placeholder across readers until the factory changes', () => {
    const client = new QueryClient()
    const placeholderData = vi.fn<() => { value: number }>(() => ({ value: 1 }))
    const options = client.defaultQueryOptions<{ value: number }>({
      queryKey: createKey(),
      enabled: false,
      placeholderData,
      structuralSharing: false,
    })
    const observer = new QueryObserver(client, options)

    try {
      const firstReader = observer.createResultReader(options)
      const first = firstReader.getSnapshot()
      expect(firstReader.getSnapshot()).toBe(first)
      expect(placeholderData).toHaveBeenCalledTimes(1)

      const sameFactory = observer.createResultReader({ ...options })
      expect(sameFactory.getSnapshot()).toBe(first)
      expect(placeholderData).toHaveBeenCalledTimes(1)

      const secondReader = observer.createResultReader({
        ...options,
        placeholderData: () => placeholderData(),
      })
      const second = secondReader.getSnapshot()
      expect(secondReader.getSnapshot()).toBe(second)
      expect(second.data).toStrictEqual(first.data)
      expect(second.data).not.toBe(first.data)
      expect(placeholderData).toHaveBeenCalledTimes(2)
      expect(observer.getCurrentResult()).toBe(first)

      secondReader.commit()
      expect(observer.getCurrentResult().data).toBe(second.data)
      expect(placeholderData).toHaveBeenCalledTimes(2)
    } finally {
      client.clear()
    }
  })
})
