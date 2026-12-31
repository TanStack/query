import { describe, expectTypeOf, it } from 'vitest'
import { QueryClient } from '..'
import type {
  DataTag,
  OmitKeyof,
  QueryFilters,
  QueryKey,
  WithoutSkipToken,
} from '..'
import type { QueryObserverOptionsBase } from '../types'

describe('queryClient', () => {
  describe('getQueryDefaults', () => {
    type ExpectedDefaults = WithoutSkipToken<
      OmitKeyof<QueryObserverOptionsBase<any, any, any, any, any>, 'queryKey'>
    >

    const typedQueryFilters: QueryFilters<
      DataTag<QueryKey, { foo: string }, Error>
    > = {}
    const untypedQueryFilters: QueryFilters = {}
    const typedFilterKey = typedQueryFilters.queryKey!
    const untypedFilterKey = untypedQueryFilters.queryKey!

    it('should return the query options without queryKey', () => {
      const queryClient = new QueryClient()
      const defaults = queryClient.getQueryDefaults(['key'])

      expectTypeOf(defaults).toEqualTypeOf<ExpectedDefaults>()
      expectTypeOf(defaults).not.toHaveProperty('queryKey')
    })

    it('should resolve the same options for a tagged and an untyped key', () => {
      const queryClient = new QueryClient()

      expectTypeOf(
        queryClient.getQueryDefaults(typedFilterKey),
      ).toEqualTypeOf<ExpectedDefaults>()
      expectTypeOf(
        queryClient.getQueryDefaults(untypedFilterKey),
      ).toEqualTypeOf<ExpectedDefaults>()
    })
  })
})
