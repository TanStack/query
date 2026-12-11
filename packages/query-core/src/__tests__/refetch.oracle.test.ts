/**
 * This oracle checks when refetchQueries starts a request and which response
 * reaches QueryObserver.
 *
 * ```ts
 * client.refetchQueries({ queryKey }) // replaces a pending request when data is cached
 * client.refetchQueries({ queryKey }) // keeps the pending request when there is no data
 * client.refetchQueries({ queryKey }, { cancelRefetch: false }) // keeps the pending request
 * client.refetchQueries({ queryKey }) // skips cached data with a static observer
 * ```
 *
 * For every replacement, only the replacement may publish new data. For every
 * reuse, the original request runs once, receives no abort, and supplies the
 * observer's data. Query.fetch documents the condition for replacing a request.
 *
 * The models predict the request count and visible data from the refetch
 * options and response order. The histories use one observed key and
 * successful responses, so they do not model retries or errors.
 */
import { differs, oracleProperty, pass } from '@tanstack/oracles'
import { sleep } from '@tanstack/query-test-utils'
import { QueryClient, QueryObserver } from '..'

const law = 'a replaced refetch cannot publish data'
const reuseLaw = 'a reused refetch keeps the original request'
const staticLaw = 'a static observer blocks a shared client refetch'
const cached = 'cached data'
const original = 'original response'
const replacement = 'replacement response'

oracleProperty({
  id: 'query.refetch-static-observer',
  law: {
    statement:
      'For every matching query with cached data and at least one mounted static observer, refetchQueries skips the query, even when another observer uses a numeric staleTime.',
    authority:
      'QueryClient.refetchQueries JSDoc and maintainer decision by TkDodo on Dec 10, 2026.',
    limits: 'One cached query with two enabled observers.',
  },
  owns: [
    'src/queryClient.ts#QueryClient.refetchQueries',
    'src/query.ts#Query.isStatic',
  ],
  histories: {
    enumerated: [
      [0, 0],
      ['static', 0],
      [0, 'static'],
      ['static', 'static'],
    ] satisfies Array<Array<0 | 'static'>>,
  },
  label: (staleTimes) => staleTimes.join(', '),
  model: (staleTimes) => {
    const skips = staleTimes.includes('static')
    return { requests: skips ? 0 : 1, data: skips ? cached : replacement }
  },
  driver: async (staleTimes, observe) => {
    const client = new QueryClient()
    const queryKey = ['refetch-static']
    let requests = 0
    const queryFn = () => {
      requests++
      return replacement
    }
    client.setQueryData(queryKey, cached)
    const unsubscribe = staleTimes.map((staleTime) =>
      new QueryObserver(client, {
        queryKey,
        queryFn,
        staleTime,
        refetchOnMount: false,
      }).subscribe(() => {}),
    )
    try {
      await client.refetchQueries({ queryKey })
      observe('after refetch', {
        requests,
        data: client.getQueryData(queryKey),
      })
    } finally {
      unsubscribe.forEach((stop) => stop())
      client.clear()
    }
  },
  check: (_history, trace, expected) =>
    differs('after refetch', staticLaw, trace, [
      { checkpoint: 'after refetch', value: expected },
    ]) ?? pass,
  calibrations: [
    {
      name: 'rejects a refetch when only one observer is static',
      history: { enumerated: 'static, 0' },
      law: staticLaw,
      corrupt: () => [
        {
          checkpoint: 'after refetch',
          value: { requests: 1, data: replacement },
        },
      ],
    },
  ],
})

function pendingResponse(data: string) {
  let finish!: () => void
  const promise = new Promise<string>((resolve) => {
    finish = () => resolve(data)
  })
  return { promise, finish }
}

oracleProperty({
  id: 'query.refetch-replacement',
  law: {
    statement:
      'When a refetch replaces a pending request, the observer keeps the cached value until the replacement finishes. Only the replacement can publish a new value.',
    authority:
      'QueryClient.refetchQueries and its default cancelRefetch option.',
    limits: 'One observed key with cached data and two successful responses.',
  },
  owns: [
    'src/queryClient.ts#QueryClient.refetchQueries',
    'src/query.ts#Query.fetch',
  ],
  histories: { enumerated: [true, false] },
  label: (originalFinishesFirst) =>
    originalFinishesFirst
      ? 'original finishes first'
      : 'replacement finishes first',
  model: (originalFinishesFirst) => [
    { checkpoint: 'requests started', value: 2 },
    {
      checkpoint: 'first response',
      value: originalFinishesFirst ? cached : replacement,
    },
    { checkpoint: 'second response', value: replacement },
    { checkpoint: 'published data', value: [replacement] },
  ],
  driver: async (originalFinishesFirst, observe) => {
    const client = new QueryClient()
    const queryKey = ['refetch-replacement']
    const originalRequest = pendingResponse(original)
    const replacementRequest = pendingResponse(replacement)
    let requestsStarted = 0
    const observer = new QueryObserver(client, {
      queryKey,
      // The original request can still return a response after cancellation.
      queryFn: () => {
        requestsStarted++
        return requestsStarted === 1
          ? originalRequest.promise
          : replacementRequest.promise
      },
      initialData: cached,
      refetchOnMount: false,
      notifyOnChangeProps: ['data'],
    })
    const publications: Array<string | undefined> = []
    const unsubscribe = observer.subscribe(({ data }) =>
      publications.push(data),
    )

    try {
      const filters = { queryKey, exact: true }
      const originalRefetch = client.refetchQueries(filters)
      const replacementRefetch = client.refetchQueries(filters)
      observe('requests started', requestsStarted)

      const [first, second] = originalFinishesFirst
        ? [originalRequest, replacementRequest]
        : [replacementRequest, originalRequest]
      first.finish()
      await sleep(0)
      observe('first response', observer.getCurrentResult().data)

      second.finish()
      await Promise.all([originalRefetch, replacementRefetch])
      await sleep(0)
      observe('second response', observer.getCurrentResult().data)
      observe('published data', publications)
    } finally {
      unsubscribe()
      client.clear()
    }
  },
  check: (_history, trace, expected) =>
    differs('refetch trace', law, trace, expected) ?? pass,
  calibrations: [
    {
      name: 'rejects a brief publication of the original response',
      history: { enumerated: 'original finishes first' },
      law,
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === 'published data'
            ? { ...observation, value: [original, replacement] }
            : observation,
        ),
    },
  ],
})

oracleProperty({
  id: 'query.refetch-reuse',
  law: {
    statement:
      'For every in-flight query without cached data or refetched with cancelRefetch false, the original request stays active and supplies the observer data.',
    authority: 'Query.fetch and QueryClient.refetchQueries JSDoc.',
    limits: 'One observed key and a successful response.',
  },
  owns: [
    'src/queryClient.ts#QueryClient.refetchQueries',
    'src/query.ts#Query.fetch',
  ],
  histories: {
    enumerated: [
      { initialData: undefined, cancelRefetch: undefined },
      { initialData: undefined, cancelRefetch: true },
      { initialData: undefined, cancelRefetch: false },
      { initialData: cached, cancelRefetch: false },
    ],
  },
  label: ({ initialData, cancelRefetch }) =>
    `${initialData ?? 'no cached data'}, cancelRefetch: ${cancelRefetch ?? 'default'}`,
  // Every history permits just the original request to supply data.
  model: () => [
    { checkpoint: 'requests started', value: [1, 1] },
    { checkpoint: 'abort signals', value: [false, false] },
    { checkpoint: 'settled data', value: original },
    { checkpoint: 'published data', value: [original] },
  ],
  driver: async ({ initialData, cancelRefetch }, observe) => {
    const client = new QueryClient()
    const queryKey = ['refetch-reuse']
    const originalRequest = pendingResponse(original)
    const replacementRequest = pendingResponse(replacement)
    const signals: Array<AbortSignal> = []
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: ({ signal }) => {
        signals.push(signal)
        return signals.length === 1
          ? originalRequest.promise
          : replacementRequest.promise
      },
      initialData,
      refetchOnMount: false,
      notifyOnChangeProps: ['data'],
    })
    const publications: Array<string | undefined> = []
    const unsubscribe = observer.subscribe(({ data }) =>
      publications.push(data),
    )

    try {
      const filters = { queryKey, exact: true }
      const first = client.refetchQueries(filters)
      const startsBeforeRefetch = signals.length
      const second = client.refetchQueries(
        filters,
        cancelRefetch === undefined ? undefined : { cancelRefetch },
      )
      const abortedBeforeResponse = signals[0]?.aborted

      originalRequest.finish()
      // Settle an unexpected replacement too, so the trace can show the error.
      replacementRequest.finish()
      await Promise.all([first, second])

      observe('requests started', [startsBeforeRefetch, signals.length])
      observe('abort signals', [abortedBeforeResponse, signals[0]?.aborted])
      observe('settled data', observer.getCurrentResult().data)
      observe('published data', publications)
    } finally {
      unsubscribe()
      client.clear()
    }
  },
  check: (_history, trace, expected) =>
    differs('refetch reuse trace', reuseLaw, trace, expected) ?? pass,
  calibrations: [
    {
      name: 'rejects a second request for a query without data',
      history: { enumerated: 0 },
      law: reuseLaw,
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === 'requests started'
            ? { ...observation, value: [1, 2] }
            : observation,
        ),
    },
  ],
})
