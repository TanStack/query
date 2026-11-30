import { QueryClient, queryOptions, useQuery } from '@tanstack/vue-query'
import {
  definedInitialDataOptions,
  getThingGetterQueryOptions,
  getThingQueryOptions,
  undefinedInitialDataOptions,
} from '../dist/query-options.js'
import type {
  DefinedInitialQueryOptionsWithDataTag,
  MaybeRefOrGetter,
  QueryBehavior,
  RetryDelayValue,
  RetryValue,
  ShallowOption,
  UndefinedInitialQueryOptionsWithDataTag,
} from '@tanstack/vue-query'

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false

function assertExact<T extends true>(_check?: T) {}

const selectedFromUndefined = queryOptions({
  ...undefinedInitialDataOptions,
  select: (data) => data.value,
})

const selectedFromDefined = queryOptions({
  ...definedInitialDataOptions,
  select: (data) => data.value,
})

const selectedFromFactory = queryOptions({
  ...getThingQueryOptions({ id: 'abc' }),
  select: (data) => data.value,
})

const undefinedQuery = useQuery(selectedFromUndefined)
const definedQuery = useQuery(selectedFromDefined)
const factoryQuery = useQuery(selectedFromFactory)
const getterQuery = useQuery(getThingGetterQueryOptions({ id: 'abc' }))

const queryClient = new QueryClient()
const undefinedCached = queryClient.getQueryData(selectedFromUndefined.queryKey)
const definedCached = queryClient.getQueryData(selectedFromDefined.queryKey)
const factoryCached = queryClient.getQueryData(selectedFromFactory.queryKey)

assertExact<Equal<typeof undefinedQuery.data.value, string | undefined>>()
assertExact<Equal<typeof definedQuery.data.value, string>>()
assertExact<Equal<typeof factoryQuery.data.value, number | undefined>>()
assertExact<
  Equal<typeof getterQuery.data.value, { value: number } | undefined>
>()
assertExact<Equal<typeof undefinedCached, { value: string } | undefined>>()
assertExact<Equal<typeof definedCached, { value: string } | undefined>>()
assertExact<Equal<typeof factoryCached, { value: number } | undefined>>()

export const options = {
  definedInitialDataOptions,
  undefinedInitialDataOptions,
  selectedFromUndefined,
  selectedFromDefined,
  selectedFromFactory,
}

export type SupportingTypes = {
  defined: DefinedInitialQueryOptionsWithDataTag
  undefined: UndefinedInitialQueryOptionsWithDataTag
  shallow: ShallowOption
  maybeRefOrGetter: MaybeRefOrGetter<string>
  behavior: QueryBehavior
  retry: RetryValue<Error>
  retryDelay: RetryDelayValue<Error>
}
