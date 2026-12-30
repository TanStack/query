import { describe, expectTypeOf, it } from 'vitest'
import type { Query, QueryCacheNotifyEvent } from '..'
import type { Action } from '../query'
import type { QueryStore } from '../queryCache'

describe('queryCache', () => {
  describe('QueryCacheNotifyEvent', () => {
    it('should carry an action only on the updated event', () => {
      type Updated = Extract<QueryCacheNotifyEvent, { type: 'updated' }>

      expectTypeOf<keyof Updated>().toEqualTypeOf<'type' | 'query' | 'action'>()
      expectTypeOf<Updated['query']>().toEqualTypeOf<
        Query<any, any, any, any>
      >()
      expectTypeOf<Updated['action']>().toEqualTypeOf<Action<any, any>>()
    })
  })

  describe('QueryStore', () => {
    it('should type every method of the store', () => {
      expectTypeOf<QueryStore>().toEqualTypeOf<{
        has: (queryHash: string) => boolean
        set: (queryHash: string, query: Query) => void
        get: (queryHash: string) => Query | undefined
        delete: (queryHash: string) => void
        values: () => IterableIterator<Query>
      }>()
    })
  })
})
