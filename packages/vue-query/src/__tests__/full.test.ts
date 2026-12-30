import { getQueryData, useQueryClient } from '@tanstack/vue-query'
import {
  QueryClient,
  VueQueryPlugin,
  useQueryClient as useFullClient,
} from '@tanstack/vue-query/full'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createApp, ref } from 'vue'

vi.unmock('vue')

describe('full client', () => {
  it('creates a full client with the same injection key and reactive keys', () => {
    const app = createApp({ render: () => null })
    app.use(VueQueryPlugin)
    app.mount(document.createElement('div'))
    app.runWithContext(() => {
      const client = useFullClient()
      expect(client).toBeInstanceOf(QueryClient)
      const current = useQueryClient()
      expectTypeOf(current).not.toHaveProperty('setQueryData')
      expect(current).toBe(client)
      client.setQueryData(['post', ref(1)], 'cached')
      expect(getQueryData(current, ['post', 1])).toBe('cached')
    })
    app.unmount()
  })
})
