import { getQueryData, useQueryClient } from '@tanstack/lit-query'
import {
  QueryClient,
  QueryClientProvider,
  getDefaultQueryClient,
  resolveQueryClient,
  useQueryClient as useFullClient,
} from '@tanstack/lit-query/full'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { generateElementName } from './utils.js'

describe('full client', () => {
  it('uses the same registered client for both entry points', async ({
    onTestFinished,
  }) => {
    const tag = generateElementName()
    customElements.define(tag, QueryClientProvider)
    const provider = new QueryClientProvider()
    provider.client = new QueryClient()
    document.body.append(provider)
    onTestFinished(() => provider.remove())
    await provider.updateComplete
    const client = useQueryClient()
    expectTypeOf(client).not.toHaveProperty('setQueryData')
    expect(getDefaultQueryClient()).toBe(client)
    expect(resolveQueryClient()).toBe(client)
    expect(useFullClient()).toBe(client)
    useFullClient().setQueryData(['key'], 'cached')
    expect(getQueryData(client, ['key'])).toBe('cached')
  })
})
