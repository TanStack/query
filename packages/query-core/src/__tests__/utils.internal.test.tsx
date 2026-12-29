import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import {
  addConsumeAwareSignal,
  addToArray,
  ensureQueryFn,
  hashKey,
  hashKeyByOptions,
  isPlainArray,
  isPlainObject,
  isValidTimeout,
  shallowEqualObjects,
  skipToken,
} from '../utils'
import type { QueryFunctionContext } from '..'

describe('core/utils', () => {
  describe('hashKeyByOptions', () => {
    it('should use custom hash function when provided in options', () => {
      const key = ['test', { a: 1, b: 2 }]
      const customHashFn = vi.fn<() => string>(() => 'custom-hash')

      const result = hashKeyByOptions(key, {
        hashFn: customHashFn,
      })

      expect(customHashFn).toHaveBeenCalledWith(key)
      expect(result).toBe('custom-hash')
    })

    it('should use default hash function when no options provided', () => {
      const key = ['test', { a: 1, b: 2 }]
      const defaultResult = hashKey(key)
      const result = hashKeyByOptions(key, undefined)

      expect(result).toStrictEqual(defaultResult)
    })
  })

  describe('shallowEqualObjects', () => {
    it('should return `true` for shallow equal objects', () => {
      expect(shallowEqualObjects({ a: 1 }, { a: 1 })).toBe(true)
    })

    it('should return `true` when comparing an object with inherited properties to itself', () => {
      const a = { a: 1 }
      Object.setPrototypeOf(a, { inherited: 1 })

      expect(shallowEqualObjects(a, a)).toBe(true)
    })

    it('should ignore inherited properties when comparing equal own properties', () => {
      const a = { a: 1 }
      const b = { a: 1 }
      Object.setPrototypeOf(a, { inherited: 1 })

      expect(shallowEqualObjects(a, b)).toBe(true)
      expect(shallowEqualObjects(b, a)).toBe(true)

      Object.setPrototypeOf(b, { inherited: 2 })

      expect(shallowEqualObjects(a, b)).toBe(true)
      expect(shallowEqualObjects(b, a)).toBe(true)
    })

    it('should return `false` for non shallow equal objects', () => {
      expect(shallowEqualObjects({ a: 1 }, { a: 2 })).toBe(false)
    })

    it('should return `false` if lengths are not equal', () => {
      expect(shallowEqualObjects({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    })

    it('should return false if b is undefined', () => {
      expect(shallowEqualObjects({ a: 1 }, undefined)).toBe(false)
    })

    it('should return `false` for same-length objects with different keys', () => {
      expect(
        shallowEqualObjects({ a: 1, b: undefined }, { a: 1, c: undefined }),
      ).toBe(false)
      expect(shallowEqualObjects({ a: 1, b: 2 }, { a: 1, c: 2 })).toBe(false)
    })

    it('should return `true` for the same keys in a different order', () => {
      expect(shallowEqualObjects({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
    })

    it('should return `false` when a missing key matches an `undefined` value', () => {
      expect(
        shallowEqualObjects<Record<string, unknown>>(
          { x: undefined },
          { y: 1 },
        ),
      ).toBe(false)
      expect(
        shallowEqualObjects<Record<string, unknown>>(
          { a: undefined, b: 1 },
          { b: 1, c: undefined },
        ),
      ).toBe(false)
    })

    it('should return `false` when a key matches an inherited property of `b`', () => {
      expect(
        shallowEqualObjects<Record<string, unknown>>(
          { x: 1, constructor: Object },
          { x: 1, y: 2 },
        ),
      ).toBe(false)
      expect(
        shallowEqualObjects(
          { a: 1, b: 1 },
          Object.create(
            { a: 1 },
            {
              b: { value: 1, enumerable: true },
              c: { value: 1, enumerable: true },
            },
          ),
        ),
      ).toBe(false)
    })

    it('should compare only own properties when `a` has inherited enumerable properties', () => {
      const a = Object.create(
        { inherited: 1 },
        { own: { value: 1, enumerable: true } },
      )

      expect(shallowEqualObjects(a, { own: 1 })).toBe(true)
      expect(shallowEqualObjects({ own: 1 }, a)).toBe(true)
      expect(shallowEqualObjects(a, { own: 2 })).toBe(false)
    })

    it('should stay optimized by V8 after comparing objects with different keys', async () => {
      setFlagsFromString('--allow-natives-syntax')
      onTestFinished(() => setFlagsFromString('--no-allow-natives-syntax'))
      const v8 = runInNewContext(`({
        prepare: (fn) => %PrepareFunctionForOptimization(fn),
        optimizeOnNextCall: (fn) => %OptimizeFunctionOnNextCall(fn),
        isOptimized: (fn) => %ActiveTierIsTurbofan(fn),
      })`)

      // V8 keeps what it learned from the other tests, so this needs a new function.
      vi.resetModules()
      const { shallowEqualObjects: equal } = await import('../utils')

      v8.prepare(equal)
      equal<Record<string, unknown>>(
        { queryKey: ['todos'], refetchInterval: 5000 },
        { queryKey: ['todos'], staleTime: 5000 },
      )

      // V8 may discard its code a few times until it knows the usual objects.
      for (let i = 0; i < 5; i++) {
        v8.prepare(equal)
        equal({ a: 1, b: 2 }, { a: 1, b: 2 })
        v8.optimizeOnNextCall(equal)
        equal({ a: 1, b: 2 }, { a: 1, b: 2 })
      }

      expect(v8.isOptimized(equal)).toBe(true)
    })
  })

  describe('isPlainObject', () => {
    it('should return `true` for a plain object', () => {
      expect(isPlainObject({})).toBe(true)
    })

    it('should return `true` for a plain object with an own null constructor property', () => {
      expect(isPlainObject(JSON.parse('{"constructor":null}'))).toBe(true)
    })

    it('should return `false` for an array', () => {
      expect(isPlainObject([])).toBe(false)
    })

    it('should return `false` for null', () => {
      expect(isPlainObject(null)).toBe(false)
    })

    it('should return `false` for undefined', () => {
      expect(isPlainObject(undefined)).toBe(false)
    })

    it('should return `true` for an object with a null prototype', () => {
      expect(isPlainObject(Object.create(null))).toBe(true)
    })

    it('should return `false` if constructor does not have an Object-specific method', () => {
      class Foo {
        abc: any
        constructor() {
          this.abc = {}
        }
      }
      expect(isPlainObject(new Foo())).toBe(false)
    })

    it('should return `false` if the object has a modified prototype', () => {
      function Graph(this: any) {
        this.vertices = []
        this.edges = []
      }

      Graph.prototype.addVertex = function (v: any) {
        this.vertices.push(v)
      }

      expect(isPlainObject(Object.create(Graph))).toBe(false)
    })

    it('should return `true` for an object that inherits from a null-prototype object', () => {
      expect(isPlainObject(Object.create(Object.create(null)))).toBe(true)
    })

    it('should return `false` for a plain object from another realm', () => {
      // The devtools edit such objects. Structural sharing must not read them.
      expect(isPlainObject(runInNewContext('({ a: 1 })'))).toBe(false)
    })

    it('should return `false` for object with custom prototype', () => {
      const CustomProto = Object.create({ a: 1 })
      const obj = Object.create(CustomProto)
      obj.b = 2

      expect(isPlainObject(obj)).toBe(false)
    })
  })

  describe('isPlainArray', () => {
    it('should return `true` for plain arrays', () => {
      expect(isPlainArray([1, 2])).toBe(true)
    })

    it('should return `false` for non plain arrays', () => {
      expect(isPlainArray(Object.assign([1, 2], { a: 'b' }))).toBe(false)
    })
  })

  describe('addToArray (append)', () => {
    it('should add item to the end of the array', () => {
      const items = [1, 2, 3]
      const newItems = addToArray(items, 4)
      expect(newItems).toStrictEqual([1, 2, 3, 4])
    })

    it('should not exceed max if provided', () => {
      const items = [1, 2, 3]
      const newItems = addToArray(items, 4, 3)
      expect(newItems).toStrictEqual([2, 3, 4])
    })

    it('should not exceed max when items already exceed max', () => {
      const items = [1, 2, 3, 4, 5]
      const newItems = addToArray(items, 6, 3)
      expect(newItems).toStrictEqual([4, 5, 6])
    })

    it('should add item to the end of the array when max = 0', () => {
      const items = [1, 2, 3]
      const item = 4
      const max = 0
      expect(addToArray(items, item, max)).toStrictEqual([1, 2, 3, 4])
    })

    it('should add item to the end of the array when max is undefined', () => {
      const items = [1, 2, 3]
      const item = 4
      const max = undefined
      expect(addToArray(items, item, max)).toStrictEqual([1, 2, 3, 4])
    })
  })

  describe('addToArray (prepend)', () => {
    it('should add an item to the start of the array', () => {
      const items = [1, 2, 3]
      const item = 4
      const newItems = addToArray(items, item, undefined, true)
      expect(newItems).toStrictEqual([4, 1, 2, 3])
    })

    it('should respect the max argument', () => {
      const items = [1, 2, 3]
      const item = 4
      const max = 2
      const newItems = addToArray(items, item, max, true)
      expect(newItems).toStrictEqual([4, 1])
    })

    it('should not exceed max when items already exceed max', () => {
      const items = [1, 2, 3, 4, 5]
      const newItems = addToArray(items, 6, 3, true)
      expect(newItems).toStrictEqual([6, 1, 2])
    })

    it('should not remove any items if max = 0', () => {
      const items = [1, 2, 3]
      const item = 4
      const max = 0
      const newItems = addToArray(items, item, max, true)
      expect(newItems).toStrictEqual([4, 1, 2, 3])
    })

    it('should not remove any items if max is undefined', () => {
      const items = [1, 2, 3]
      const item = 4
      const max = undefined
      const newItems = addToArray(items, item, max, true)
      expect(newItems).toStrictEqual([4, 1, 2, 3])
    })
  })

  describe('isValidTimeout', () => {
    it('should accept valid timeout values', () => {
      expect(isValidTimeout(0)).toBe(true)
      expect(isValidTimeout(1000)).toBe(true)
    })

    it('should reject a negative timeout value', () => {
      expect(isValidTimeout(-1)).toBe(false)
    })

    it('should reject NaN', () => {
      expect(isValidTimeout(Number.NaN)).toBe(false)
    })

    it('should reject Infinity', () => {
      expect(isValidTimeout(Number.POSITIVE_INFINITY)).toBe(false)
    })

    it('should reject a string timeout value', () => {
      expect(isValidTimeout('1000')).toBe(false)
    })

    it('should reject undefined', () => {
      expect(isValidTimeout(undefined)).toBe(false)
    })
  })

  describe('ensureQueryFn', () => {
    const context = {} as QueryFunctionContext

    it('should return a function that resolves to initialPromise when queryFn is missing and initialPromise is provided', async () => {
      const initialPromise = Promise.resolve('initial-data')

      const resolved = ensureQueryFn(
        { queryHash: '["key"]' },
        { initialPromise },
      )

      await expect(resolved(context)).resolves.toBe('initial-data')
    })

    it('should return a function that rejects when initialPromise rejects', async () => {
      const error = new Error('initial-promise-error')
      const initialPromise = Promise.reject(error)

      const resolved = ensureQueryFn(
        { queryHash: '["key"]' },
        { initialPromise },
      )

      await expect(resolved(context)).rejects.toBe(error)
    })

    it('should return a function that rejects with missing queryFn error when queryFn is set to skipToken', async () => {
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)

      const resolved = ensureQueryFn({
        queryFn: skipToken,
        queryHash: '["skip"]',
      })

      expect(consoleErrorMock).toHaveBeenCalledWith(
        expect.stringContaining(
          'Attempted to invoke queryFn when set to skipToken',
        ),
      )
      await expect(resolved(context)).rejects.toThrow(
        'Missing queryFn: \'["skip"]\'',
      )
    })
  })

  describe('addConsumeAwareSignal', () => {
    it('should allow page parameters to be passed to URLSearchParams', () => {
      const controller = new AbortController()
      const context = addConsumeAwareSignal(
        { pageParam: 'cursor' },
        () => controller.signal,
        vi.fn(),
        controller.signal,
      )
      const { signal, ...params } = context

      expect(signal).toBe(controller.signal)
      expect(new URLSearchParams(params).toString()).toBe('pageParam=cursor')
    })

    it('should expose the signal on the query context while preserving its properties', () => {
      const controller = new AbortController()
      const key = createKey()
      const context = addConsumeAwareSignal(
        { queryKey: key, meta: undefined },
        () => controller.signal,
        vi.fn(),
      )

      expect(context.queryKey).toBe(key)
      expect(context.signal).toBe(controller.signal)
    })

    it('should call onCancelled immediately when the signal is already aborted on first access', () => {
      const controller = new AbortController()
      controller.abort()
      const onCancelled = vi.fn<() => void>()
      const object = addConsumeAwareSignal(
        {},
        () => controller.signal,
        onCancelled,
      )

      // Access the signal to consume it
      void object.signal

      expect(onCancelled).toHaveBeenCalledTimes(1)
    })

    it('should flag cancellation when the consumed signal aborts, mirroring streamed/infinite queries', () => {
      const controller = new AbortController()
      let cancelled = false
      const context = addConsumeAwareSignal(
        { queryKey: createKey() },
        () => controller.signal,
        () => (cancelled = true),
      )

      void context.signal
      expect(cancelled).toBe(false)

      controller.abort()
      expect(cancelled).toBe(true)
    })

    it('should consume the signal only once across repeated accesses', () => {
      const controller = new AbortController()
      const addEventListener = vi.spyOn(controller.signal, 'addEventListener')
      const context = addConsumeAwareSignal(
        { queryKey: createKey() },
        () => controller.signal,
        vi.fn(),
      )

      expect(context.signal).toBe(controller.signal)
      expect(context.signal).toBe(controller.signal)

      expect(addEventListener).toHaveBeenCalledTimes(1)
    })
  })
})
