import { describe, expect, it } from 'vitest'
import {
  createBuildDiagnosticsSnapshot,
  isBuildDiagnosticsEnabled,
} from '../buildDiagnostics'

describe('build diagnostics', () => {
  it('only reports for the configured build environments', () => {
    expect(isBuildDiagnosticsEnabled({})).toBe(false)
    expect(
      isBuildDiagnosticsEnabled({ GITHUB_REPOSITORY: 'TanStack/query' }),
    ).toBe(false)
    expect(
      isBuildDiagnosticsEnabled({ GITHUB_REPOSITORY: 'yearn/yearn.fi' }),
    ).toBe(true)
    expect(
      isBuildDiagnosticsEnabled({
        GITHUB_REPOSITORY: 'TanStack/query',
        DOPPLER_PROJECT: 'yearn-fi',
      }),
    ).toBe(true)
    expect(
      isBuildDiagnosticsEnabled({
        GITHUB_REPOSITORY: 'TanStack/query',
        YEARN_GHA_APP_CONFIG: 'preview',
      }),
    ).toBe(true)

    expect(
      createBuildDiagnosticsSnapshot({
        GITHUB_REPOSITORY: 'yearn/yearn.fi',
        FOO: 'bar',
      }),
    ).toEqual({
      repository: 'yearn/yearn.fi',
      env: { GITHUB_REPOSITORY: { length: 14 }, FOO: { length: 3 } },
    })
  })
})
