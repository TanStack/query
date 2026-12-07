import { differs, oracleProperty, pass } from '@tanstack/oracles'
import { sleep } from '@tanstack/query-test-utils'
import { QueryClient, QueryObserver } from '..'

const law = 'a replaced refetch cannot publish data'
const cached = 'cached data'
const original = 'original response'
const replacement = 'replacement response'

function pendingResponse(data: string) {
  let finish!: () => void
  const promise = new Promise<string>((resolve) => {
    finish = () => resolve(data)
  })
  return { promise, finish }
}

// oxlint-disable-next-line vitest/require-hook -- oracleProperty registers Vitest tests.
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
