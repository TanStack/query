/**
 * Checks the packages with one `typescriptXY` of package.json:
 * `node run-installed.mjs XY [--entry-points]`. It runs `check.mjs` in a copy of
 * this project outside the repository, whose `@tanstack/*` dependencies are
 * installed like packages from the registry instead of being links to
 * `packages/*`.
 */
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = '../../../'
const { name, dependencies } = JSON.parse(readFileSync('package.json', 'utf8'))

/**
 * Copies the type tests and the tsconfigs of their packages into `tests/`, which
 * `pnpm deploy` takes along. Tests of things a package does not export are named
 * `*.internal.test-d.*` and stay out. The Angular packages support fewer
 * TypeScript versions, and `integrations/angular/types-*` check them.
 */
function collectTests() {
  rmSync('tests', { recursive: true, force: true })
  for (const file of globSync('packages/*/{src,tests}/**/*.test-d.{ts,tsx}', {
    cwd: root,
    exclude: ['packages/angular-*', '**/*.internal.test-d.*'],
  })) {
    cpSync(root + file, `tests/${file}`)
    const directory = `packages/${file.split(path.sep)[1]}`
    for (const tsconfig of globSync(`${directory}/tsconfig*.json`, {
      cwd: root,
      exclude: ['**/tsconfig.prod.json'],
    })) {
      cpSync(root + tsconfig, `tests/${tsconfig}`)
    }
  }

  const tsconfig = JSON.parse(readFileSync(`${root}tsconfig.json`, 'utf8'))
  // The condition resolves the packages to their sources
  delete tsconfig.compilerOptions.customConditions
  tsconfig.compilerOptions.skipLibCheck = false
  writeFileSync('tests/tsconfig.json', JSON.stringify(tsconfig))
}

function run(command, args, options) {
  const { error, status } = spawnSync(command, args, {
    stdio: 'inherit',
    ...options,
  })
  if (error) {
    throw error
  }
  return status ?? 1
}

/** Fails if a package is still a link into the repository. */
function assertInstalled(copy) {
  const nodeModules = path.join(copy, 'node_modules')
  for (const dependency of Object.keys(dependencies)) {
    const location = realpathSync(path.join(nodeModules, dependency))
    if (!location.startsWith(nodeModules + path.sep)) {
      throw new Error(`${dependency} is not installed: it links to ${location}`)
    }
  }
}

const [version, ...args] = process.argv.slice(2)
const compiler = realpathSync(`node_modules/typescript${version}/lib/tsc.js`)

collectTests()

const directory = realpathSync(mkdtempSync(path.join(tmpdir(), 'query-types-')))
const copy = path.join(directory, 'project')
try {
  // The compilers are dev dependencies, which the copy does not get: a package
  // with a peer dependency on TypeScript can only be deployed next to one version
  process.exitCode = run('pnpm', ['--filter', name, 'deploy', '--prod', copy])
  if (process.exitCode === 0) {
    assertInstalled(copy)
    process.exitCode = run(process.execPath, ['check.mjs', compiler, ...args], {
      cwd: copy,
    })
  }
} finally {
  rmSync(directory, { recursive: true, force: true })
}
