import { describe, expectTypeOf, it } from 'vitest'
import { QueryClient } from '..'
import type { DataTag, OmitKeyof, QueryFilters, QueryKey } from '..'
import type { QueryObserverOptionsBase } from '../types'

describe('queryClient', () => {
  describe('getQueryDefaults', () => {
    const typedQueryFilters: QueryFilters<
      DataTag<QueryKey, { foo: string }, Error>
    > = {}
    const untypedQueryFilters: QueryFilters = {}
    const typedFilterKey = typedQueryFilters.queryKey!
    const untypedFilterKey = untypedQueryFilters.queryKey!

    it('should return the query options without queryKey', () => {
      const queryClient = new QueryClient()
      const defaults = queryClient.getQueryDefaults(['key'])

      expectTypeOf(defaults).toEqualTypeOf<
        OmitKeyof<QueryObserverOptionsBase<any, any, any, any, any>, 'queryKey'>
      >()
      expectTypeOf(defaults).not.toHaveProperty('queryKey')
    })

    it('should resolve the same options for a tagged and an untyped key', () => {
      const queryClient = new QueryClient()

      expectTypeOf(queryClient.getQueryDefaults(typedFilterKey)).toEqualTypeOf<
        OmitKeyof<QueryObserverOptionsBase<any, any, any, any, any>, 'queryKey'>
      >()
      expectTypeOf(
        queryClient.getQueryDefaults(untypedFilterKey),
      ).toEqualTypeOf<
        OmitKeyof<QueryObserverOptionsBase<any, any, any, any, any>, 'queryKey'>
      >()
    })
  })
})
