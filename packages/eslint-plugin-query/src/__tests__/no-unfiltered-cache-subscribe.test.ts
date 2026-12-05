import { RuleTester } from '@typescript-eslint/rule-tester'
import { afterAll, describe, expect, it } from 'vitest'
import { plugin } from '../index'
import {
  name,
  rule,
} from '../rules/no-unfiltered-cache-subscribe/no-unfiltered-cache-subscribe.rule'
import { normalizeIndent } from './test-utils'

RuleTester.afterAll = afterAll
RuleTester.describe = describe
RuleTester.it = it

const ruleTester = new RuleTester()

describe('no-unfiltered-cache-subscribe', () => {
  describe('plugin configuration', () => {
    it('registers the rule as warn in recommended and strict configs', () => {
      const ruleKey = `@tanstack/query/${name}` as const

      expect(plugin.rules[name]).toBe(rule)
      expect(plugin.configs.recommended.rules[ruleKey]).toBe('warn')
      expect(plugin.configs.recommendedStrict.rules[ruleKey]).toBe('warn')
      expect(plugin.configs['flat/recommended'][0]?.rules[ruleKey]).toBe('warn')
      expect(plugin.configs['flat/recommended-strict'][0]?.rules[ruleKey]).toBe(
        'warn',
      )
    })
  })

  describe('inline callbacks on getQueryCache() and getMutationCache()', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'filters QueryCache events with if (event.type)',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type !== 'updated') return
              syncState()
            })
          `,
        },
        {
          name: 'filters MutationCache events with if (event.type)',
          code: normalizeIndent`
            queryClient.getMutationCache().subscribe((event) => {
              if (event.type === 'added' || event.type === 'updated') {
                syncMutations()
              }
            })
          `,
        },
        {
          name: 'filters events with switch (event.type)',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'added':
                case 'updated':
                  trackedKeys.add(event.query.queryHash)
                  break
              }
            })
          `,
        },
        {
          name: 'reads event.type with computed string or template key',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event['type'] === 'updated') {
                syncState()
              }
            })

            queryClient.getMutationCache().subscribe((event) => {
              if (event[\`type\`] === 'removed') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'reads event.type via optional chaining or non-null assertion',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event?.type === 'updated') {
                syncState()
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event!.type === 'updated') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'reads destructured type in parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ type, query }) => {
              if (type === 'updated') {
                syncQuery(query)
              }
            })
          `,
        },
        {
          name: 'reads destructured type with alias or default in parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ type: eventType }) => {
              if (eventType === 'updated') {
                syncState()
              }
            })

            queryClient.getMutationCache().subscribe(({ type = 'updated' }) => {
              if (type === 'removed') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'reads destructured type inside callback body',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const { type, query } = event
              if (type === 'updated') {
                syncQuery(query)
              }
            })
          `,
        },
        {
          name: 'aliases event variable before checking type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const cacheEvent = event
              if (cacheEvent.type === 'updated') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'narrows event with in operator or action/observer properties',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if ('action' in event) {
                handleUpdate(event.query, event.action)
              }
            })

            queryClient.getMutationCache().subscribe((event) => {
              if ('observer' in event) {
                trackObserver(event.observer)
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event.action?.type === 'success') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'accesses a dynamic property on event',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event[fieldName] === 'updated') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'delegates event to an external or imported handler/predicate',
          code: normalizeIndent`
            import { handleCacheEvent, isRelevantEvent } from './cache-handlers'

            queryClient.getQueryCache().subscribe((event) => {
              handleCacheEvent(event)
            })

            queryClient.getMutationCache().subscribe((event) => {
              if (isRelevantEvent(event)) {
                syncState()
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              console.log(event)
            })
          `,
        },
        {
          name: 'delegates event to a local handler that accepts parameters',
          code: normalizeIndent`
            function isUpdateEvent(event: { type: string }) {
              return event.type === 'updated'
            }

            queryClient.getQueryCache().subscribe((event) => {
              if (isUpdateEvent(event)) {
                syncState()
              }
            })
          `,
        },
        {
          name: 'captures whole event via rest parameter, destructuring rest, or assignment',
          code: normalizeIndent`
            const recorded: Array<unknown> = []
            let lastEvent: unknown = null

            queryClient.getQueryCache().subscribe((...args) => {
              handleCacheEvent(...args)
            })

            queryClient.getQueryCache().subscribe(({ query, ...rest }) => {
              if (rest.type === 'updated') {
                syncQuery(query)
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              recorded.push(event)
            })

            queryClient.getMutationCache().subscribe((event) => {
              lastEvent = event
            })
          `,
        },
        {
          name: 'reads event.type inside a nested closure',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              queueMicrotask(() => {
                if (event.type === 'updated') {
                  syncState()
                }
              })
            })
          `,
        },
        {
          name: 'uses arguments object in a traditional function expression',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(function () {
              handleCacheEvent(arguments[0])
            })
          `,
        },
        {
          name: 'skips TypeScript this parameter when inspecting event parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(function (
              this: { refresh: () => void },
              event: { type: string },
            ) {
              if (event.type === 'updated') {
                this.refresh()
              }
            })
          `,
        },
        {
          name: 'ignores subscribe calls with no arguments or spread arguments',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe()
            queryClient.getQueryCache().subscribe(...args)
          `,
        },
      ],
      invalid: [
        {
          name: '0-parameter arrow callback on getQueryCache()',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(() => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: '0-parameter arrow callback on getMutationCache()',
          code: normalizeIndent`
            queryClient.getMutationCache().subscribe(() => {
              syncMutations()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: '0-parameter function expression callback',
          code: normalizeIndent`
            this.queryClient.getQueryCache().subscribe(function () {
              this.refresh()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'function expression with only a TypeScript this parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(function (this: { refresh: () => void }) {
              this.refresh()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'unused event parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((_event) => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'event parameter used only in a TypeScript type annotation',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              type EventType = typeof event
              const value: EventType | null = null
              syncState(value)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'unused rest parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((..._args) => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'empty object destructuring parameter',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({}) => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'ignores destructured type without reading it',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ type: _type }) => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'discards type before rest destructuring',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ type: _type, ...rest }) => {
              handleRest(rest)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'only reads event.query without checking event.type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.query.queryKey[0] === 'todos') {
                syncTodos(event.query.state.data)
              }
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'only uses destructured query without type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ query }) => {
              if (query.state.status === 'success') {
                syncTodos(query.state.data)
              }
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'only reads event.mutation without checking event.type',
          code: normalizeIndent`
            queryClient.getMutationCache().subscribe((event) => {
              if (event.mutation?.state.status === 'error') {
                reportError(event.mutation.state.error)
              }
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'only reads destructured query inside callback body',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const { query } = event
              syncTodos(query.state.data)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'aliases event and only reads alias.query',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const cacheEvent = event
              syncTodos(cacheEvent.query)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'truthiness, negation, or void check on event without discriminating',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (!event) return
              syncState()
            })

            queryClient.getQueryCache().subscribe((event) => {
              void event
              syncState()
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event) {
                syncState()
              }
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'shadows outer event parameter in inner callback',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const helper = (event: { type: string }) => event.type
              syncState(helper)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes event to a local 0-parameter function',
          code: normalizeIndent`
            const refresh = () => {
              setCount((c) => c + 1)
            }

            queryClient.getQueryCache().subscribe((event) => {
              refresh(event)
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes event to a local 0-parameter useCallback wrapper',
          code: normalizeIndent`
            import { useCallback } from 'react'

            function Component() {
              const refresh = useCallback(() => {
                setCount((c) => c + 1)
              }, [])

              queryClient.getQueryCache().subscribe((event) => {
                refresh(event)
              })
            }
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'optional chaining and TypeScript assertion on cache getter',
          code: normalizeIndent`
            queryClient?.getQueryCache()?.subscribe(() => {
              syncState()
            })

            ;(queryClient.getMutationCache() as MutationCache).subscribe(() => {
              syncMutations()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
      ],
    })
  })

  describe('local cache variable indirection and direct cache constructors', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'filtered callback on local queryCache variable',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()
            cache.subscribe((event) => {
              if (event.type === 'updated') {
                syncState()
              }
            })
          `,
        },
        {
          name: 'filtered callback on local mutationCache variable',
          code: normalizeIndent`
            const mutationCache = client.getMutationCache()
            mutationCache.subscribe(({ type }) => {
              if (type === 'added') {
                syncMutations()
              }
            })
          `,
        },
        {
          name: 'reassigned local cache variable is not assumed to stay a cache',
          code: normalizeIndent`
            let cache: any = queryClient.getQueryCache()
            cache = customStore
            cache.subscribe(() => {
              syncState()
            })
          `,
        },
        {
          name: 'new QueryCache() from an unrelated package is ignored',
          code: normalizeIndent`
            import { QueryCache } from 'other-library'

            const cache = new QueryCache()
            cache.subscribe(() => {
              syncState()
            })
          `,
        },
        {
          name: 'shadowed local QueryCache class is ignored',
          code: normalizeIndent`
            import { QueryCache } from '@tanstack/react-query'

            function run() {
              class QueryCache {
                subscribe(cb: () => void) {
                  return cb
                }
              }
              const cache = new QueryCache()
              cache.subscribe(() => {})
            }
          `,
        },
      ],
      invalid: [
        {
          name: 'local const cache = queryClient.getQueryCache()',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()
            cache.subscribe(() => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'local const mutationCache = client.getMutationCache()',
          code: normalizeIndent`
            const mutationCache = client.getMutationCache()
            mutationCache.subscribe(() => {
              syncMutations()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'chained local cache variable aliases',
          code: normalizeIndent`
            const primaryCache = queryClient.getQueryCache()
            const cacheAlias = primaryCache
            cacheAlias.subscribe(() => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'new QueryCache() imported from @tanstack/react-query',
          code: normalizeIndent`
            import { QueryCache } from '@tanstack/react-query'

            const queryCache = new QueryCache()
            queryCache.subscribe(() => {
              syncState()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'new MutationCache() imported from @tanstack/query-core with alias',
          code: normalizeIndent`
            import { MutationCache as MC } from '@tanstack/query-core'

            const cache = new MC()
            cache.subscribe(() => {
              syncMutations()
            })
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
      ],
    })
  })

  describe('notifyManager.batchCalls() wrapper', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'filters on event.type before invoking a batched callback',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'

            const batchedOnChange = notifyManager.batchCalls(onStoreChange)

            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'added' || event.type === 'updated' || event.type === 'removed') {
                batchedOnChange()
              }
            })
          `,
        },
        {
          name: 'non-cache store using notifyManager.batchCalls() is ignored',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'

            customStore.subscribe(notifyManager.batchCalls(onStoreChange))
          `,
        },
      ],
      invalid: [
        {
          name: 'passes notifyManager.batchCalls(onStoreChange) directly to QueryCache.subscribe()',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'

            queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onStoreChange))
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes notifyManager.batchCalls() to local mutationCache variable inside useSyncExternalStore pattern',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/query-core'
            import * as React from 'react'

            function useCustomState(client: QueryClient) {
              const mutationCache = client.getMutationCache()

              return React.useCallback(
                (onStoreChange: () => void) =>
                  mutationCache.subscribe(notifyManager.batchCalls(onStoreChange)),
                [mutationCache],
              )
            }
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'passes notifyManager.batchCalls() wrapping a callback that filters inside',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'

            queryClient.getQueryCache().subscribe(
              notifyManager.batchCalls((event) => {
                if (event.type === 'updated') {
                  onStoreChange()
                }
              }),
            )
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes variable holding notifyManager.batchCalls()',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'

            const batched = notifyManager.batchCalls(onStoreChange)
            queryClient.getQueryCache().subscribe(batched)
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'uses aliased notifyManager or destructured batchCalls',
          code: normalizeIndent`
            import { notifyManager as nm } from '@tanstack/query-core'

            queryClient.getQueryCache().subscribe(nm.batchCalls(onStoreChange))

            const { batchCalls } = nm
            queryClient.getMutationCache().subscribe(batchCalls(onStoreChange))
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'passes useCallback wrapping notifyManager.batchCalls()',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'
            import { useCallback } from 'react'

            function Component() {
              const onChange = useCallback(notifyManager.batchCalls(refresh), [refresh])
              queryClient.getQueryCache().subscribe(onChange)
            }
          `,
          errors: [
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
      ],
    })
  })

  describe('named local callback references and useCallback', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'local function reference that checks event.type',
          code: normalizeIndent`
            const handleCacheEvent = (event: { type: string }) => {
              if (event.type === 'updated') {
                syncState()
              }
            }

            queryClient.getQueryCache().subscribe(handleCacheEvent)
          `,
        },
        {
          name: 'local useCallback reference that checks event.type',
          code: normalizeIndent`
            import { useCallback } from 'react'

            function Component() {
              const handleCacheEvent = useCallback((event: { type: string }) => {
                if (event.type === 'removed') {
                  syncState()
                }
              }, [])

              queryClient.getQueryCache().subscribe(handleCacheEvent)
            }
          `,
        },
        {
          name: 'imported callback identifier',
          code: normalizeIndent`
            import { handleCacheEvent } from './cache-handlers'

            queryClient.getQueryCache().subscribe(handleCacheEvent)
          `,
        },
        {
          name: 'callback received as a function parameter',
          code: normalizeIndent`
            function subscribeToCache(
              queryClient: QueryClient,
              listener: (event: unknown) => void,
            ) {
              return queryClient.getQueryCache().subscribe(listener)
            }
          `,
        },
        {
          name: 'destructured callback variable from props or state',
          code: normalizeIndent`
            function subscribeToCache(
              queryClient: QueryClient,
              props: { listener: (event: unknown) => void },
            ) {
              const { listener } = props
              const [stateListener] = useState(() => () => {})

              queryClient.getQueryCache().subscribe(listener)
              queryClient.getQueryCache().subscribe(stateListener)
            }
          `,
        },
        {
          name: 'reassigned callback variable',
          code: normalizeIndent`
            let handler: (event: { type: string }) => void = () => {}
            handler = (event) => {
              if (event.type === 'updated') {
                syncState()
              }
            }

            queryClient.getQueryCache().subscribe(handler)
          `,
        },
        {
          name: 'member method callback reference',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(this.handleCacheEvent)
          `,
        },
      ],
      invalid: [
        {
          name: 'local 0-parameter const arrow callback',
          code: normalizeIndent`
            const checkRefreshState = () => {
              setNeedsRefresh(true)
            }

            queryClient.getQueryCache().subscribe(checkRefreshState)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'local 0-parameter function expression callback',
          code: normalizeIndent`
            const checkRefreshState = function () {
              setNeedsRefresh(true)
            }

            queryClient.getMutationCache().subscribe(checkRefreshState)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'hoisted 0-parameter function declaration callback',
          code: normalizeIndent`
            function setup(queryClient: QueryClient) {
              return queryClient.getQueryCache().subscribe(checkRefreshState)

              function checkRefreshState() {
                setNeedsRefresh(true)
              }
            }
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'local callback with unused event parameter or only reading event.query',
          code: normalizeIndent`
            const onEvent = (_event: unknown) => {
              syncState()
            }

            const onQuery = (event: { query: { queryKey: Array<string> } }) => {
              if (event.query.queryKey[0] === 'todos') {
                syncState()
              }
            }

            queryClient.getQueryCache().subscribe(onEvent)
            queryClient.getQueryCache().subscribe(onQuery)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'local 0-parameter callback wrapped in useCallback or React.useCallback',
          code: normalizeIndent`
            import * as React from 'react'
            import { useCallback as useCb } from 'react'

            function Component() {
              const handleOne = React.useCallback(() => {
                syncState()
              }, [])

              const handleTwo = useCb(() => {
                syncMutations()
              }, [])

              queryClient.getQueryCache().subscribe(handleOne)
              queryClient.getMutationCache().subscribe(handleTwo)
            }
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'overloaded TypeScript function declaration with unfiltered implementation',
          code: normalizeIndent`
            function handleEvent(): void
            function handleEvent() {
              syncState()
            }

            queryClient.getQueryCache().subscribe(handleEvent)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
      ],
    })
  })

  describe('non-cache subscribe calls', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'ignores Zustand, RxJS, TanStack Router, observer, and unknown store subscribe calls',
          code: normalizeIndent`
            store.subscribe(() => {
              syncState()
            })

            observable$.subscribe(() => {
              syncState()
            })

            router.subscribe('onBeforeLoad', () => {
              syncState()
            })

            queryObserver.subscribe(() => {
              syncState()
            })

            function watch(cache: { subscribe: (cb: () => void) => void }) {
              cache.subscribe(() => {
                syncState()
              })
            }
          `,
        },
      ],
      invalid: [],
    })
  })
})
