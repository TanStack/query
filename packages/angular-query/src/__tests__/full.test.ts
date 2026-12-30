import { TestBed } from '@angular/core/testing'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { QueryClient, getQueryData } from '..'
import { QueryClient as FullQueryClient, provideTanStackQuery } from '../full'
import { provideAngularQueryChangeDetection } from './test-utils'

describe('full client', () => {
  it('resolves both injection tokens to the same instance', () => {
    TestBed.configureTestingModule({
      providers: [
        provideAngularQueryChangeDetection(),
        provideTanStackQuery(() => new FullQueryClient()),
      ],
    })
    const full = TestBed.inject(FullQueryClient)
    const client = TestBed.inject(QueryClient)
    expectTypeOf(client).not.toHaveProperty('setQueryData')
    expect(client).toBe(full)
    full.setQueryData(['key'], 'cached')
    expect(getQueryData(client, ['key'])).toBe('cached')
  })
})
