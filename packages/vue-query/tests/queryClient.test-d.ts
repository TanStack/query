import { QueryClient } from '@tanstack/vue-query'
import { assertType } from 'vitest'
import type { QueryClient as CoreQueryClient } from '@tanstack/query-core'

assertType<CoreQueryClient>(new QueryClient())
