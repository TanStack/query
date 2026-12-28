/**
 * Runs the packages' type tests against their published declarations:
 * `node check.mjs <path of tsc.js> [--entry-points]`.
 */
import { execFile } from 'node:child_process'
import {
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

const [compiler, entryPointsFlag] = process.argv.slice(2)
const { version } = readJson(path.join(compiler, '../../package.json'))

// Errors in the declarations of other libraries
const thirdPartyError = /^\S*node_modules\/(?!\.pnpm\/|@tanstack\/)/

/** Runs one compiler process, and reports its errors. */
async function build(args) {
  const { code, signal, stdout, stderr } = await promisify(execFile)(
    process.execPath,
    [compiler, '--build', '--force', '--pretty', 'false', ...args],
    { maxBuffer: Infinity },
  ).catch((failure) => failure)
  // An error's further lines are indented
  const allErrors = [...new Set(stdout.trim().split(/\n(?=\S)/))]
  const errors = allErrors.filter((error) => !thirdPartyError.test(error))
  // A compiler that crashed has no exit code, or writes to stderr
  const passed =
    code === undefined ||
    (code !== null && stderr === '' && stdout !== '' && errors.length === 0)
  if (!passed) {
    console.log(errors.join('\n') || `exit code ${code}, ${signal}`, stderr)
    process.exitCode = 1
  }
}

async function check(description, programs) {
  if (programs.length === 0) {
    throw new Error(`No ${description} found`)
  }
  console.log(`TypeScript ${version}: ${programs.length} ${description}`)
  const concurrency = 3
  if (Number.parseInt(version) >= 7) {
    await build([
      '--builders',
      `${concurrency}`,
      '--checkers',
      '1',
      ...programs,
    ])
  } else {
    // Older versions build one program at a time, on one core
    const remaining = [...programs]
    const buildRemaining = async () => {
      while (remaining.length > 0) {
        await build([remaining.pop()])
      }
    }
    await Promise.all(Array.from({ length: concurrency }, buildRemaining))
  }
}

/** Finds the declaration files in a package's `exports`. */
function declarations(value) {
  if (typeof value === 'string') {
    return /\.d\.[cm]?ts$/.test(value) ? [value] : []
  }
  return Object.values(value ?? {}).flatMap(declarations)
}

/** Finds the declaration files of the published entry points. */
function entryPoints() {
  const entries = []
  for (const name of Object.keys(readJson('package.json').dependencies)) {
    // Not published
    if (!name.startsWith('@tanstack/') || name.endsWith('/query-test-utils')) {
      continue
    }
    const directory = realpathSync(`node_modules/${name}`)
    const { exports } = readJson(path.join(directory, 'package.json'))
    const files = [...new Set(declarations(exports))]
    if (files.length === 0) {
      throw new Error(`No published declarations found in ${name}`)
    }
    entries.push(...files.map((file) => path.join(directory, file)))
  }
  return entries
}

function writeProgram(name, files) {
  const program = `programs/${name}`
  mkdirSync(program, { recursive: true })
  writeFileSync(
    `${program}/tsconfig.json`,
    JSON.stringify({ extends: path.resolve('tests/tsconfig.json'), files }),
  )
  return program
}

// pnpm also links every package here, where TypeScript finds packages that the
// importing package does not list as a dependency. Other package managers, and
// strict pnpm installs, do not, so an undeclared dependency has to be an error.
rmSync('node_modules/.pnpm/node_modules', { recursive: true, force: true })

await check('type test projects', globSync('tests/packages/*/tsconfig*.json'))

// The latest version also checks every entry point on its own: next to others, a
// declaration that one of them forgets to import can come from another.
if (entryPointsFlag) {
  const programs = entryPoints().map((file, index) =>
    writeProgram(index, [file]),
  )
  // This project's own dependencies would hide undeclared ones as well
  for (const link of globSync('node_modules/{[!.@]*,@*/*}', {
    exclude: ['node_modules/@types/node'],
  })) {
    rmSync(link, { recursive: true })
  }
  await check('entry points', programs)
} else {
  // Most packages have no type tests, so nothing else loads their declarations
  await check('program with all entry points', [
    writeProgram('all', entryPoints()),
  ])
}
