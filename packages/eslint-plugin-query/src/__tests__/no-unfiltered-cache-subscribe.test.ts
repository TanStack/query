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

  describe('useSyncExternalStore integration', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'filters on event.type inside useSyncExternalStore subscribe callback',
          code: normalizeIndent`
            import { useCallback, useSyncExternalStore } from 'react'

            function useQueryStatus(queryClient: QueryClient) {
              const subscribe = useCallback(
                (onStoreChange: () => void) =>
                  queryClient.getQueryCache().subscribe((event) => {
                    if (event.type === 'updated') {
                      onStoreChange()
                    }
                  }),
                [queryClient],
              )

              return useSyncExternalStore(subscribe, () => 0)
            }
          `,
        },
        {
          name: 'ignores non-cache store tear-off passed to useSyncExternalStore',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            useSyncExternalStore(customStore.subscribe, getSnapshot)
            useSyncExternalStore(
              customStore.subscribe.bind(customStore),
              getSnapshot,
            )
          `,
        },
        {
          name: 'allows parameter pass-through in non-useSyncExternalStore wrapper',
          code: normalizeIndent`
            function watchCache(
              queryClient: QueryClient,
              callback: (event: unknown) => void,
            ) {
              return queryClient.getQueryCache().subscribe(callback)
            }
          `,
        },
        {
          name: 'allows filtered local handler inside useSyncExternalStore subscribe callback',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            useSyncExternalStore((onStoreChange) => {
              const handler = (event: { type: string }) => {
                if (event.type === 'added' || event.type === 'removed') {
                  onStoreChange()
                }
              }

              return queryClient.getQueryCache().subscribe(handler)
            }, getSnapshot)
          `,
        },
      ],
      invalid: [
        {
          name: 'passes queryCache.subscribe tear-off directly to useSyncExternalStore',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            const queryCache = queryClient.getQueryCache()
            useSyncExternalStore(queryCache.subscribe, getSnapshot)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes getQueryCache().subscribe tear-off directly to useSyncExternalStore',
          code: normalizeIndent`
            useSyncExternalStore(
              queryClient.getQueryCache().subscribe,
              getSnapshot,
            )
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes bound queryCache.subscribe.bind() to useSyncExternalStore',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            const queryCache = queryClient.getQueryCache()
            useSyncExternalStore(
              queryCache.subscribe.bind(queryCache),
              getSnapshot,
            )
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes aliased cache subscribe tear-off to React.useSyncExternalStore',
          code: normalizeIndent`
            import * as React from 'react'

            const queryCache = queryClient.getQueryCache()
            const subscribe = queryCache.subscribe
            React.useSyncExternalStore(subscribe, getSnapshot)

            const mutationCache = queryClient.getMutationCache()
            const subscribeMutations = mutationCache.subscribe.bind(mutationCache)
            React.useSyncExternalStore(subscribeMutations, getSnapshot)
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
          name: 'passes new QueryCache().subscribe tear-off to aliased shim useSyncExternalStore',
          code: normalizeIndent`
            import { QueryCache } from '@tanstack/react-query'
            import { useSyncExternalStore as useStore } from 'use-sync-external-store/shim'

            const cache = new QueryCache()
            useStore(cache.subscribe, getSnapshot)
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes inline useSyncExternalStore callback parameter straight to getQueryCache().subscribe()',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            useSyncExternalStore(
              (callback) =>
                enabled
                  ? queryClient.getQueryCache().subscribe(callback)
                  : noop,
              getSnapshot,
            )
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'passes useCallback-wrapped useSyncExternalStore parameter straight to getQueryCache().subscribe()',
          code: normalizeIndent`
            import { useCallback, useSyncExternalStore } from 'react'

            function useCacheValue(queryClient: QueryClient) {
              const subscribe = useCallback(
                (onStoreChange: () => void) =>
                  queryClient.getQueryCache().subscribe(onStoreChange),
                [queryClient],
              )

              return useSyncExternalStore(subscribe, getSnapshot)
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
          name: 'passes local function subscribe parameter straight to MutationCache.subscribe()',
          code: normalizeIndent`
            import * as React from 'react'

            function useMutations(queryClient: QueryClient) {
              const mutationCache = queryClient.getMutationCache()

              function subscribe(onStoreChange: () => void) {
                return mutationCache.subscribe(onStoreChange)
              }

              return React.useSyncExternalStore(subscribe, getSnapshot)
            }
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'reports batchCallsSubscribe when useSyncExternalStore wraps parameter in notifyManager.batchCalls()',
          code: normalizeIndent`
            import { notifyManager } from '@tanstack/react-query'
            import { useSyncExternalStore } from 'react'

            useSyncExternalStore(
              (onStoreChange) =>
                queryClient
                  .getQueryCache()
                  .subscribe(notifyManager.batchCalls(onStoreChange)),
              getSnapshot,
            )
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

  describe('unguarded catch-all else and default branches on event.type', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'allows else branch when if condition negates event.type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type !== 'updated') {
                return
              } else {
                doWork(event.query)
              }
            })
          `,
        },
        {
          name: 'allows else branch when if condition negates membership check on event.type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (!['added', 'updated', 'removed'].includes(event.type)) {
                return
              } else {
                doWork(event.query)
              }
            })
          `,
        },
        {
          name: 'allows else branch when if condition excludes observer prefix via startsWith',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type.startsWith('observer')) {
                return
              } else {
                doWork(event.query)
              }
            })
          `,
        },
        {
          name: 'allows exit-only or empty else branch on positive event.type check',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'updated') {
                doWork(event.query)
              } else {
                return
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'updated') {
                doWork(event.query)
              } else {
              }
            })
          `,
        },
        {
          name: 'allows if/else when earlier sibling guards event.type with early return',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type !== 'updated' && event.type !== 'removed') return

              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                reconcile(event.query)
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event.type.startsWith('observer')) return

              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                reconcile(event.query)
              }
            })
          `,
        },
        {
          name: 'allows if/else when earlier derived type variable or predicate guards with early return',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const isDataEvent =
                event.type === 'added' ||
                event.type === 'updated' ||
                event.type === 'removed'
              if (!isDataEvent) return

              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                reconcile(event.query)
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (!isRelevantEvent(event)) return

              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                reconcile(event.query)
              }
            })
          `,
        },
        {
          name: 'allows nested if/else inside a positive event.type guard',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'added' || event.type === 'updated') {
                if (event.type === 'added') {
                  onAdd(event.query)
                } else {
                  onUpdate(event.query)
                }
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'updated') {
                if (event.action.type === 'success') {
                  onSuccess(event.query)
                } else {
                  onOtherAction(event.query)
                }
              }
            })
          `,
        },
        {
          name: 'allows else branch that delegates the full event or performs a nested event.type check',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                handleOtherEvent(event)
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                if (event.type === 'updated') {
                  reconcile(event.query)
                }
              }
            })
          `,
        },
        {
          name: 'allows switch on event.type with exit-only or exhaustive never default clause',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  return
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  break
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default: {
                  const _exhaustive: never = event as never
                  return _exhaustive
                }
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  event satisfies never
                  break
              }
            })

            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  assertNever(event.type)
              }
            })
          `,
        },
        {
          name: 'allows switch with side-effect default when preceded by an event.type early return',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type.startsWith('observer')) return

              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  reconcile(event.query)
                  break
              }
            })
          `,
        },
      ],
      invalid: [
        {
          name: 'flags positive event.type check with catch-all else branch',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()
            cache.subscribe((event) => {
              if (event.type === 'removed') teardown(event.query)
              else reconcile(event.query)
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
          name: 'flags catch-all else branch after query-only guard even with unrelated negation and event.action check',
          code: normalizeIndent`
            client.getQueryCache().subscribe((event) => {
              if (event.query !== query) return
              if (
                event.type === 'removed' ||
                (event.type === 'observerRemoved' && !query.isActive()) ||
                (event.type === 'updated' && event.action.type === 'error')
              ) {
                cancel()
              } else {
                schedule()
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
          name: 'flags if / else if / else chain on event.type with catch-all else',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'added') {
                onAdd(event.query)
              } else if (event.type === 'removed') {
                onRemove(event.query)
              } else {
                reconcile(event.query)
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
          name: 'flags catch-all else when type is destructured in parameter or body',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe(({ type, query }) => {
              if (type === 'removed') teardown(query)
              else reconcile(query)
            })

            queryClient.getMutationCache().subscribe((event) => {
              const { type } = event
              if (type === 'removed') teardown(event.mutation)
              else reconcile(event.mutation)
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
        {
          name: 'flags catch-all else returning a side-effect call',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'removed') return teardown(event.query)
              else return reconcile(event.query)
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
          name: 'flags catch-all else nested inside a query-only if block',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.query.queryKey[0] === 'todos') {
                if (event.type === 'removed') {
                  teardown(event.query)
                } else {
                  reconcile(event.query)
                }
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
          name: 'flags catch-all else when inequality check is on event.action.type rather than event.type',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'updated' && event.action.type !== 'error') {
                onSuccess(event.query)
              } else {
                onOther(event.query)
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
          name: 'flags switch on event.type with side-effect default clause',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  teardown(event.query)
                  break
                default:
                  reconcile(event.query)
                  break
              }
            })

            queryClient.getMutationCache().subscribe(({ type, mutation }) => {
              switch (type) {
                case 'removed':
                  teardown(mutation)
                  break
                default:
                  reconcile(mutation)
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
              data: { cacheName: 'MutationCache' },
            },
          ],
        },
        {
          name: 'flags catch-all else even after an earlier positive event.type branch with side effects and return',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
                return
              }
              if (event.type === 'updated') {
                reconcile(event.query)
              } else {
                fallback(event.query)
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
          name: 'flags local named callback with unguarded catch-all else',
          code: normalizeIndent`
            function handleEvent(event: { type: string; query: unknown }) {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                reconcile(event.query)
              }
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
        {
          name: 'does not treat non-computed property access matching a local observer-check variable as an event guard',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              const isObserver = event.type.startsWith('observer')
              if (config.isObserver) return
              if (event.type === 'updated') {
                reconcile(event.query)
              } else {
                fallback(event.query)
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
          name: 'flags switch default with empty statement falling through into a side-effecting case',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              switch (event.type) {
                default:
                  ;
                case 'updated':
                  reconcile(event.query)
                  break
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
      ],
    })
  })

  describe('import scoping and edge cases', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'ignores notifyManager and useSyncExternalStore imported from unrelated packages',
          code: normalizeIndent`
            import { notifyManager } from 'unrelated-pkg'
            import { useSyncExternalStore } from 'unrelated-store-lib'
            import { useCallback as aliasedSyncStore } from 'react'

            const cache = queryClient.getQueryCache()
            cache.subscribe(notifyManager.batchCalls(handleChange))
            useSyncExternalStore(cache.subscribe, getSnapshot)
            aliasedSyncStore(cache.subscribe, getSnapshot)
          `,
        },
        {
          name: 'allows else branch that begins with an early-return event.type guard',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                if (event.type !== 'updated') return
                reconcile(event.query)
              }
            })
          `,
        },
        {
          name: 'allows named function expressions with filtered parameter, destructuring, rest parameter, or arguments',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe(function onEvent(event) {
              if (event.type !== 'updated') return
              reconcile(event.query)
            })

            cache.subscribe(function onDestructured({ type, query }) {
              if (type === 'updated') {
                reconcile(query)
              }
            })

            cache.subscribe(function onRest(...args) {
              handleEvent(args[0])
            })

            cache.subscribe(function onArguments() {
              if (arguments[0].type === 'updated') {
                reconcile(arguments[0].query)
              }
            })
          `,
        },
        {
          name: 'allows return assertNever() in switch default and exhaustiveness assertions in terminal else',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              switch (event.type) {
                case 'added':
                case 'removed':
                case 'updated':
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerResultsUpdated':
                case 'observerOptionsUpdated':
                  return
                default:
                  return assertNever(event.type)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'added':
                case 'removed':
                case 'updated':
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerResultsUpdated':
                case 'observerOptionsUpdated':
                  syncState()
                  break
                default:
                  assertUnreachable(event.type)
              }
            })

            cache.subscribe(({ type }) => {
              if (
                type === 'added' ||
                type === 'removed' ||
                type === 'updated' ||
                type === 'observerAdded' ||
                type === 'observerRemoved' ||
                type === 'observerResultsUpdated' ||
                type === 'observerOptionsUpdated'
              ) {
                syncState()
              } else {
                assertNever(type)
              }
            })

            cache.subscribe(({ type }) => {
              if (
                type === 'added' ||
                type === 'removed' ||
                type === 'updated' ||
                type === 'observerAdded' ||
                type === 'observerRemoved' ||
                type === 'observerResultsUpdated' ||
                type === 'observerOptionsUpdated'
              ) {
                syncState()
              } else {
                const _exhaustive: never = type
              }
            })
          `,
        },
        {
          name: 'allows exit-only observer-event exclusion branches in if/else, else-if, and switch',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()
            const mutationCache = queryClient.getMutationCache()

            cache.subscribe((event) => {
              if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved' ||
                event.type === 'observerOptionsUpdated' ||
                event.type === 'observerResultsUpdated'
              ) {
                return
              } else {
                sync(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                drop(event.query)
              } else if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved' ||
                event.type === 'observerOptionsUpdated' ||
                event.type === 'observerResultsUpdated'
              ) {
                return
              } else {
                sync(event.query)
              }
            })

            mutationCache.subscribe((event) => {
              if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved' ||
                event.type === 'observerOptionsUpdated'
              ) {
                return
              } else {
                sync(event.mutation)
              }
            })

            cache.subscribe((event) => {
              if (IGNORED_EVENTS.has(event.type)) {
                return
              } else {
                sync(event.query)
              }
            })

            cache.subscribe((event) => {
              if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved' ||
                event.type === 'observerOptionsUpdated' ||
                event.type === 'observerResultsUpdated'
              ) {
              } else {
                sync(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated':
                  return
                default:
                  persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated': {
                  break
                }
                default:
                  persist(event.query)
              }
            })

            mutationCache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                  break
                default:
                  persist(event.mutation)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                default:
                  persist(event.query)
                  break
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated':
                  break
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.type !== 'updated') break
                  persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default: {
                  if (event.type.startsWith('observer')) break
                  persist(event.query)
                }
              }
            })
          `,
        },
        {
          name: 'allows multiple independently guarded effects in fallback, disjunction guards, and explicitly narrowed observer branches',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                if (event.type === 'updated') reconcile(event.query)
                if (event.type === 'added') initialize(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                const isData =
                  event.type === 'updated' || event.type === 'added'
                if (!isData) return
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type !== 'updated' || !enabled) {
                return
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type !== 'updated' || !enabled) return
              if (event.type === 'removed') teardown(event.query)
              else reconcile(event.query)
            })

            cache.subscribe((event) => {
              if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved'
              ) {
                if (event.type === 'observerAdded') {
                  trackAdd(event.observer)
                } else {
                  trackRemove(event.observer)
                }
              }
            })

            cache.subscribe((event) => {
              if (
                event.type !== 'observerAdded' &&
                event.type !== 'observerRemoved' &&
                event.type !== 'observerOptionsUpdated' &&
                event.type !== 'observerResultsUpdated'
              ) {
                if (event.type === 'removed') teardown(event.query)
                else reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (IGNORED.indexOf(event.type) !== -1) return
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (typeof handlers[event.type] !== 'function') return
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (shouldSkip(event)) {
                debug('skip')
                return
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (IGNORED.has(event.type)) {
                debug('skip')
                return
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (typeof handlers[event.type] !== 'function') {
                debug('no handler')
                return
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              const skip = shouldSkip(event)
              if (skip) {
                debug('skip')
                return
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (!IGNORED.has(event.type)) {
                sync(event.query)
              }
            })

            cache.subscribe((event) => {
              if (!isObserverEvent(event)) {
                sync(event.query)
              }
            })

            cache.subscribe((event) => {
              {
                if (event.type !== 'updated') return
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              try {
                if (event.type !== 'updated') return
              } finally {
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated':
                  return
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                try {
                  handleCacheEvent(event)
                } catch (e) {
                  logError(e)
                }
              }
            })

            queryClient.getMutationCache().subscribe((event) => {
              if ('observer' in event) return
              if (event.type === 'updated') refresh(event.mutation)
              else persist(event.mutation)
            })

            cache.subscribe((event) => {
              if (event.type !== 'observerAdded') {
                return
              } else {
                trackObserver(event.query)
              }
            })

            cache.subscribe((event) => {
              if (!event.type.startsWith('observer')) return
              else countObservers(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') sync(event.query)
              else if (event.type !== 'observerAdded') return
              else trackObserver(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') {
                sync(event.query)
              } else {
                if (event.type !== 'observerAdded') return
                trackObserver(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'updated':
                  sync(event.query)
                  break
                default:
                  if (event.type !== 'observerAdded') return
                  trackObserver(event.query)
              }
            })

            queryClient.getMutationCache().subscribe((event) => {
              if (!('observer' in event)) {
                sync(event.mutation)
              } else {
                countObservers(event.mutation)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.type.startsWith('observer')) return
                  persist(event.query)
                  break
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') {
                sync(event.query)
              } else {
                if (event.type !== 'observerAdded') return
                if (enabled) log('enabled')
                trackObserver(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type.startsWith('observer')) {
                log(event.type)
              } else {
                return
              }
              if (event.type === 'observerAdded') trackObserver(event.query)
              else countObservers(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (!event.type.startsWith('observer')) return
              }
              if (event.type === 'observerAdded') trackObserver(event.query)
              else countObservers(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.type.startsWith('observer')) {
                    if (event.type === 'observerAdded') log('a')
                  } else {
                    return
                  }
                  recompute(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') {
                sync(event.query)
              } else {
                if (event.type === 'observerAdded') trackAdd(event.query)
                else if (event.type === 'observerRemoved')
                  trackRemove(event.query)
                else return
                recompute(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (event.type.startsWith('observer')) {
                    log(event.type)
                    break
                  }
                  return
              }
              if (event.type === 'observerAdded') trackObserver(event.query)
              else countObservers(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (event.type.startsWith('observer')) {
                    log(event.type)
                    break
                  } else {
                    return
                  }
              }
              if (event.type === 'observerAdded') trackObserver(event.query)
              else countObservers(event.query)
            })

            cache.subscribe((event) => {
              try {
                if (event.type !== 'observerAdded') return
                trackAdd(event.query)
              } catch {
                return
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })
          `,
        },
      ],
      invalid: [
        {
          name: 'still flags side-effecting if/else, non-type early exit, switch empty-statement fallthrough, and unguarded switch break',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
                return
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (!event.query) {
                return
              } else if (event.type === 'updated') {
                onUpdated(event.query)
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'added':
                  ;
                default:
                  reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.type === 'updated') {
                    persist(event.query)
                    break
                  }
                  fallback(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.query) break
                  persist(event.query)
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
          name: 'flags named function expression subscriber without event.type filter and named useSyncExternalStore wrapper',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            const cache = queryClient.getQueryCache()

            cache.subscribe(function onUnfiltered(event) {
              reconcile(event.query)
            })

            useSyncExternalStore(
              function subscribe(cb) {
                return cache.subscribe(cb)
              },
              getSnapshot,
            )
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
          name: 'flags unguarded inner else inside outer else even when sibling inner branch delegates event',
          code: normalizeIndent`
            queryClient.getQueryCache().subscribe((event) => {
              if (event.type === 'added') {
                onAdded(event.query)
              } else {
                if (event.type === 'updated') {
                  handleUpdated(event)
                } else {
                  fallback(event.query)
                }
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
          name: 'flags namespace-imported QueryCache and notifyManager.batchCalls',
          code: normalizeIndent`
            import * as QueryModule from '@tanstack/react-query'

            const cache = new QueryModule.QueryCache()
            cache.subscribe(() => {
              syncState()
            })
            cache.subscribe(QueryModule.notifyManager.batchCalls(onChange))
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
            {
              messageId: 'batchCallsSubscribe',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'flags useSyncExternalStore listener passed event argument directly',
          code: normalizeIndent`
            import { useSyncExternalStore } from 'react'

            function useCacheValue() {
              return useSyncExternalStore(
                (onStoreChange) =>
                  queryClient.getQueryCache().subscribe((event) => {
                    onStoreChange(event)
                  }),
                getSnapshot,
              )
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
          name: 'flags hoisted aliased useSyncExternalStore import declared after its call',
          code: normalizeIndent`
            function useCacheValue() {
              return useSub(queryClient.getQueryCache().subscribe, getSnapshot)
            }

            import { useSyncExternalStore as useSub } from 'react'
          `,
          errors: [
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'flags catch-all branches after data-only or partial observer early exits',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type === 'updated') return
              if (event.type === 'removed') drop(event.query)
              else reconcile(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') {
                return
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (['added', 'updated'].includes(event.type)) return
              if (event.type === 'removed') drop(event.query)
              else reconcile(event.query)
            })

            cache.subscribe((event) => {
              if (
                event.type === 'observerAdded' ||
                event.type === 'observerRemoved'
              ) {
                return
              } else {
                sync(event.query)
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
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'flags fallback with unguarded sibling alongside guarded if or event delegation',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                if (event.type === 'updated') reconcile(event.query)
                persist(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'removed') {
                teardown(event.query)
              } else {
                handleCacheEvent(event)
                persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  handleCacheEvent(event)
                  persist(event.query)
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
          name: 'flags conjunction guards with unrelated operands and nested catch-alls under non-exclusive type checks',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type !== 'updated' && enabled) {
                markSkipped()
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type !== 'updated' && enabled) return
              if (event.type === 'removed') drop(event.query)
              else reconcile(event.query)
            })

            cache.subscribe((event) => {
              if (event.type.startsWith('observer') && enabled) {
                return
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (IGNORED_EVENTS.has(event.type) && enabled) {
                return
              } else {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'updated' || enabled) {
                if (event.type === 'updated') {
                  refresh(event.query)
                } else {
                  reconcile(event.query)
                }
              }
            })

            cache.subscribe((event) => {
              if (event.type !== 'updated') {
                if (event.type === 'removed') {
                  drop(event.query)
                } else {
                  reconcile(event.query)
                }
              }
            })

            cache.subscribe((event) => {
              if (event.type === 'observerAdded' || enabled) {
                if (event.type === 'observerAdded') {
                  track(event.observer)
                } else {
                  reconcile(event.query)
                }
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
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'flags switch default when only unrelated cases exit, observer cases are incomplete, or observer cases fall through into default',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  break
                default:
                  persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                  break
                default:
                  persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated':
                default:
                  persist(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'observerAdded':
                case 'observerRemoved':
                case 'observerOptionsUpdated':
                case 'observerResultsUpdated':
                  break
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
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
            {
              messageId: 'missingEventFilter',
              data: { cacheName: 'QueryCache' },
            },
          ],
        },
        {
          name: 'flags unguarded else-if catch-alls and QueryCache observer-in-event guards',
          code: normalizeIndent`
            const cache = queryClient.getQueryCache()

            cache.subscribe((event) => {
              if (event.type === 'updated') refresh(event.query)
              else if (enabled) persist(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'added') onAdd(event.query)
              else if (event.type !== 'removed') persist(event.query)
            })

            cache.subscribe((event) => {
              if ('observer' in event) return
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if ('action' in event) onUpdated(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (event.type !== 'removed') {
                persist(event.query)
              }
            })

            cache.subscribe((event) => {
              if (event.type !== 'updated') {
                reconcile(event.query)
              }
            })

            cache.subscribe((event) => {
              if (!IGNORED.has(event.type)) {
                sync(event.query)
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if ('type' in event) {
                persist(event.query)
              }
            })

            cache.subscribe((event) => {
              if (!event.type.startsWith('observer')) {
                sync(event.query)
              }
              if (event.type === 'updated') refresh(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (!('observer' in event)) {
                sync(event.query)
              } else {
                countObservers(event.query)
              }
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'updated':
                  sync(event.query)
                  break
                default:
                  if (event.type !== 'observerAdded') return
                  trackObserver(event.query)
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              if (event.type === 'updated') {
                sync(event.query)
              } else {
                if (event.type !== 'observerAdded') return
                trackObserver(event.query)
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  break
                default:
                  if (event.type.startsWith('observer')) break
                  persist(event.query)
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (event.type.startsWith('observer')) break
                  persist(event.query)
                  break
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              if (enabled) {
                if (event.type !== 'observerAdded') return
                trackAdd(event.query)
              } else {
                if (event.type !== 'updated') return
                sync(event.query)
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (event.type.startsWith('observer')) {
                    log(event.type)
                    break
                  } else {
                    persist(event.query)
                    break
                  }
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (!event.type.startsWith('observer')) {
                    persist(event.query)
                    break
                  }
                  log(event.type)
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'removed':
                  drop(event.query)
                  return
                default:
                  if (event.type.startsWith('observer')) {
                    log(event.type)
                    break
                  }
                  if (enabled) {
                    persist(event.query)
                    break
                  }
                  return
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              switch (event.type) {
                case 'updated':
                  if (enabled) break
                default:
                  if (!event.type.startsWith('observer')) return
              }
              if (event.type === 'updated') refresh(event.query)
              else log(event.query)
            })

            cache.subscribe((event) => {
              try {
                if (event.type !== 'observerAdded') return
                trackAdd(event.query)
              } catch {
                if (event.type !== 'updated') return
                sync(event.query)
              }
              if (event.type === 'added') onAdd(event.query)
              else persist(event.query)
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
      ],
    })
  })

  describe('non-cache subscribe calls', () => {
    ruleTester.run('no-unfiltered-cache-subscribe', rule, {
      valid: [
        {
          name: 'ignores store, observable, router, observer, and unknown subscribe calls',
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
