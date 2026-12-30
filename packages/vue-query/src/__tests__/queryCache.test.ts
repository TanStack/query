import { QueryCache as QueryCacheOrigin } from '@tanstack/query-core'
import { QueryCache } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue-demi'

describe('QueryCache', () => {
  beforeEach(() => {
    vi.spyOn(QueryCacheOrigin.prototype, 'find')
    vi.spyOn(QueryCacheOrigin.prototype, 'findAll')
  })

  describe('find', () => {
    it('should properly unwrap parameters', () => {
      const queryCache = new QueryCache()

      queryCache.find({
        queryKey: ['foo', ref('bar')],
      })

      expect(QueryCacheOrigin.prototype.find).toHaveBeenCalledWith({
        queryKey: ['foo', 'bar'],
      })
    })
  })

  describe('findAll', () => {
    it('should properly unwrap two parameters', () => {
      const queryCache = new QueryCache()

      queryCache.findAll({
        queryKey: ['foo', ref('bar')],
      })

      expect(QueryCacheOrigin.prototype.findAll).toHaveBeenCalledWith({
        queryKey: ['foo', 'bar'],
      })
    })

    it('should default to empty filters', () => {
      const queryCache = new QueryCache()

      queryCache.findAll()

      expect(QueryCacheOrigin.prototype.findAll).toHaveBeenCalledWith({})
    })
  })
})
