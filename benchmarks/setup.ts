import { registerHooks } from 'node:module'

// Bundlers replace `process.env.NODE_ENV` with a constant. Reading it in Node is
// slow and was up to a fifth of a result. A server often loads the packages
// without a bundler, so its benchmarks keep reading it.
if (typeof window !== 'undefined') {
  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context)
      if (/\/packages\/[^/]+\/build\//.test(url) && result.source) {
        result.source = result.source
          .toString()
          .replaceAll('process.env.NODE_ENV', '"production"')
      }
      return result
    },
  })
}
