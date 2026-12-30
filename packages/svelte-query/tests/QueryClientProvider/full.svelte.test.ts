import { render } from '@testing-library/svelte'
import { describe, expect, expectTypeOf, it } from 'vitest'
import Full from './Full.svelte'
import type { useQueryClient } from '@tanstack/svelte-query'

describe('full client', () => {
  it('provides a full client to both hooks by default', () => {
    expectTypeOf<ReturnType<typeof useQueryClient>>().not.toHaveProperty(
      'setQueryData',
    )
    expect(render(Full).getByText('cached')).toBeInTheDocument()
  })
})
