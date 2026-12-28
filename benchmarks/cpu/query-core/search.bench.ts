import {
  QueryClient,
  QueryObserver,
  keepPreviousData,
} from '@tanstack/query-core'
import { expect } from 'vitest'
import { benchmark, flushMicrotasks } from '../../harness'

const words = [
  'background',
  'collection',
  'dependency',
  'experiment',
  'invalidate',
  'middleware',
  'navigation',
  'structural',
]

// The user types into a search field. Every character is a new query key while
// the last request still runs, and the component keeps showing the previous
// result. More work to give a mounted observer new options shows up here.
benchmark('type 8 words of 10 characters into a search field', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  let requests = 0
  let respond: ((result: string) => void) | undefined
  const createOptions = (term: string) => ({
    queryKey: ['issues', 'search', { term }],
    queryFn: () => {
      requests++
      return new Promise<string>((resolve) => {
        respond = resolve
      })
    },
    placeholderData: keepPreviousData,
  })
  const observer = new QueryObserver(client, createOptions(''))
  const unsubscribe = observer.subscribe(() => {})
  const results: Array<string | undefined> = []

  return {
    async run() {
      for (const word of words) {
        for (let length = 1; length <= word.length; length++) {
          observer.setOptions(createOptions(word.slice(0, length)))
          await flushMicrotasks()
        }
        results.push(observer.getCurrentResult().data)
        respond?.(`Issues with ${word}`)
        await flushMicrotasks()
        results.push(observer.getCurrentResult().data)
      }
    },
    verify() {
      // One for the empty field and one per character
      expect(requests).toBe(81)
      expect(results).toEqual(
        words.flatMap((word, index) => [
          index ? `Issues with ${words[index - 1]}` : undefined,
          `Issues with ${word}`,
        ]),
      )
    },
    cleanup: unsubscribe,
  }
})
