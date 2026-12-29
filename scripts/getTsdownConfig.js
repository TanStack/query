// @ts-check

// Query Core uses Promise.withResolvers().
export const browserTargets = [
  'chrome119',
  'firefox121',
  'edge119',
  'safari17.4',
  'ios17.4',
  'opera105',
]

/**
 * Declares functions and classes at module level with `const`. A minifier joins declarations that
 * follow each other, but only if they use the same keyword. The source keeps `function`, which is
 * easier to read and can have overloads. Rolldown already turns `class A {}` into `var A = class {}`.
 *
 * Like every `const`, a function can't be called at module level before its definition.
 * @returns {import('tsdown').Rolldown.Plugin}
 */
function constDeclarations() {
  return {
    name: 'const-declarations',
    renderChunk(code, { fileName }, _options, { magicString }) {
      if (!magicString || !fileName.endsWith('.js')) {
        return null
      }
      for (const node of this.parse(code).body) {
        if (
          node.type === 'VariableDeclaration' &&
          node.kind === 'var' &&
          node.declarations.every(
            ({ init }) => init?.type === 'ClassExpression',
          )
        ) {
          magicString.update(node.start, node.start + 'var'.length, 'const')
        } else if (
          node.type === 'FunctionDeclaration' &&
          node.id &&
          node.body &&
          !node.generator &&
          !/"ThisExpression"|"name":"arguments"/.test(JSON.stringify(node))
        ) {
          magicString
            .update(node.start, node.id.start, 'const ')
            .appendLeft(node.id.end, node.async ? ' = async ' : ' = ')
            .appendLeft(node.body.start, '=> ')
            .appendLeft(node.end, ';')
        }
      }
      return {
        code: magicString.toString(),
        map: magicString.generateMap({ hires: 'boundary' }).toString(),
      }
    },
  }
}

/**
 * @param {Object} opts - Options for building configurations.
 * @param {string[]} opts.entry - The entry array.
 * @returns {import('tsdown').UserConfig}
 */
export function getTsdownConfig(opts) {
  return {
    entry: opts.entry,
    format: 'esm',
    target: browserTargets,
    outDir: 'build',
    dts: true,
    fixedExtension: false,
    sourcemap: true,
    clean: true,
    inputOptions: { experimental: { nativeMagicString: true } },
    plugins: [constDeclarations()],
  }
}
