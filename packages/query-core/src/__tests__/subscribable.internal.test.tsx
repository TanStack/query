import { describe, expect, it, vi } from 'vitest'
import { Subscribable } from '../subscribable'

type Listener = () => void

class SubscribableTest extends Subscribable<Listener> {
  onSubscribeSpy = vi.fn<() => void>()
  destroySpy = vi.fn<() => void>()

  protected override onSubscribe(): void {
    this.onSubscribeSpy()
  }

  protected override destroy(): void {
    this.destroySpy()
  }
}

describe('Subscribable', () => {
  it('should call onSubscribe when a listener subscribes', () => {
    const subscribable = new SubscribableTest()

    subscribable.subscribe(() => undefined)
    expect(subscribable.onSubscribeSpy).toHaveBeenCalledTimes(1)
    expect(subscribable.destroySpy).toHaveBeenCalledTimes(0)
  })

  it('should call onSubscribe only for the first listener and destroy only after the last one', () => {
    const subscribable = new SubscribableTest()

    const unsubscribe1 = subscribable.subscribe(() => undefined)
    const unsubscribe2 = subscribable.subscribe(() => undefined)
    expect(subscribable.onSubscribeSpy).toHaveBeenCalledTimes(1)

    unsubscribe1()
    unsubscribe1()
    expect(subscribable.destroySpy).toHaveBeenCalledTimes(0)

    unsubscribe2()
    unsubscribe2()
    expect(subscribable.destroySpy).toHaveBeenCalledTimes(1)
  })

  it('should call destroy when the only listener unsubscribes', () => {
    const subscribable = new SubscribableTest()

    const unsubscribe = subscribable.subscribe(() => undefined)
    unsubscribe()
    expect(subscribable.destroySpy).toHaveBeenCalledTimes(1)
  })

  it('should return `false` from hasListeners when there are no listeners', () => {
    const subscribable = new SubscribableTest()

    expect(subscribable.hasListeners()).toBe(false)
  })

  it('should return `true` from hasListeners while a listener is subscribed', () => {
    const subscribable = new SubscribableTest()

    subscribable.subscribe(() => undefined)
    expect(subscribable.hasListeners()).toBe(true)
  })

  it('should return `false` from hasListeners after the last listener unsubscribes', () => {
    const subscribable = new SubscribableTest()

    const unsubscribe = subscribable.subscribe(() => undefined)
    unsubscribe()
    expect(subscribable.hasListeners()).toBe(false)
  })

  it('should still have listeners while at least one remains subscribed', () => {
    const subscribable = new SubscribableTest()

    const unsubscribe1 = subscribable.subscribe(() => undefined)
    subscribable.subscribe(() => undefined)

    unsubscribe1()
    expect(subscribable.hasListeners()).toBe(true)
  })

  it('should deduplicate the same listener reference', () => {
    const subscribable = new SubscribableTest()
    const listener = () => undefined

    subscribable.subscribe(listener)
    subscribable.subscribe(listener)
    expect(subscribable.hasListeners()).toBe(true)

    const unsubscribe = subscribable.subscribe(listener)
    unsubscribe()
    expect(subscribable.hasListeners()).toBe(false)
  })

  it('should keep a stable subscribe reference when destructured', () => {
    const subscribable = new SubscribableTest()
    const { subscribe } = subscribable

    const unsubscribe = subscribe(() => undefined)

    expect(subscribable.onSubscribeSpy).toHaveBeenCalledTimes(1)
    expect(subscribable.hasListeners()).toBe(true)

    unsubscribe()
    expect(subscribable.hasListeners()).toBe(false)
  })

  it('should call a listener passed to listen once per flush and without arguments', async () => {
    const subscribable = new Subscribable<(value: number) => void>()
    const update = (value: number) =>
      subscribable['listeners'].forEach((listener) => listener(value))
    const listener = vi.fn<(...args: Array<unknown>) => void>()
    const { listen } = subscribable

    const unsubscribe = listen(listener)
    update(1)
    update(2)
    expect(listener).not.toHaveBeenCalled()

    await Promise.resolve()
    expect(listener.mock.calls).toStrictEqual([[]])

    update(3)
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(2)

    update(4)
    unsubscribe()
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(subscribable.hasListeners()).toBe(false)
  })
})
