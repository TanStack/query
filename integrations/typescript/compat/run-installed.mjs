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
 * Copies the tests, their helpers, and the tsconfigs of their packages into
 * `tests/`, which `pnpm deploy` takes along. Tests of things a package does not
 * export are named `*.internal.test.*` or `*.internal.test-d.*` and stay out. The
 * tests of the ESLint plugin and the devtools import their sources. The Angular
 * packages support fewer TypeScript versions, and `integrations/angular/types-*`
 * check them.
 */
function collectTests() {
  rmSync('tests', { recursive: true, force: true })
  const directories = new Set()
  for (const file of globSync(
    'packages/*/{test-setup.ts,{src/**/__tests__,tests}/**/*.{ts,tsx}}',
    {
      cwd: root,
      exclude: [
        'packages/{angular-*,eslint-plugin-query,*-devtools}',
        '**/*.internal.{test,test-d}.*',
      ],
    },
  )) {
    cpSync(root + file, `tests/${file}`)
    directories.add(`packages/${file.split(path.sep)[1]}`)
  }
  for (const directory of directories) {
    for (const file of globSync(`${directory}/tsconfig*.json`, {
      cwd: root,
      exclude: ['**/tsconfig.prod.json'],
    })) {
      const tsconfig = JSON.parse(readFileSync(root + file, 'utf8'))
      // The older versions would check a referenced package again each time
      delete tsconfig.references
      writeFileSync(`tests/${file}`, JSON.stringify(tsconfig))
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
