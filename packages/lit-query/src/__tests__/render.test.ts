import { renderResult } from '@tanstack/lit-query'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { ResultRenderers } from '@tanstack/lit-query'

type ExampleResult =
  | {
      status: 'pending'
    }
  | {
      status: 'success'
      data: string
    }
  | {
      status: 'error'
      error: Error
    }

describe('renderResult', () => {
  it('should infer types correctly, and return the correct value', () => {
    const result = { status: 'pending' } as ExampleResult
    const output = renderResult(result, {
      pending(query) {
        expectTypeOf(query).toEqualTypeOf<{ status: 'pending' }>()
        return 0 as const
      },
      success(query) {
        expectTypeOf(query).toEqualTypeOf<{
          status: 'success'
          data: string
        }>()
        return 1 as const
      },
      error(query) {
        expectTypeOf(query).toEqualTypeOf<{ status: 'error'; error: Error }>()
        return 2 as const
      },
    })
    expectTypeOf(output).toEqualTypeOf<0 | 1 | 2>()
    expect(output).toBe(0)
  })

  it('should return undefined if no renderer matches', () => {
    const result = { status: 'pending' } as ExampleResult
    const output = renderResult(result, {
      success() {
        return 1 as const
      },
      error() {
        return 2 as const
      },
    })
    expectTypeOf(output).toEqualTypeOf<1 | 2 | undefined>()
    expect(output).toBeUndefined()
  })

  it('should include the renderer return type when the renderer may be undefined', () => {
    const result = { status: 'success', data: 'test' } as ExampleResult
    const renderers: {
      pending: (() => 0) | undefined
      success?: (query: { data: string }) => string
    } = { pending: undefined, success: ({ data }) => data }
    const output = renderResult(result, renderers)

    expectTypeOf(output).toEqualTypeOf<0 | string | undefined>()
    expect(output).toBe('test')
  })

  it('should include the return types of every renderers object in a union', () => {
    const result = { status: 'success', data: 'test' } as ExampleResult
    const pendingRenderers = { pending: () => 0 as const }
    const successRenderers = { success: () => 1 as const }
    const renderers: Array<typeof pendingRenderers | typeof successRenderers> =
      [pendingRenderers, successRenderers]
    const outputs = renderers.map((item) => {
      const output = renderResult(result, item)
      expectTypeOf(output).toEqualTypeOf<0 | 1 | undefined>()
      return output
    })

    expect(outputs).toStrictEqual([undefined, 1])
  })

  it('should return unknown when the renderers are annotated as ResultRenderers', () => {
    const result = { status: 'success', data: 'test' } as ExampleResult
    const renderers: ResultRenderers<ExampleResult> = {
      success: ({ data }) => data,
    }
    const output = renderResult(result, renderers)

    expectTypeOf(output).toEqualTypeOf<unknown>()
    expect(output).toBe('test')
  })
})
