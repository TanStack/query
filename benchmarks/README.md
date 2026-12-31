# Benchmarks

Benchmarks for `query-core` and `react-query`. The [workflow](../.github/workflows/benchmarks.yml) runs them on [CodSpeed](https://codspeed.io), which compares a pull request with its base branch.

- `cpu/`: the estimated time of one call, from its instructions and cache misses
- `memory/`: the memory that is still in use after one call

## Run them

```bash
pnpm nx run @benchmarks/query:test:perf
```

This builds both packages and shows that all benchmarks work, but the times are too rough to compare. On Linux, CodSpeed's [CLI](https://codspeed.io/docs/cli) measures like the workflow:

```bash
cd benchmarks
NODE_OPTIONS=--disable-wasm-trap-handler codspeed run --mode simulation -- node node_modules/vitest/vitest.mjs bench cpu
```

## Add a benchmark

- Take a situation from a real app, with a realistic amount of data. Do not add a second benchmark for the same question.
- Write one file with one benchmark. CodSpeed identifies it by its path and name, so its history starts again after a change of either.
- `prepare` creates new state for every call, `run` is measured, and `verify` throws if `run` did not do its work.
- Time only passes in `flushMicrotasks`, and timers never fire.
- With a `window`, `process.env.NODE_ENV` is a constant in our packages, like in a bundled app. Benchmarks with `@vitest-environment node` read it like a server that does not bundle them.
- In `memory/`, `prepare` empties the client of the last call instead of creating another one. V8 stores equal `Map` keys only once, so the query hashes would not count while the last client is still alive.
- In `cpu/`, let one call take about 1 ms on your machine and create less than 4 MB of objects. V8 collects garbage after that, and a small change could move the collection into the measurement or out of it.
- In `memory/`, pass `'minor'` to include garbage that only a full collection frees. The limit of 4 MB applies here, too.

## Read a result

- The same code gives almost the same result in every run. An unrelated change can still move a CPU result by up to 3 %, because it moves code and data in memory, which changes the cache misses.
- CodSpeed only reports changes above a threshold on a pull request, which is 10 % by default. Its comparison of two runs also shows the smaller ones.
- The flame graph on CodSpeed shows instructions and cache misses separately. If only the cache misses changed, the code is not doing more work.
- V8 does not optimize functions in this measurement. A change that only helps optimized code does not show up.
