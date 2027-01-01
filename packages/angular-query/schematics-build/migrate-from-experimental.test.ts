import { describe, expect, it } from 'vitest'
import packageJson from '../package.json' with { type: 'json' }
import {
  SchematicTestRunner,
  Tree,
  devtoolsPackage,
  queryCollection,
} from './test-utils'

// cspell:ignore packagr analogjs

function setup(source: string) {
  const runner = new SchematicTestRunner(packageJson.name, queryCollection)
  const tree = Tree.empty()
  tree.create('/src/app.ts', source)
  tree.create(
    '/package.json',
    JSON.stringify({
      dependencies: { '@tanstack/angular-query-experimental': '^5.0.0' },
    }),
  )
  const warnings: Array<string> = []
  const messages: Array<string> = []
  runner.logger.subscribe((entry) => {
    if (entry.level === 'warn') warnings.push(entry.message)
    if (entry.level === 'info') messages.push(entry.message)
  })
  return { runner, tree, warnings, messages }
}

describe('migrate-from-experimental', () => {
  it('should migrate aliases, factories, spreads, filters, helpers and dependencies idempotently', async () => {
    const { runner, tree } =
      setup(`import { QueryClient as Client, provideAngularQuery as provide, injectQueryClient as client, injectIsFetching } from '@tanstack/angular-query-experimental';
import { withDevtools } from '@tanstack/angular-query-experimental/devtools/production';
const providers = [...provide(new Client(), withDevtools())];
const qc = client();
const count = injectIsFetching({ queryKey: ['todos'] });
function unrelated(provide: any, client: any) { provide(new Client()); client(); }
`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain('provideTanStackQuery as provide')
    expect(output).toContain(
      'providers = [provide(() => new Client(), withDevtools())]',
    )
    expect(output).toContain('inject(Client)')
    expect(output).toContain("import { inject } from '@angular/core'")
    expect(output).not.toContain('migrationCore')
    expect(output).not.toContain('injectQueryClient')
    expect(output).toContain(
      "injectIsFetching(() => ({ queryKey: ['todos'] }))",
    )
    expect(output).toContain('provide(new Client()); client();')
    expect(output).toContain(`${devtoolsPackage.name}/production`)
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies,
    ).toStrictEqual({
      [packageJson.name]: `^${packageJson.version}`,
      [devtoolsPackage.name]: `^${devtoolsPackage.version}`,
    })
    expect(runner.tasks).toHaveLength(1)
    const again = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      result,
    )
    expect(again.readContent('/src/app.ts')).toBe(output)
    expect(runner.tasks).toHaveLength(0)
  })

  it('should handle namespaces without touching shadowed bindings or existing factories', async () => {
    const { runner, tree } =
      setup(`import * as query from '@tanstack/angular-query-experimental';
query.provideAngularQuery(new query.QueryClient());
query.provideTanStackQuery(() => new query.QueryClient());
query.injectQueryClient();
function other(query: any) { query.provideAngularQuery(new query.QueryClient()); }
`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { skipInstall: true },
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(
      output.match(
        /query.provideTanStackQuery\(\(\) => new query.QueryClient\(\)\)/g,
      ),
    ).toHaveLength(2)
    expect(output).toContain(
      'function other(query: any) { query.provideAngularQuery(new query.QueryClient()); }',
    )
    expect(runner.tasks).toHaveLength(0)
  })

  it('should generate ordinary named imports when neither API is imported', async () => {
    const { runner, tree } =
      setup(`import { injectQueryClient } from '@tanstack/angular-query-experimental';
const client = injectQueryClient();`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain("import { inject } from '@angular/core';")
    expect(output).toContain(
      `import { QueryClient } from '${packageJson.name}';`,
    )
    expect(output).toContain('const client = inject(QueryClient);')
    expect(output).not.toContain('import {  }')
  })

  it('should reuse existing aliased and namespace imports', async () => {
    const { runner, tree } =
      setup(`import { inject as angularInject } from '@angular/core';
import * as query from '@tanstack/angular-query-experimental';
const client = query.injectQueryClient();`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain('const client = angularInject(query.QueryClient);')
    expect(output.match(/import /g)).toHaveLength(2)
  })

  it('should add readable aliases when existing imports are shadowed', async () => {
    const { runner, tree } = setup(`import { inject } from '@angular/core';
import { QueryClient, injectQueryClient } from '@tanstack/angular-query-experimental';
function example(inject: unknown, QueryClient: unknown) { return injectQueryClient(); }
const client = injectQueryClient();`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain(
      "import { inject as angularInject } from '@angular/core';",
    )
    expect(output).toContain(
      `import { QueryClient as TanStackQueryClient } from '${packageJson.name}';`,
    )
    expect(output).toContain('return angularInject(TanStackQueryClient)')
    expect(output).toContain('const client = inject(QueryClient);')
    expect(output).not.toContain('import {  }')
    const again = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      result,
    )
    expect(again.readContent('/src/app.ts')).toBe(output)
  })

  it('should not use type-only imports as runtime values and avoid alias collisions', async () => {
    const { runner, tree } =
      setup(`import type { QueryClient } from '@tanstack/angular-query-experimental';
import { injectQueryClient } from '@tanstack/angular-query-experimental';
const TanStackQueryClient = 'occupied';
const client = injectQueryClient();`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain(
      `import { QueryClient as TanStackQueryClient2 } from '${packageJson.name}';`,
    )
    expect(output).toContain('const client = inject(TanStackQueryClient2);')
  })

  it('should report ambiguous changes and preserve imperative error options', async () => {
    const { runner, tree, warnings } =
      setup(`import { provideTanStackQuery, injectQueries, injectIsMutating } from '@tanstack/angular-query-experimental';
provideTanStackQuery(client);
injectQueries(options, injector);
injectIsMutating(filters);
query.refetch({ throwOnError: true });
`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).toContain(
      'provideTanStackQuery(client)',
    )
    expect(result.readContent('/src/app.ts')).toContain(
      'query.refetch({ throwOnError: true })',
    )
    expect(warnings.join('\n')).toContain('Client reference')
    expect(warnings.join('\n')).toContain('runInInjectionContext')
    expect(warnings.join('\n')).toContain('activity filter')
  })

  it.each([false, true])(
    'should wrap ambiguous client references only when unsafe wrapping is %s and warn about each conversion',
    async (unsafeWrapClientReferences) => {
      const { runner, tree, warnings } =
        setup(`import { provideAngularQuery as provide, QueryClient } from '@tanstack/angular-query-experimental';
import * as query from '@tanstack/angular-query-experimental';
provide(client);
query.provideTanStackQuery(clients.current);
provide(CLIENT_TOKEN);
provide(createClient);
provide((() => client));
provide(new QueryClient());
function other(provide: any) { provide(client); }`)
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        { unsafeWrapClientReferences, skipInstall: true },
        tree,
      )
      const output = result.readContent('/src/app.ts')
      for (const argument of [
        'client',
        'clients.current',
        'CLIENT_TOKEN',
        'createClient',
      ])
        expect(output).toContain(
          `(${unsafeWrapClientReferences ? '() => ' : ''}${argument})`,
        )
      expect(output).toContain('provide((() => client))')
      expect(output).toContain('provide(() => new QueryClient())')
      expect(output).toContain(
        'function other(provide: any) { provide(client); }',
      )
      expect(
        warnings.filter((message) => message.includes('Unsafe conversion')),
      ).toHaveLength(unsafeWrapClientReferences ? 4 : 0)
      expect(
        warnings
          .filter((message) => message.includes('Unsafe conversion'))
          .every((message) => message.includes('injection tokens need')),
      ).toBe(true)
      const again = await runner.runSchematic(
        'migrate-from-experimental',
        { unsafeWrapClientReferences, skipInstall: true },
        result,
      )
      expect(again.readContent('/src/app.ts')).toBe(output)
    },
  )

  it.each([false, true])(
    'should consolidate core imports and dependencies only when requested: %s',
    async (migrateQueryCoreImports) => {
      const { runner, tree } =
        setup(`import { QueryClient as Client, type QueryKey } from '@tanstack/query-core';
import * as core from '@tanstack/query-core';
export { QueryCache } from '@tanstack/query-core';
import { provideTanStackQuery } from '@tanstack/angular-query';
provideTanStackQuery(new Client());
provideTanStackQuery(new core.QueryClient());
// @tanstack/query-core is re-exported by the Angular package.`)
      tree.overwrite(
        '/package.json',
        JSON.stringify({
          dependencies: {
            '@tanstack/query-core': '^5',
            [packageJson.name]: '^5.1.0',
          },
          devDependencies: { '@tanstack/query-core': '^5' },
        }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        { migrateQueryCoreImports },
        tree,
      )
      const output = result.readContent('/src/app.ts')
      const target = migrateQueryCoreImports
        ? packageJson.name
        : '@tanstack/query-core'
      const quote = migrateQueryCoreImports ? '"' : "'"
      expect(output).toContain(
        `import { QueryClient as Client, type QueryKey } from ${quote}${target}${quote}`,
      )
      expect(output).toContain(
        `import * as core from ${quote}${target}${quote}`,
      )
      expect(output).toContain(
        `export { QueryCache } from ${quote}${target}${quote}`,
      )
      expect(output).toContain(
        `${migrateQueryCoreImports ? '() => ' : ''}new Client()`,
      )
      const manifest = JSON.parse(result.readContent('/package.json'))
      expect(manifest.dependencies[packageJson.name]).toBe('^5.1.0')
      expect(manifest.dependencies['@tanstack/query-core']).toBe(
        migrateQueryCoreImports ? undefined : '^5',
      )
      expect(manifest.devDependencies?.['@tanstack/query-core']).toBe(
        migrateQueryCoreImports ? undefined : '^5',
      )
      expect(runner.tasks).toHaveLength(migrateQueryCoreImports ? 1 : 0)
      const again = await runner.runSchematic(
        'migrate-from-experimental',
        { migrateQueryCoreImports },
        result,
      )
      expect(again.readContent('/src/app.ts')).toBe(output)
      expect(runner.tasks).toHaveLength(0)
    },
  )

  it('should add Angular Query when replacing a dependency used only through core imports', async () => {
    const { runner, tree } = setup(
      `import type { QueryKey } from '@tanstack/query-core';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({ dependencies: { '@tanstack/query-core': '^5' } }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { migrateQueryCoreImports: true },
      tree,
    )
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies,
    ).toStrictEqual({ [packageJson.name]: `^${packageJson.version}` })
  })

  it.each([
    ['src/legacy.ts', `const core = import('@tanstack/query-core')`],
    ['src/runtime.cjs', `const core = require('@tanstack/query-core')`],
    [
      'src/wrapper.d.ts',
      `export type { QueryKey } from '@tanstack/query-core'`,
    ],
    ['src/subpath.ts', `import '@tanstack/query-core/unsupported'`],
    ['src/dynamic.ts', 'const core = import(`@tanstack/query-core/${entry}`)'],
  ])(
    'should retain core dependencies for remaining references in %s',
    async (path, source) => {
      const { runner, tree, warnings } = setup(
        `import { QueryClient } from '@tanstack/query-core';`,
      )
      tree.create(`/${path}`, source)
      tree.overwrite(
        '/package.json',
        JSON.stringify({ dependencies: { '@tanstack/query-core': '^5' } }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        { migrateQueryCoreImports: true },
        tree,
      )
      expect(result.readContent('/src/app.ts')).toContain(packageJson.name)
      expect(result.readContent(`/${path}`)).toBe(source)
      expect(
        JSON.parse(result.readContent('/package.json')).dependencies,
      ).toStrictEqual({
        '@tanstack/query-core': '^5',
        [packageJson.name]: `^${packageJson.version}`,
      })
      expect(warnings.join('\n')).toContain(`Keeping @tanstack/query-core`)
      expect(warnings.join('\n')).toContain(`/${path}`)
    },
  )

  describe('removed injector arguments', () => {
    const helpers = [
      'injectQuery',
      'injectInfiniteQuery',
      'injectMutation',
      'injectMutationState',
      'injectIsFetching',
      'injectIsMutating',
      'injectIsRestoring',
      'injectQueries',
    ]

    it.each(helpers)(
      'should warn for named, aliased and namespace calls to %s',
      async (helper) => {
        const args =
          helper === 'injectIsRestoring'
            ? '{ injector }'
            : helper === 'injectQueries'
              ? 'options, injector'
              : 'options, { injector }'
        const { runner, tree, warnings } =
          setup(`import { ${helper}, ${helper} as helper } from '@tanstack/angular-query-experimental';
import * as query from '@tanstack/angular-query-experimental';
${helper}(${args});
helper(${args});
query.${helper}(${args});`)
        const result = await runner.runSchematic(
          'migrate-from-experimental',
          {},
          tree,
        )
        const injectorWarnings = warnings.filter((warning) =>
          warning.includes('no longer accepts'),
        )
        expect(injectorWarnings).toHaveLength(3)
        expect(
          injectorWarnings.every(
            (warning) =>
              warning.includes(helper) &&
              warning.includes('runInInjectionContext'),
          ),
        ).toBe(true)
        expect(injectorWarnings[0]).toContain('/src/app.ts:3:')
        expect(injectorWarnings[0]).toContain(
          helper === 'injectQueries'
            ? 'old injector argument'
            : 'old options.injector',
        )
        expect(result.readContent('/src/app.ts')).toContain(`helper(${args})`)
      },
    )

    it.each(helpers)(
      'should not warn for current signatures or shadowed %s',
      async (helper) => {
        const args = helper === 'injectIsRestoring' ? '' : '() => ({})'
        const { runner, tree, warnings } =
          setup(`import { ${helper} } from '@tanstack/angular-query-experimental';
${helper}(${args});
function unrelated(${helper}: any) { ${helper}(options, { injector }); }`)
        await runner.runSchematic('migrate-from-experimental', {}, tree)
        expect(warnings).toStrictEqual([])
      },
    )

    it('should report undefined options, optional injector objects and spread arguments', async () => {
      const { runner, tree, warnings } =
        setup(`import { injectQuery, injectMutation, injectIsRestoring } from '@tanstack/angular-query-experimental';
injectQuery(options, undefined);
injectMutation(options, {});
injectIsRestoring(injectionOptions);
injectQuery(...args);`)
      await runner.runSchematic('migrate-from-experimental', {}, tree)
      expect(warnings).toHaveLength(4)
      expect(warnings[0]).toContain(
        'If it is undefined or contains no injector',
      )
      expect(warnings[3]).toContain('Review spread arguments to injectQuery')
    })

    it.each(['injectIsFetching', 'injectIsMutating'])(
      'should still wrap filters while warning about %s injector options',
      async (helper) => {
        const { runner, tree, warnings } =
          setup(`import { ${helper} } from '@tanstack/angular-query-experimental';
${helper}({}, { injector });`)
        const result = await runner.runSchematic(
          'migrate-from-experimental',
          {},
          tree,
        )
        expect(result.readContent('/src/app.ts')).toContain(
          `${helper}(() => ({}), { injector })`,
        )
        expect(warnings).toHaveLength(1)
        expect(warnings[0]).toContain('old options.injector')
      },
    )

    it.each([
      'InjectQueryOptions',
      'InjectInfiniteQueryOptions',
      'InjectMutationOptions',
      'InjectMutationStateOptions',
      'InjectIsFetchingOptions',
      'InjectIsMutatingOptions',
    ])('should flag removed %s types used by wrappers', async (name) => {
      const { runner, tree, warnings } =
        setup(`import type { ${name} as Options } from '@tanstack/angular-query-experimental';
import type * as query from '@tanstack/angular-query-experimental';
let options: Options;
let other: query.${name};`)
      await runner.runSchematic('migrate-from-experimental', {}, tree)
      expect(
        warnings.filter((warning) => warning.includes(`${name} was removed`)),
      ).toHaveLength(2)
    })
  })

  it('should preserve existing stable dependency versions and skip generated files', async () => {
    const { runner, tree } = setup(
      `export { injectQueries } from '@tanstack/angular-query-experimental/inject-queries-experimental';`,
    )
    const ignored = `import { injectQuery } from '@tanstack/angular-query-experimental';`
    tree.create('/node_modules/example/index.ts', ignored)
    tree.create('/dist/app.ts', ignored)
    tree.create('/.angular/cache/app.ts', ignored)
    tree.create('/.nx/cache/app.ts', ignored)
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        dependencies: {
          [packageJson.name]: '~99.0.0',
          '@tanstack/angular-query-experimental': '^5',
        },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).toContain(
      `from "${packageJson.name}"`,
    )
    expect(result.readContent('/node_modules/example/index.ts')).toBe(ignored)
    expect(result.readContent('/dist/app.ts')).toBe(ignored)
    expect(result.readContent('/.angular/cache/app.ts')).toBe(ignored)
    expect(result.readContent('/.nx/cache/app.ts')).toBe(ignored)
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies[
        packageJson.name
      ],
    ).toBe('~99.0.0')
  })
})

// These exercise the published collection, including dependency edits and diagnostics.
describe('migration regression coverage', () => {
  it.each([
    ['devtools', ''],
    ['devtools/production', '/production'],
    ['devtools-panel', '/devtools-panel'],
    ['devtools-panel/production', '/devtools-panel/production'],
  ])(
    'should move the %s entrypoint and install devtools',
    async (oldPath, newPath) => {
      const { runner, tree } =
        setup(`import * as tools from '@tanstack/angular-query-experimental/${oldPath}';
export * from '@tanstack/angular-query-experimental/${oldPath}';`)
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(result.readContent('/src/app.ts')).not.toContain(
        '@tanstack/angular-query-experimental',
      )
      expect(
        result
          .readContent('/src/app.ts')
          .match(new RegExp(`${devtoolsPackage.name}${newPath}`, 'g')),
      ).toHaveLength(2)
      expect(
        JSON.parse(result.readContent('/package.json')).dependencies[
          devtoolsPackage.name
        ],
      ).toBe(`^${devtoolsPackage.version}`)
      expect(runner.tasks).toHaveLength(1)
    },
  )

  it('should report unknown entrypoints instead of inventing an export', async () => {
    const { runner, tree, warnings } = setup(
      `import * as tools from '@tanstack/angular-query-experimental/devtools/panel';`,
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).toContain('/devtools/panel')
    expect(warnings.join('\n')).toContain(
      'Unrecognized experimental entrypoint',
    )
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies[
        devtoolsPackage.name
      ],
    ).toBeUndefined()
  })

  it('should rename provider references and report indirect helper uses without touching shadowed namespaces', async () => {
    const { runner, tree, warnings } =
      setup(`import * as query from '@tanstack/angular-query-experimental';
import { provideAngularQuery as provide, injectIsFetching } from '@tanstack/angular-query-experimental';
const provider = query.provideAngularQuery;
const otherProvider = query.provideQueryClient;
const client = query.injectQueryClient;
const aliased = provide;
const count = injectIsFetching;
function unrelated(query: any) { return query.provideAngularQuery; }`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const output = result.readContent('/src/app.ts')
    expect(output).toContain('const provider = query.provideTanStackQuery')
    expect(output).toContain('const otherProvider = query.provideTanStackQuery')
    expect(output).toContain('const client = query.injectQueryClient')
    expect(output).toContain(
      'function unrelated(query: any) { return query.provideAngularQuery; }',
    )
    expect(
      warnings.filter((message) => message.includes('provider reference')),
    ).toHaveLength(3)
    expect(warnings.join('\n')).toContain(
      'Replace this indirect reference with a function that calls inject(QueryClient)',
    )
    expect(warnings.join('\n')).toContain('callback-based filters')
  })

  it.each([
    ['provideIsRestoring', 'withPersistQueryClient'],
    ['queryFeature', 'supported with* features'],
    ['QueryFeatures', 'non-generic QueryFeature'],
    ['DevtoolsFeature', 'non-generic QueryFeature'],
    ['PersistQueryClientFeature', 'non-generic QueryFeature'],
    ['CreateBaseQueryOptions', 'CreateQueryOptions'],
  ])(
    'should report removed %s imports, namespace references and re-exports',
    async (name, guidance) => {
      const { runner, tree, warnings } =
        setup(`import { ${name} as legacy } from '@tanstack/angular-query-experimental';
import * as query from '@tanstack/angular-query-experimental';
export { ${name} } from '@tanstack/angular-query-experimental';
type Used = typeof query.${name};`)
      await runner.runSchematic('migrate-from-experimental', {}, tree)
      const removed = warnings.filter((message) =>
        message.includes(`${name} was removed`),
      )
      expect(removed).toHaveLength(3)
      expect(removed.every((message) => message.includes(guidance))).toBe(true)
    },
  )

  it('should report generic QueryFeature references through aliases and namespaces', async () => {
    const { runner, tree, warnings } =
      setup(`import type { QueryFeature as Feature } from '@tanstack/angular-query-experimental';
import type * as query from '@tanstack/angular-query-experimental';
let named: Feature<'Devtools'>;
let namespace: query.QueryFeature<'PersistQueryClient'>;
let supported: Feature;`)
    await runner.runSchematic('migrate-from-experimental', {}, tree)
    expect(warnings).toHaveLength(2)
    expect(
      warnings.every((message) =>
        message.includes('QueryFeature is no longer generic'),
      ),
    ).toBe(true)
  })

  it('should preserve type-only provider specifiers when renaming imports', async () => {
    const { runner, tree } =
      setup(`import { type provideAngularQuery } from '@tanstack/angular-query-experimental';
type Provider = typeof provideAngularQuery;`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).toContain(
      'type provideTanStackQuery as provideAngularQuery',
    )
  })

  it('should limit option diagnostics to observer options, client defaults and devtools injection dependencies', async () => {
    const { runner, tree, warnings } =
      setup(`import { injectQuery as query, mutationOptions, QueryClient } from '@tanstack/angular-query-experimental';
import { withDevtools as tools } from '@tanstack/angular-query-experimental/devtools';
query(() => ({ throwOnError: true, meta: { throwOnError: true } }));
mutationOptions({ throwOnError: true });
new QueryClient({ defaultOptions: { queries: { throwOnError: true }, mutations: { throwOnError: true } } });
tools(() => ({}), { deps: [Manager] });
result.refetch({ throwOnError: true });
result.fetchNextPage({ throwOnError: true });
const unrelated = { deps: [], throwOnError: true };
function shadowed(query: any, tools: any) { query(() => ({ throwOnError: true })); tools(() => ({}), { deps: [] }); }`)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(
      warnings.filter((message) => message.includes('Observer throwOnError')),
    ).toHaveLength(4)
    expect(
      warnings.filter((message) =>
        message.includes('withDevtools no longer accepts deps'),
      ),
    ).toHaveLength(1)
    expect(warnings).toHaveLength(5)
    expect(result.readContent('/src/app.ts')).toContain(
      'result.refetch({ throwOnError: true })',
    )
    expect(result.readContent('/src/app.ts')).toContain(
      'const unrelated = { deps: [], throwOnError: true }',
    )
  })

  it('should find returned observer options without treating nested functions as option factories', async () => {
    const { runner, tree, warnings } =
      setup(`import { injectInfiniteQuery, injectMutation } from '@tanstack/angular-query-experimental';
injectInfiniteQuery(() => { const unrelated = () => ({ throwOnError: true }); return { throwOnError: true }; });
injectMutation(() => condition ? { throwOnError: true } : ({ throwOnError: true } as any));`)
    await runner.runSchematic('migrate-from-experimental', {}, tree)
    expect(warnings).toHaveLength(3)
    expect(
      warnings.every((message) => message.includes('Observer throwOnError')),
    ).toBe(true)
  })

  it('should replace peer and optional dependencies while preserving existing ranges and unrelated manifest formatting', async () => {
    const { runner, tree, warnings } = setup(
      `import { injectQuery } from '@tanstack/angular-query-experimental';`,
    )
    tree.overwrite(
      '/package.json',
      '{\r\n    "name": "library",\r\n    "peerDependencies": {\r\n        "@tanstack/angular-query-experimental": "^5",\r\n        "@tanstack/angular-query": "~99.0.0"\r\n    },\r\n    "optionalDependencies": { "@tanstack/angular-query-experimental": "^5" },\r\n    "peerDependenciesMeta": { "@tanstack/angular-query-experimental": { "optional": true } }\r\n}\r\n',
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    const text = result.readContent('/package.json')
    const pkg = JSON.parse(text)
    expect(text).toContain('    "name": "library",\r\n')
    expect(pkg.peerDependencies).toStrictEqual({
      [packageJson.name]: '~99.0.0',
    })
    expect(pkg.optionalDependencies).toStrictEqual({
      [packageJson.name]: `^${packageJson.version}`,
    })
    expect(warnings.join('\n')).toContain('Rename peerDependenciesMeta')
    expect(runner.tasks).toHaveLength(1)
  })

  it('should use inherited build/test configurations, follow local imports, and update library manifests', async () => {
    const legacy = `import { injectQuery } from '@tanstack/angular-query-experimental';`
    const { runner, tree } = setup(legacy)
    tree.create(
      '/angular.json',
      JSON.stringify({
        version: 1,
        projects: {
          app: {
            projectType: 'application',
            root: '',
            sourceRoot: 'src',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: { tsConfig: 'tsconfig.app.json' },
                configurations: {
                  production: { tsConfig: 'tsconfig.production.json' },
                },
              },
              test: {
                builder: '@angular/build:unit-test',
                options: { tsConfig: 'tsconfig.spec.json' },
              },
            },
          },
          lib: {
            projectType: 'library',
            root: 'projects/lib',
            sourceRoot: 'projects/lib/src',
            architect: {
              build: {
                builder: '@angular/build:ng-packagr',
                options: { tsConfig: 'projects/lib/tsconfig.lib.json' },
              },
            },
          },
        },
      }),
    )
    tree.create(
      '/tsconfig.json',
      JSON.stringify({ compilerOptions: { moduleResolution: 'node' } }),
    )
    tree.create(
      '/tsconfig.app.json',
      JSON.stringify({
        extends: './tsconfig.json',
        files: ['src/main.ts'],
        include: [],
      }),
    )
    tree.create(
      '/tsconfig.spec.json',
      JSON.stringify({
        extends: './tsconfig.json',
        include: ['src/**/*.spec.ts'],
        exclude: ['src/ignored.spec.ts'],
      }),
    )
    tree.create(
      '/tsconfig.production.json',
      JSON.stringify({ files: ['production/app.ts'] }),
    )
    tree.create('/src/main.ts', `import './app'; import '../shared/query';`)
    tree.create('/shared/query.ts', legacy)
    tree.create('/src/app.spec.ts', legacy)
    tree.create('/src/ignored.spec.ts', legacy)
    tree.create('/src/orphan.ts', legacy)
    tree.create('/production/app.ts', legacy)
    tree.create(
      '/projects/lib/tsconfig.lib.json',
      JSON.stringify({
        extends: '../../tsconfig.json',
        include: ['src/**/*.ts'],
      }),
    )
    tree.create(
      '/projects/lib/src/lib.ts',
      `export { injectDevtoolsPanel } from '@tanstack/angular-query-experimental/devtools-panel';`,
    )
    tree.create(
      '/projects/lib/package.json',
      JSON.stringify({
        peerDependencies: { '@tanstack/angular-query-experimental': '^5' },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    for (const path of [
      '/src/app.ts',
      '/shared/query.ts',
      '/src/app.spec.ts',
      '/production/app.ts',
    ])
      expect(result.readContent(path)).toContain(packageJson.name)
    expect(result.readContent('/src/ignored.spec.ts')).toBe(legacy)
    expect(result.readContent('/src/orphan.ts')).toBe(legacy)
    expect(result.readContent('/projects/lib/src/lib.ts')).toContain(
      `${devtoolsPackage.name}/devtools-panel`,
    )
    expect(
      JSON.parse(result.readContent('/projects/lib/package.json'))
        .peerDependencies,
    ).toStrictEqual({
      [packageJson.name]: `^${packageJson.version}`,
      [devtoolsPackage.name]: `^${devtoolsPackage.version}`,
    })
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies[
        devtoolsPackage.name
      ],
    ).toBeUndefined()
    expect(runner.tasks).toHaveLength(1)
    const again = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      result,
    )
    expect(again.readContent('/projects/lib/src/lib.ts')).toBe(
      result.readContent('/projects/lib/src/lib.ts'),
    )
    expect(runner.tasks).toHaveLength(0)
  })

  it.each([false, true])(
    'should discover Nx libraries from project.json alongside an Angular workspace: %s',
    async (angularWorkspace) => {
      const legacy = `import { QueryClient } from '@tanstack/angular-query-experimental';`
      const { runner, tree, warnings } = setup(legacy)
      tree.create('/nx.json', '{}')
      // oxlint-disable-next-line vitest-js/no-conditional-in-test -- The parameter selects setup/actions; every case runs the assertions.
      if (angularWorkspace)
        tree.create(
          '/angular.json',
          JSON.stringify({
            version: 1,
            projects: {
              app: { projectType: 'application', root: '', sourceRoot: 'src' },
            },
          }),
        )
      else
        tree.create('/src/project.json', JSON.stringify({ sourceRoot: 'src' }))
      tree.create(
        '/libs/data/project.json',
        JSON.stringify({
          sourceRoot: 'libs/data/src',
          targets: {
            build: {
              executor: '@nx/angular:ng-packagr-lite',
              options: { tsConfig: 'libs/data/tsconfig.lib.json' },
            },
          },
        }),
      )
      tree.create(
        '/libs/data/tsconfig.lib.json',
        JSON.stringify({
          include: ['src/**/*.ts'],
          exclude: ['src/ignored.ts'],
        }),
      )
      tree.create(
        '/libs/data/src/index.ts',
        `export { injectDevtoolsPanel } from '@tanstack/angular-query-experimental/devtools-panel';
export type { QueryKey } from '@tanstack/query-core';`,
      )
      tree.create('/libs/data/src/ignored.ts', legacy)
      tree.create(
        '/libs/data/package.json',
        JSON.stringify({
          peerDependencies: {
            '@tanstack/angular-query-experimental': '^5',
            '@tanstack/query-core': '^5',
            [packageJson.name]: '^5.1.0',
          },
          peerDependenciesMeta: { '@tanstack/query-core': { optional: true } },
        }),
      )
      tree.create('/node_modules/ignored/project.json', 'invalid')
      tree.create('/dist/ignored/project.json', 'invalid')
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        { migrateQueryCoreImports: true },
        tree,
      )
      expect(result.readContent('/src/app.ts')).toContain(packageJson.name)
      expect(result.readContent('/libs/data/src/index.ts')).toContain(
        `${devtoolsPackage.name}/devtools-panel`,
      )
      expect(result.readContent('/libs/data/src/index.ts')).not.toContain(
        '@tanstack/query-core',
      )
      expect(result.readContent('/libs/data/src/ignored.ts')).toBe(legacy)
      expect(
        JSON.parse(result.readContent('/libs/data/package.json'))
          .peerDependencies,
      ).toStrictEqual({
        [packageJson.name]: '^5.1.0',
        [devtoolsPackage.name]: `^${devtoolsPackage.version}`,
      })
      expect(warnings.join('\n')).toContain(
        'peerDependenciesMeta["@tanstack/query-core"]',
      )
      const again = await runner.runSchematic(
        'migrate-from-experimental',
        { migrateQueryCoreImports: true },
        result,
      )
      expect(again.readContent('/libs/data/src/index.ts')).toBe(
        result.readContent('/libs/data/src/index.ts'),
      )
      expect(runner.tasks).toHaveLength(0)
    },
  )

  it('should resolve imports of package subpaths that name a file', async () => {
    // TypeScript probes `directoryExists` with candidate paths that are files, like
    // `/node_modules/@noble/hashes/sha3.js`; that must not abort the migration.
    const { runner, tree } = setup(
      `import { QueryClient } from '@tanstack/angular-query-experimental';
import { sha3_256 } from '@noble/hashes/sha3.js';`,
    )
    tree.create(
      '/angular.json',
      JSON.stringify({
        version: 1,
        projects: {
          app: {
            root: '',
            sourceRoot: 'src',
            architect: { build: { options: { tsConfig: 'tsconfig.json' } } },
          },
        },
      }),
    )
    tree.create(
      '/tsconfig.json',
      JSON.stringify({
        compilerOptions: { module: 'ES2022', moduleResolution: 'bundler' },
        files: ['src/app.ts'],
      }),
    )
    tree.create(
      '/node_modules/@noble/hashes/package.json',
      JSON.stringify({
        name: '@noble/hashes',
        type: 'module',
        exports: { './sha3.js': './sha3.js' },
      }),
    )
    tree.create('/node_modules/@noble/hashes/sha3.js', 'export {}')
    tree.create(
      '/node_modules/@noble/hashes/sha3.d.ts',
      'export declare const sha3_256: unknown',
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).not.toContain(
      '@tanstack/angular-query-experimental',
    )
    expect(result.readContent('/src/app.ts')).toContain(packageJson.name)
  })

  it('should discover package-based Nx libraries and respect their tsconfigs', async () => {
    const legacy = `import { QueryClient } from '@tanstack/angular-query-experimental';`
    const { runner, tree } = setup(legacy)
    tree.create('/nx.json', '{}')
    tree.create('/src/project.json', JSON.stringify({ sourceRoot: 'src' }))
    tree.create(
      '/packages/shared/package.json',
      JSON.stringify({
        name: 'shared',
        nx: {
          targets: {
            build: {
              options: { tsConfig: 'packages/shared/tsconfig.lib.json' },
            },
          },
        },
        peerDependencies: { '@tanstack/angular-query-experimental': '^5' },
      }),
    )
    tree.create(
      '/packages/shared/tsconfig.lib.json',
      JSON.stringify({ include: ['src/**/*.ts'], exclude: ['src/ignored.ts'] }),
    )
    tree.create('/packages/shared/src/index.ts', legacy)
    tree.create('/packages/shared/src/ignored.ts', legacy)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/packages/shared/src/index.ts')).toContain(
      packageJson.name,
    )
    expect(result.readContent('/packages/shared/src/ignored.ts')).toBe(legacy)
    expect(
      JSON.parse(result.readContent('/packages/shared/package.json'))
        .peerDependencies,
    ).toStrictEqual({ [packageJson.name]: `^${packageJson.version}` })
  })

  it('should keep a root core dependency used by an excluded nested library source', async () => {
    const { runner, tree, warnings } = setup(
      `import { QueryClient } from '@tanstack/query-core';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        nx: { sourceRoot: 'src' },
        dependencies: { '@tanstack/query-core': '^5' },
      }),
    )
    tree.create('/nx.json', '{}')
    tree.create(
      '/libs/shared/project.json',
      JSON.stringify({ sourceRoot: 'libs/shared/src' }),
    )
    tree.create('/libs/shared/package.json', JSON.stringify({ name: 'shared' }))
    tree.create(
      '/libs/shared/src/legacy.cjs',
      `const core = require('@tanstack/query-core');`,
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { migrateQueryCoreImports: true },
      tree,
    )
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies,
    ).toStrictEqual({
      '@tanstack/query-core': '^5',
      [packageJson.name]: `^${packageJson.version}`,
    })
    expect(warnings.join('\n')).toContain(
      '/package.json: Keeping @tanstack/query-core',
    )
  })

  it('should summarize prepared changes, link to the guide, and explain skipped installation', async () => {
    const { runner, tree, messages } = setup(
      `import { injectQuery } from '@tanstack/angular-query-experimental';`,
    )
    await runner.runSchematic(
      'migrate-from-experimental',
      { skipInstall: true },
      tree,
    )
    expect(messages.join('\n')).toContain(
      '1 source file(s) changed, 2 dependency change(s), 0 item(s) requiring manual review',
    )
    expect(messages.join('\n')).toContain(
      'Dependency installation was skipped. Run your package manager install command',
    )
    expect(messages.join('\n')).toContain(
      'run your application build, tests, linting, and formatting checks',
    )
    expect(messages.join('\n')).toContain(
      'https://tanstack.com/query/latest/docs/framework/angular/guides/migrating-from-experimental',
    )
    expect(runner.tasks).toHaveLength(0)
  })

  it('should report panel injector arguments and the removed panel options type', async () => {
    const { runner, tree, warnings } =
      setup(`import { injectDevtoolsPanel as panel, type InjectDevtoolsPanelOptions } from '@tanstack/angular-query-experimental/devtools-panel';
panel(() => ({}), { injector });`)
    await runner.runSchematic('migrate-from-experimental', {}, tree)
    expect(warnings).toHaveLength(2)
    expect(warnings.join('\n')).toContain(
      'InjectDevtoolsPanelOptions was removed',
    )
    expect(warnings.join('\n')).toContain('old options.injector')
  })
})

describe('migration dependency specifiers', () => {
  it.each(
    [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ].flatMap((type) =>
      [true, false].map((versioned) => ({ type, versioned })),
    ),
  )(
    'should replace experimental aliases in $type (versioned=$versioned) and remain idempotent',
    async ({ type, versioned }) => {
      const { runner, tree } = setup(
        `import { provideAngularQuery, QueryClient } from '@tanstack/angular-query';
provideAngularQuery(new QueryClient());`,
      )
      tree.overwrite(
        '/package.json',
        JSON.stringify({
          [type]: {
            [packageJson.name]: `npm:@tanstack/angular-query-experimental${versioned ? '@~5.90.25' : ''}`,
            [devtoolsPackage.name]: `npm:@tanstack/angular-query-experimental${versioned ? '@5.90.25' : ''}`,
          },
        }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(
        JSON.parse(result.readContent('/package.json'))[type],
      ).toStrictEqual({
        [packageJson.name]: `^${packageJson.version}`,
        [devtoolsPackage.name]: `${versioned ? '' : '^'}${devtoolsPackage.version}`,
      })
      expect(result.readContent('/src/app.ts')).toContain(
        'provideTanStackQuery as provideAngularQuery',
      )
      expect(result.readContent('/src/app.ts')).toContain(
        'provideAngularQuery(() => new QueryClient())',
      )
      expect(runner.tasks).toHaveLength(1)
      const again = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        result,
      )
      expect(again.readContent('/package.json')).toBe(
        result.readContent('/package.json'),
      )
      expect(runner.tasks).toHaveLength(0)
    },
  )

  it('should replace an alias alongside the original dependency and respect skipInstall', async () => {
    const { runner, tree } = setup(
      `import { QueryClient } from '@tanstack/angular-query-experimental';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        dependencies: {
          '@tanstack/angular-query-experimental': '^5.90.25',
          [packageJson.name]:
            'npm:@tanstack/angular-query-experimental@5.90.25',
        },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { skipInstall: true },
      tree,
    )
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies,
    ).toStrictEqual({ [packageJson.name]: packageJson.version })
    expect(runner.tasks).toHaveLength(0)
  })

  it('should preserve unrelated npm aliases', async () => {
    const { runner, tree } = setup(
      `import { QueryClient } from '@tanstack/angular-query';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        dependencies: {
          [packageJson.name]: 'npm:another-query-adapter@1.2.3',
          [devtoolsPackage.name]: 'npm:another-query-devtools@1.2.3',
        },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/package.json')).toBe(
      tree.readText('/package.json'),
    )
    expect(runner.tasks).toHaveLength(0)
  })

  it.each([
    ['5.90.25', true],
    ['v5.90.25', true],
    ['=5.90.25', true],
    [' 5.90.25 ', true],
    ['= v5.90.25', true],
    ['5.90.25-beta.1', true],
    ['5.90.25+build.1', true],
    ['^5.90.25', false],
    ['~5.90.25', false],
    ['>=5.90.25', false],
    ['*', false],
    ['latest', false],
  ])(
    'should preserve pin policy when replacing %s',
    async (previous, exact) => {
      const { runner, tree } = setup(
        `import { withDevtools } from '@tanstack/angular-query-experimental/devtools';`,
      )
      tree.overwrite(
        '/package.json',
        JSON.stringify({
          dependencies: { '@tanstack/angular-query-experimental': previous },
        }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(
        JSON.parse(result.readContent('/package.json')).dependencies,
      ).toStrictEqual({
        [packageJson.name]: `${exact ? '' : '^'}${packageJson.version}`,
        [devtoolsPackage.name]: `${exact ? '' : '^'}${devtoolsPackage.version}`,
      })
    },
  )

  it.each(['v5.90.25', '=5.90.25', ' 5.90.25 ', '= v5.90.25'])(
    'should preserve an exact alias pin written as %s',
    async (previous) => {
      const { runner, tree } = setup(
        "import { QueryClient } from '@tanstack/angular-query';",
      )
      tree.overwrite(
        '/package.json',
        JSON.stringify({
          dependencies: {
            [packageJson.name]: `npm:@tanstack/angular-query-experimental@${previous}`,
            [devtoolsPackage.name]: `npm:@tanstack/angular-query-experimental@${previous}`,
          },
        }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(
        JSON.parse(result.readContent('/package.json')).dependencies,
      ).toStrictEqual({
        [packageJson.name]: packageJson.version,
        [devtoolsPackage.name]: devtoolsPackage.version,
      })
    },
  )

  it('should preserve a development dependency pin when adding devtools', async () => {
    const { runner, tree } = setup(
      "import { withDevtools } from '@tanstack/angular-query-experimental/devtools'",
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        devDependencies: { '@tanstack/angular-query-experimental': '5.90.25' },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { skipInstall: true },
      tree,
    )
    const manifest = JSON.parse(result.readContent('/package.json'))
    expect(manifest.devDependencies[packageJson.name]).toBe(packageJson.version)
    expect(manifest.dependencies[devtoolsPackage.name]).toBe(
      devtoolsPackage.version,
    )
  })

  it('should preserve exact core pins when opting into core migration', async () => {
    const { runner, tree } = setup(
      `import { QueryClient } from '@tanstack/query-core';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        devDependencies: { '@tanstack/query-core': '5.90.25' },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      { migrateQueryCoreImports: true },
      tree,
    )
    expect(
      JSON.parse(result.readContent('/package.json')).devDependencies,
    ).toStrictEqual({ [packageJson.name]: packageJson.version })
  })

  it('should keep existing stable and devtools version specifiers', async () => {
    const { runner, tree } = setup(
      `import { withDevtools } from '@tanstack/angular-query-experimental/devtools';`,
    )
    tree.overwrite(
      '/package.json',
      JSON.stringify({
        dependencies: {
          '@tanstack/angular-query-experimental': '5.90.25',
          [packageJson.name]: '~99.0.0',
          [devtoolsPackage.name]: '99.0.0',
        },
      }),
    )
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(
      JSON.parse(result.readContent('/package.json')).dependencies,
    ).toStrictEqual({
      [packageJson.name]: '~99.0.0',
      [devtoolsPackage.name]: '99.0.0',
    })
  })
})

describe('project-local test configurations', () => {
  it.each(['', 'projects/app'])(
    'should discover the default spec config under %s',
    async (root) => {
      const { runner, tree } = setup(
        `import { QueryClient } from '@tanstack/angular-query-experimental';`,
      )
      const prefix = root ? `/${root}` : ''
      const legacy = `import { QueryClient } from '@tanstack/angular-query-experimental';`
      tree.create(
        '/angular.json',
        JSON.stringify({
          version: 1,
          projects: {
            app: {
              projectType: 'application',
              root,
              sourceRoot: `${root ? `${root}/` : ''}src`,
              architect: {
                build: {
                  builder: '@angular/build:application',
                  options: {
                    tsConfig: `${root ? `${root}/` : ''}tsconfig.app.json`,
                  },
                },
                test: { builder: '@angular/build:unit-test' },
              },
            },
          },
        }),
      )
      tree.create(
        `${prefix}/tsconfig.app.json`,
        JSON.stringify({ files: ['src/main.ts'] }),
      )
      tree.create(`${prefix}/src/main.ts`, '')
      tree.create(`${prefix}/src/app.spec.ts`, legacy)
      tree.create(`${prefix}/src/excluded.spec.ts`, legacy)
      tree.create(
        `${prefix}/tsconfig.spec.json`,
        JSON.stringify({
          include: ['src/**/*.spec.ts'],
          exclude: ['src/excluded.spec.ts'],
        }),
      )
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(result.readContent(`${prefix}/src/app.spec.ts`)).toContain(
        packageJson.name,
      )
      expect(result.readContent(`${prefix}/src/excluded.spec.ts`)).toBe(legacy)
    },
  )

  it.each([
    ['Analog', { executor: '@analogjs/vitest-angular:test' }],
    ['manual Vitest', { command: 'vitest run' }],
    ['package script', undefined],
  ])(
    'should discover test configs for %s alongside a library build',
    async (_runner, test) => {
      const { runner, tree } = setup(
        "import { QueryClient } from '@tanstack/angular-query-experimental';",
      )
      const legacy = tree.readText('/src/app.ts')
      tree.create('/nx.json', '{}')
      tree.overwrite(
        '/package.json',
        JSON.stringify({
          dependencies: { '@tanstack/angular-query-experimental': '5.90.25' },
          scripts: { test: 'vitest run' },
          nx: {
            targets: {
              build: { options: { tsConfig: 'tsconfig.lib.json' } },
              ...(test ? { test } : {}),
            },
          },
        }),
      )
      tree.create(
        '/tsconfig.lib.json',
        JSON.stringify({ files: ['src/app.ts'] }),
      )
      tree.create(
        '/tsconfig.test.json',
        JSON.stringify({
          include: ['src/**/*.spec.ts'],
          exclude: ['src/excluded.spec.ts'],
        }),
      )
      tree.create('/src/app.spec.ts', legacy)
      tree.create('/src/excluded.spec.ts', legacy)
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(result.readContent('/src/app.ts')).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent('/src/app.spec.ts')).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent('/src/excluded.spec.ts')).toBe(legacy)
    },
  )

  it('should respect library and test configs in a standalone package without targets', async () => {
    const { runner, tree } = setup(
      "import { QueryClient } from '@tanstack/angular-query-experimental';",
    )
    const legacy = tree.readText('/src/app.ts')
    tree.create('/tsconfig.lib.json', JSON.stringify({ files: ['src/app.ts'] }))
    tree.create(
      '/tsconfig.spec.json',
      JSON.stringify({
        include: ['src/**/*.spec.ts'],
        exclude: ['src/excluded.spec.ts'],
      }),
    )
    tree.create('/src/app.spec.ts', legacy)
    tree.create('/src/excluded.spec.ts', legacy)
    tree.create('/src/outside.ts', legacy)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/app.ts')).not.toContain(
      'angular-query-experimental',
    )
    expect(result.readContent('/src/app.spec.ts')).not.toContain(
      'angular-query-experimental',
    )
    expect(result.readContent('/src/excluded.spec.ts')).toBe(legacy)
    expect(result.readContent('/src/outside.ts')).toBe(legacy)
  })

  it.each([false, true])(
    'should keep application sources with a standalone spec config (solution=%s)',
    async (solution) => {
      const { runner, tree } = setup(
        "import { QueryClient } from '@tanstack/angular-query-experimental';",
      )
      const legacy = tree.readText('/src/app.ts')
      tree.create(
        '/tsconfig.spec.json',
        JSON.stringify({
          include: ['src/**/*.spec.ts'],
          exclude: ['src/excluded.spec.ts'],
        }),
      )
      // oxlint-disable-next-line vitest-js/no-conditional-in-test -- The parameter selects setup/actions; every case runs the assertions.
      if (solution) {
        tree.create(
          '/tsconfig.json',
          JSON.stringify({
            files: [],
            references: [
              { path: './tsconfig.build.json' },
              { path: './tsconfig.spec.json' },
            ],
          }),
        )
        tree.create(
          '/tsconfig.build.json',
          JSON.stringify({ files: ['src/app.ts'] }),
        )
      }
      tree.create('/src/app.spec.ts', legacy)
      tree.create('/src/excluded.spec.ts', legacy)
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(result.readContent('/src/app.ts')).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent('/src/app.spec.ts')).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent('/src/excluded.spec.ts')).toBe(legacy)
    },
  )

  it.each([false, true])(
    'should keep an explicit test config across merged Nx declarations (metadata first=%s)',
    async (metadataFirst) => {
      const { runner, tree } = setup(
        "import { QueryClient } from '@tanstack/angular-query-experimental';",
      )
      const legacy = tree.readText('/src/app.ts')
      tree.create('/nx.json', '{}')
      // Put metadata at the root or nested root to exercise both traversal orders.
      const root = metadataFirst ? '' : 'projects/lib'
      const prefix = root ? `/${root}` : ''
      const manifest = JSON.stringify({ nx: { tags: ['scope:lib'] } })
      // oxlint-disable-next-line vitest-js/no-conditional-in-test -- The parameter selects setup/actions; every case runs the assertions.
      if (metadataFirst) tree.overwrite('/package.json', manifest)
      tree.create(
        `${prefix}/project.json`,
        JSON.stringify({
          root,
          targets: {
            build: {
              options: {
                tsConfig: `${root ? root + '/' : ''}tsconfig.lib.json`,
              },
            },
            test: {
              options: {
                tsConfig: `${root ? root + '/' : ''}tsconfig.custom.json`,
              },
            },
          },
        }),
      )
      // oxlint-disable-next-line vitest-js/no-conditional-in-test -- The parameter selects setup/actions; every case runs the assertions.
      if (!metadataFirst) tree.create(`${prefix}/package.json`, manifest)
      tree.create(
        `${prefix}/tsconfig.lib.json`,
        JSON.stringify({ files: ['src/main.ts'] }),
      )
      tree.create(
        `${prefix}/tsconfig.custom.json`,
        JSON.stringify({ files: ['src/custom.spec.ts'] }),
      )
      tree.create(
        `${prefix}/tsconfig.spec.json`,
        JSON.stringify({ files: ['src/default.spec.ts'] }),
      )
      tree.create(`${prefix}/src/main.ts`, legacy)
      tree.create(`${prefix}/src/custom.spec.ts`, legacy)
      tree.create(`${prefix}/src/default.spec.ts`, legacy)
      const result = await runner.runSchematic(
        'migrate-from-experimental',
        {},
        tree,
      )
      expect(result.readContent(`${prefix}/src/main.ts`)).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent(`${prefix}/src/custom.spec.ts`)).not.toContain(
        'angular-query-experimental',
      )
      expect(result.readContent(`${prefix}/src/default.spec.ts`)).toBe(legacy)
    },
  )

  it('should use an explicit test config instead of the default spec config', async () => {
    const { runner, tree } = setup(
      `import { QueryClient } from '@tanstack/angular-query-experimental';`,
    )
    const legacy = tree.readText('/src/app.ts')
    tree.create(
      '/angular.json',
      JSON.stringify({
        version: 1,
        projects: {
          app: {
            projectType: 'application',
            root: '',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: { tsConfig: 'tsconfig.app.json' },
              },
              test: {
                builder: '@angular/build:unit-test',
                options: { tsConfig: 'tsconfig.custom.json' },
                configurations: { ci: {} },
              },
            },
          },
        },
      }),
    )
    tree.create(
      '/tsconfig.app.json',
      JSON.stringify({ files: ['src/main.ts'] }),
    )
    tree.create('/src/main.ts', '')
    tree.create(
      '/tsconfig.spec.json',
      JSON.stringify({ files: ['src/default.spec.ts'] }),
    )
    tree.create(
      '/tsconfig.custom.json',
      JSON.stringify({ files: ['src/custom.spec.ts'] }),
    )
    tree.create('/src/default.spec.ts', legacy)
    tree.create('/src/custom.spec.ts', legacy)
    const result = await runner.runSchematic(
      'migrate-from-experimental',
      {},
      tree,
    )
    expect(result.readContent('/src/default.spec.ts')).toBe(legacy)
    expect(result.readContent('/src/custom.spec.ts')).toContain(
      packageJson.name,
    )
  })
})
