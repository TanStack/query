import { MutationCache as MutationCacheOrigin } from '@tanstack/query-core'
import { MutationCache } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue-demi'

describe('MutationCache', () => {
  beforeEach(() => {
    vi.spyOn(MutationCacheOrigin.prototype, 'find')
    vi.spyOn(MutationCacheOrigin.prototype, 'findAll')
  })

  describe('find', () => {
    it('should properly unwrap parameters', () => {
      const mutationCache = new MutationCache()

      mutationCache.find({
        mutationKey: ref(['baz']),
      })

      expect(MutationCacheOrigin.prototype.find).toHaveBeenCalledWith({
        mutationKey: ['baz'],
      })
    })
  })

  describe('findAll', () => {
    it('should properly unwrap parameters', () => {
      const mutationCache = new MutationCache()

      mutationCache.findAll({
        mutationKey: ref(['baz']),
      })

      expect(MutationCacheOrigin.prototype.findAll).toHaveBeenCalledWith({
        mutationKey: ['baz'],
      })
    })
  })
})
