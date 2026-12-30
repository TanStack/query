import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

function measure(cwd) {
  const { stdout, status, error } = spawnSync(
    './node_modules/.bin/size-limit',
    ['--json'],
    {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  if (error) throw error

  const checks = JSON.parse(stdout)
  if (!Array.isArray(checks)) throw new Error(checks.error ?? stdout)
  const exceeded = checks.filter((check) => check.passed === false)
  if (status === 1 && exceeded.length > 0) {
    console.error(
      `Size limit exceeded in ${cwd}: ${exceeded.map((check) => check.name).join(', ')}`,
    )
  } else if (status !== 0) {
    throw new Error(`Size Limit failed in ${cwd}: ${stdout}`)
  }
  return {
    sizes: new Map(checks.map(({ name, size }) => [name, size])),
    status,
  }
}

function change(base, current) {
  if (current === undefined) return 'removed'
  if (base === undefined) return 'new'
  if (base === current) return '0 B (0%)'
  const bytes = current - base
  const sign = bytes > 0 ? '+' : ''
  const percent = base
    ? ` (${sign}${Number(((bytes / base) * 100).toFixed(2))}%)`
    : ''
  return `${sign}${bytes} B${percent}`
}

const base = measure(process.argv[2])
const pr = measure(process.cwd())
const rows = [
  '## size-limit report 📦',
  '',
  '| Path | Base (B) | PR (B) | Change |',
  '| --- | ---: | ---: | ---: |',
]
for (const name of new Set([...base.sizes.keys(), ...pr.sizes.keys()])) {
  const before = base.sizes.get(name)
  const after = pr.sizes.get(name)
  const label = name.replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ')
  rows.push(
    `| ${label} | ${before ?? '—'} | ${after ?? '—'} | ${change(before, after)} |`,
  )
}

console.log(rows.join('\n'))
appendFileSync(process.env.GITHUB_OUTPUT, 'measured=true\n')
process.exitCode = pr.status
