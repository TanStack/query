# Benchmarks

These benchmarks measure `query-core` and `react-query`. The [workflow](../.github/workflows/benchmarks.yml) runs them on
[CodSpeed](https://codspeed.io), which compares a pull request that changes these packages with its base branch.

| Folder    | Result                                                             | CodSpeed instrument |
| --------- | ------------------------------------------------------------------ | ------------------- |
| `cpu/`    | Estimated time, from the instructions and cache misses of one call | Simulation          |
| `memory/` | Memory that is still in use after one call                         | Memory              |

## Run them

```bash
pnpm nx run @benchmarks/query:test:perf
```

This builds both packages and runs every benchmark with Vitest. It shows that they work, but the times depend on your machine.

For the numbers that CodSpeed reports, use its [CLI](https://codspeed.io/docs/cli) on Linux. It needs `codspeed auth login`, uploads the results, and asks for `sudo` in memory mode.

```bash
pnpm nx run-many -p @tanstack/query-core @tanstack/react-query -t build
cd benchmarks
export NODE_OPTIONS=--disable-wasm-trap-handler
codspeed run --mode simulation -- node node_modules/vitest/vitest.mjs bench structural-sharing
codspeed run --mode memory -- node node_modules/vitest/vitest.mjs bench memory/query-core
```

## How a benchmark is measured

- CodSpeed calls the function seven times to warm it up. The eighth call is the result.
- `prepare` creates new state before every call and `verify` checks the outcome after it. Neither is part of the result.
- Every file runs in its own process, because benchmarks in the same process change each other's results.
- `Date.now()` always returns the same time and timers never fire. Pass a new `updatedAt` whenever `setQueryData` changes a mounted query. With equal dates, Query skips work that it does in an app.
- V8 compiles functions the same way in every run, but does not optimize them. A change that only helps optimized code does not show up.
- The result in `memory/` is CodSpeed's “Peak Allocated Memory”. It only counts memory from `malloc`, which V8 does not use for JavaScript objects. `memoryBenchmark` therefore collects garbage after `run` and allocates a buffer that is as large as the objects that are left.

## Read a result

- The same code executes the same number of instructions in every run, to within about 0.1 %. The number of cache misses also depends on the addresses of code and data, which any change can move. Without a cause in the code, a CPU result therefore usually moves by less than 1 %, at most by about 3 %.
- The flame graph on CodSpeed shows instructions and cache misses separately. If only the cache misses changed, the code is not doing more work.
- A memory result moves by less than 1 % without a cause in the code.
- CodSpeed fails the check of a pull request if a result gets worse than the [regression threshold](https://codspeed.io/docs/features/customization), which is 10 % unless the project or the benchmark has its own setting. Smaller changes are only visible on the page of the run.

## Add a benchmark

- Take a situation from a real app, with a realistic amount of data. Do not add a second benchmark for the same question.
- Write one file with one `benchmark` (or `memoryBenchmark`). Its path and name identify it in CodSpeed: after a change of either, its history starts again.
- Let `verify` fail if the work was not done.
- In `cpu/`, let one call take about 1 ms on your machine.
- In `cpu/`, and in `memory/` with a `minor` collection, create less than 4 MB of objects per call. V8 collects garbage after that, and a small change could move the collection into the measurement or out of it.
- Measure the same code twice to check that the result is stable.
