import { flushSync } from 'svelte'
import { describe, expect, it } from 'vitest'
import { createRawRef } from '../src/containers.svelte.js'
import { withEffectRoot } from './utils.svelte.js'

describe('createRawRef', () => {
  it('should create a reactive reference', () => {
    const [ref, update] = createRawRef({ a: 1, b: 2 })

    expect(ref).toStrictEqual({ a: 1, b: 2 })

    update({ a: 3, b: 4 })
    expect(ref).toStrictEqual({ a: 3, b: 4 })

    ref.a = 5
    expect(ref).toStrictEqual({ a: 5, b: 4 })
  })

  it('should handle nested objects', () => {
    const [ref, update] = createRawRef<{ a: any }>({ a: { b: { c: 1 } } })

    expect(ref).toStrictEqual({ a: { b: { c: 1 } } })

    // update with same structure
    update({ a: { b: { c: 2 } } })
    expect(ref).toStrictEqual({ a: { b: { c: 2 } } })

    ref.a.b.c = 3
    expect(ref).toStrictEqual({ a: { b: { c: 3 } } })

    // update with different structure should wipe out everything below the first level
    update({ a: { b: 3 } })
    expect(ref).toStrictEqual({ a: { b: 3 } })
  })

  it('should remove properties when a new object is assigned', () => {
    const [ref, update] = createRawRef<Record<string, number>>({
      a: 1,
      b: 2,
    })

    expect(ref).toStrictEqual({ a: 1, b: 2 })

    update({ a: 3 })
    expect(ref).toStrictEqual({ a: 3 })
  })

  it(
    'should not break reactivity when removing keys',
    withEffectRoot(() => {
      const [ref, update] = createRawRef<Record<string, number>>({ a: 1, b: 2 })
      const states: Array<number | undefined> = []
      $effect(() => {
        states.push(ref.b)
      })

      // these flushSync calls force the effect to run and push the value to the states array
      flushSync()
      update({ a: 3 }) // should remove b, and should rerun the effect
      flushSync()
      update({ a: 3, b: 4 }) // should add b back, and should rerun the effect
      flushSync()
      delete ref.b // should remove b, and should rerun the effect
      flushSync()
      delete ref.a // should remove a, and should _not_ rerun the effect
      expect(states).toStrictEqual([2, undefined, 4, undefined])
    }),
  )

  it(
    'should correctly trap calls to `in`',
    withEffectRoot(() => {
      const [ref, update] = createRawRef<Record<string, number>>({
        a: 1,
        b: 2,
      })

      expect('b' in ref).toBe(true)

      delete ref.b
      expect('b' in ref).toBe(false)

      update({})
      expect('a' in ref).toBe(false)

      update({ a: 1, b: 2 })
      expect('b' in ref).toBe(true)
      expect('a' in ref).toBe(true)
    }),
  )

  it('should correctly trap calls to `ownKeys`', () => {
    const [ref, update] = createRawRef<Record<string, number>>({
      a: 1,
      b: 2,
    })

    expect(Object.keys(ref)).toStrictEqual(['a', 'b'])

    delete ref.b
    expect(Reflect.ownKeys(ref)).toStrictEqual(['a'])

    update({})
    expect(Object.keys(ref)).toStrictEqual([])

    update({ a: 1, b: 2 })
    expect(Object.keys(ref)).toStrictEqual(['a', 'b'])
  })

  it('should correctly trap calls to `getOwnPropertyDescriptor`', () => {
    const [ref, update] = createRawRef<Record<string, number>>({
      a: 1,
      b: 2,
    })

    expect(Reflect.getOwnPropertyDescriptor(ref, 'b')).toStrictEqual({
      configurable: true,
      enumerable: true,
      get: expect.any(Function),
      set: expect.any(Function),
    })

    delete ref.b
    expect(Reflect.getOwnPropertyDescriptor(ref, 'b')).toBeUndefined()

    update({})
    expect(Reflect.getOwnPropertyDescriptor(ref, 'a')).toBeUndefined()

    update({ a: 1, b: 2 })
    expect(Reflect.getOwnPropertyDescriptor(ref, 'a')).toStrictEqual({
      configurable: true,
      enumerable: true,
      get: expect.any(Function),
      set: expect.any(Function),
    })
    expect(Reflect.getOwnPropertyDescriptor(ref, 'b')).toStrictEqual({
      configurable: true,
      enumerable: true,
      get: expect.any(Function),
      set: expect.any(Function),
    })
  })

  it('should lazily access values when using `update`', () => {
    let aAccessed = false
    let bAccessed = false
    const [ref, update] = createRawRef({
      get a() {
        aAccessed = true
        return 1
      },
      get b() {
        bAccessed = true
        return 2
      },
    })

    expect(aAccessed).toBe(false)
    expect(bAccessed).toBe(false)

    expect(ref.a).toBe(1)

    expect(aAccessed).toBe(true)
    expect(bAccessed).toBe(false)

    aAccessed = false
    bAccessed = false

    update({
      get a() {
        aAccessed = true
        return 2
      },
      get b() {
        bAccessed = true
        return 3
      },
    })
    expect(aAccessed).toBe(false)
    expect(bAccessed).toBe(false)

    expect(ref.a).toBe(2)

    expect(aAccessed).toBe(true)
    expect(bAccessed).toBe(false)
  })

  it(
    'should eagerly access values and skip unchanged-key reactions when `lazy` is `false`',
    withEffectRoot(() => {
      let aAccessed = false
      let bAccessed = false
      const [ref, update] = createRawRef(
        {
          get a() {
            aAccessed = true
            return 1
          },
          get b() {
            bAccessed = true
            return 2
          },
        },
        { lazy: false },
      )

      expect(aAccessed).toBe(true)
      expect(bAccessed).toBe(true)

      const aStates: Array<number> = []
      const bStates: Array<number> = []
      $effect(() => {
        aStates.push(ref.a)
      })
      $effect(() => {
        bStates.push(ref.b)
      })

      flushSync()
      expect(aStates).toStrictEqual([1])
      expect(bStates).toStrictEqual([2])

      aAccessed = false
      bAccessed = false
      update({
        get a() {
          aAccessed = true
          return 1
        },
        get b() {
          bAccessed = true
          return 3
        },
      })
      expect(aAccessed).toBe(true)
      expect(bAccessed).toBe(true)

      flushSync()
      expect(aStates).toStrictEqual([1])
      expect(bStates).toStrictEqual([2, 3])
    }),
  )

  it('should handle arrays', () => {
    const [ref, update] = createRawRef([1, 2, 3])

    expect(ref).toStrictEqual([1, 2, 3])

    ref[0] = 4
    expect(ref).toStrictEqual([4, 2, 3])

    update([5, 6])
    expect(ref).toStrictEqual([5, 6])

    update([7, 8, 9])
    expect(ref).toStrictEqual([7, 8, 9])
  })

  it('should return `false` when deleting a property that does not exist', () => {
    const [ref] = createRawRef<Record<string, number>>({ a: 1, b: 2 })

    expect(Reflect.deleteProperty(ref, 'c')).toBe(false)
    expect(ref).toStrictEqual({ a: 1, b: 2 })
  })

  it('should handle shrinking an array by more than one entry at once', () => {
    // Regression for #10341: createQueries crashed with
    // `TypeError: can't delete property 'N': proxy deleteProperty handler returned false`
    // when two or more items were removed from the reactive array in a single update.
    const [ref, update] = createRawRef([1, 2, 3, 4, 5])

    expect(ref).toStrictEqual([1, 2, 3, 4, 5])

    update([1, 2])
    expect(ref).toStrictEqual([1, 2])

    update([1, 2, 3, 4])
    expect(ref).toStrictEqual([1, 2, 3, 4])

    update([])
    expect(ref).toStrictEqual([])
  })

  it('should behave like a regular object when not using `update`', () => {
    const [ref] = createRawRef<Record<string, unknown>>({ a: 1, b: 2 })

    expect(ref).toStrictEqual({ a: 1, b: 2 })

    ref.a = 3
    expect(ref).toStrictEqual({ a: 3, b: 2 })

    ref.b = 4
    expect(ref).toStrictEqual({ a: 3, b: 4 })

    ref.c = 5
    expect(ref).toStrictEqual({ a: 3, b: 4, c: 5 })

    ref.fn = () => 6
    expect(ref).toStrictEqual({ a: 3, b: 4, c: 5, fn: expect.any(Function) })
    expect((ref.fn as () => number)()).toBe(6)
  })
})
