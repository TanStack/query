import pluginReact from '@eslint-react/eslint-plugin'
import { tanstackConfig } from '@tanstack/oxlint-config'
import pluginVitest from '@vitest/eslint-plugin'
import pluginJestDom from 'eslint-plugin-jest-dom'
import pluginSolid from 'eslint-plugin-solid/configs/typescript'
import pluginTestingLibrary from 'eslint-plugin-testing-library'
import { defineConfig } from 'oxlint'

const restrictSourceImports = (regex: string) => ({
  patterns: [
    {
      regex,
      message:
        'integrations/typescript/compat checks this test against the built packages. Import the package by its name, or name the file `*.internal.test.*` or `*.internal.test-d.*`.',
    },
  ],
})

export default defineConfig({
  extends: [tanstackConfig],
  plugins: ['import', 'typescript', 'unicorn', 'vitest'],
  jsPlugins: [
    { name: 'cspell', specifier: '@cspell/eslint-plugin' },
    { name: 'eslint-js', specifier: 'oxlint-plugin-eslint' },
  ],
  env: tanstackConfig.env,
  settings: {
    vitest: { typecheck: true },
  },
  ignorePatterns: [
    'examples/**',
    'integrations/**',
    ...tanstackConfig.ignorePatterns,
  ],
  rules: {
    'vitest/no-focused-tests': 'error',
    // Spelling
    'cspell/spellchecker': [
      'warn',
      {
        cspell: {
          words: [
            'Promisable', // Our public interface
            'TSES', // @typescript-eslint package's interface
            'codemod', // We support our codemod
            'codspeed', // Runs our benchmarks
            'combinate', // Library name
            'datatag', // Query options tagging
            'extralight', // Our public interface
            'jscodeshift',
            'netinfo', // @react-native-community/netinfo package name
            'refetched', // Query refetch operations
            'refetches', // Query refetch operations
            'retryer', // Our public interface
            'solidjs', // Our target framework
            'tabular-nums', // https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric
            'tanstack', // Our package scope
            'todos', // Too general word to be caught as error
            'tsqd', // Our public interface (TanStack Query Devtools shorthand)
            'tsdown', // We use tsdown as builder
            'typecheck', // Field of vite.config.ts
            'vue-demi', // dependency of @tanstack/vue-query
            'ɵkind', // Angular specific
            'ɵproviders', // Angular specific
          ],
        },
      },
    ],

    /**
     * Disallows star exports and direct calls to deprecated imperative query
     * methods of `QueryClient`
     * for new tests and code
     *
     * Existing tests that directly test the methods from before the refactoring
     * will be grandfathered in and allowed to continue using the deprecated methods.
     * They should not be removed, but new tests should use the new methods instead.
     */
    'eslint-js/no-restricted-syntax': [
      'error',
      {
        selector: 'ExportAllDeclaration',
        message: 'Use explicit named exports.',
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="fetchQuery"], [callee.computed=true][callee.property.value="fetchQuery"])',
        message: 'Use queryClient.query(options) instead.',
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="prefetchQuery"], [callee.computed=true][callee.property.value="prefetchQuery"])',
        message:
          'Use queryClient.query(options).catch(noop) instead if errors should be swallowed.',
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="ensureQueryData"], [callee.computed=true][callee.property.value="ensureQueryData"])',
        message:
          "Use queryClient.query({ ...options, staleTime: 'static' }) instead.",
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="fetchInfiniteQuery"], [callee.computed=true][callee.property.value="fetchInfiniteQuery"])',
        message: 'Use queryClient.infiniteQuery(options) instead.',
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="prefetchInfiniteQuery"], [callee.computed=true][callee.property.value="prefetchInfiniteQuery"])',
        message:
          'Use queryClient.infiniteQuery(options).catch(noop) instead if errors should be swallowed.',
      },
      {
        selector:
          'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="ensureInfiniteQueryData"], [callee.computed=true][callee.property.value="ensureInfiniteQueryData"])',
        message:
          "Use queryClient.infiniteQuery({ ...options, staleTime: 'static' }) instead.",
      },
    ],
  },
  overrides: [
    {
      files: ['**/src/**/*.{ts,tsx}'],
      excludeFiles: [
        '**/__tests__/**',
        '**/__testfixtures__/**',
        '**/*.test.{ts,tsx}',
        '**/*.test-d.{ts,tsx}',
      ],
      plugins: ['jsdoc'],
      // The native `jsdoc` plugin only covers part of 'eslint-plugin-jsdoc', so
      // the rest runs as a JS plugin under the `jsdoc-js` alias
      jsPlugins: [{ name: 'jsdoc-js', specifier: 'eslint-plugin-jsdoc' }],
      rules: {
        // Includes every rule enabled by 'eslint-plugin-jsdoc'
        // `flat/recommended-typescript-error`; recheck it on upgrades
        'jsdoc-js/check-tag-names': [
          'error',
          { definedTags: ['defaultValue'] },
        ],
        'jsdoc-js/check-param-names': ['error', { checkDestructured: false }],
        'jsdoc-js/require-jsdoc': [
          'error',
          {
            contexts: [
              'ExportDefaultDeclaration > ArrowFunctionExpression',
              'ExportDefaultDeclaration > ClassDeclaration',
              'ExportDefaultDeclaration > ClassDeclaration > ClassBody > MethodDefinition:not([accessibility="private"]):not([key.type="PrivateIdentifier"]):not([kind="constructor"]):not([override=true])',
              'ExportNamedDeclaration > ClassDeclaration',
              'ExportNamedDeclaration > ClassDeclaration > ClassBody > MethodDefinition:not([accessibility="private"]):not([key.type="PrivateIdentifier"]):not([kind="constructor"]):not([override=true])',
              'ExportNamedDeclaration > TSInterfaceDeclaration',
              'ExportNamedDeclaration > TSInterfaceDeclaration > TSInterfaceBody > TSPropertySignature',
              'ExportNamedDeclaration > TSTypeAliasDeclaration',
              'ExportNamedDeclaration > TSTypeAliasDeclaration > TSTypeLiteral > TSPropertySignature',
              'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > ArrowFunctionExpression',
            ],
          },
        ],
        'jsdoc-js/require-param': ['error', { checkDestructured: false }],
        'jsdoc/check-access': 'error',
        'jsdoc-js/check-alignment': 'error',
        'jsdoc/check-property-names': 'error',
        'jsdoc-js/check-template-names': 'error',
        'jsdoc-js/check-types': 'error',
        'jsdoc-js/check-values': 'error',
        'jsdoc/empty-tags': 'error',
        'jsdoc-js/escape-inline-tags': 'error',
        'jsdoc/implements-on-classes': 'error',
        'jsdoc-js/informative-docs': 'error',
        'jsdoc-js/match-description': 'error',
        'jsdoc-js/multiline-blocks': 'error',
        'jsdoc/no-bad-blocks': 'error',
        'jsdoc-js/no-blank-block-descriptions': 'error',
        'jsdoc/no-blank-blocks': 'error',
        // Native `no-defaults` doesn't report `@default` values yet
        'jsdoc-js/no-defaults': 'error',
        'jsdoc-js/no-multi-asterisks': 'error',
        'jsdoc-js/no-types': 'error',
        'jsdoc-js/reject-any-type': 'error',
        'jsdoc-js/reject-function-type': 'error',
        'jsdoc/require-asterisk-prefix': 'error',
        'jsdoc-js/require-description': 'error',
        'jsdoc/require-hyphen-before-param-description': 'error',
        'jsdoc-js/require-next-description': 'error',
        'jsdoc-js/require-next-type': 'error',
        'jsdoc/require-param-description': 'error',
        'jsdoc/require-param-name': 'error',
        'jsdoc/require-property': 'error',
        'jsdoc/require-property-description': 'error',
        'jsdoc/require-property-name': 'error',
        'jsdoc/require-returns': 'error',
        'jsdoc-js/require-returns-check': 'error',
        'jsdoc/require-returns-description': 'error',
        'jsdoc/require-template-description': 'error',
        'jsdoc-js/require-throws': 'error',
        'jsdoc/require-throws-description': 'error',
        'jsdoc/require-throws-type': 'error',
        'jsdoc/require-yields': 'error',
        'jsdoc-js/require-yields-check': 'error',
        'jsdoc/require-yields-description': 'error',
        'jsdoc/require-yields-type': 'error',
        'jsdoc-js/sort-tags': 'error',
        'jsdoc-js/tag-lines': 'error',
        'jsdoc-js/ts-no-empty-object-type': 'error',
        'jsdoc-js/valid-types': 'error',
      },
    },
    {
      files: ['**/*.spec.ts*', '**/*.test.ts*', '**/*.test-d.ts*'],
      jsPlugins: [
        { name: 'vitest-js', specifier: '@vitest/eslint-plugin' },
        { name: 'jest-dom', specifier: 'eslint-plugin-jest-dom' },
        { name: 'testing-library', specifier: 'eslint-plugin-testing-library' },
      ],
      rules: {
        ...pluginVitest.configs.recommended.rules,
        ...pluginJestDom.configs['flat/recommended'].rules,
        // `toHaveTextContent` matches substrings, so exact `textContent` checks stay as `toBe`
        'jest-dom/prefer-to-have-text-content': 'off',
        ...pluginTestingLibrary.configs['flat/dom'].rules,
        'testing-library/no-debugging-utils': 'error',
        'testing-library/no-dom-import': 'error',
        'testing-library/no-manual-cleanup': 'error',
        'testing-library/no-render-in-lifecycle': 'error',
        // Tests name the render result `rendered` and query through it
        'testing-library/prefer-screen-queries': 'off',
        'vitest/consistent-each-for': [
          'error',
          { describe: 'each', it: 'each' },
        ],
        'vitest/consistent-test-filename': 'error',
        'vitest/consistent-test-it': [
          'error',
          { fn: 'it', withinDescribe: 'it' },
        ],
        'vitest/consistent-vitest-vi': 'error',
        'vitest/hoisted-apis-on-top': 'error',
        'vitest/max-nested-describe': 'error',
        'vitest/no-alias-methods': 'error',
        'vitest/no-conditional-tests': 'error',
        'vitest/no-duplicate-hooks': 'error',
        'vitest/no-large-snapshots': 'error',
        'vitest/no-test-prefixes': 'error',
        'vitest/no-test-return-statement': 'error',
        'vitest/prefer-called-times': 'error',
        'vitest/prefer-called-with': 'error',
        'vitest/prefer-comparison-matcher': 'error',
        'vitest/prefer-each': 'error',
        'vitest/prefer-equality-matcher': 'error',
        'vitest/prefer-expect-resolves': 'error',
        'vitest/prefer-expect-type-of': 'error',
        'vitest/prefer-hooks-in-order': 'error',
        'vitest/prefer-hooks-on-top': 'error',
        'vitest/prefer-import-in-mock': 'error',
        'vitest/prefer-importing-vitest-globals': 'error',
        'vitest/prefer-lowercase-title': ['error', { ignore: ['describe'] }],
        'vitest/prefer-mock-promise-shorthand': 'error',
        'vitest/prefer-mock-return-shorthand': 'error',
        'vitest/prefer-snapshot-hint': 'error',
        'vitest/prefer-spy-on': 'error',
        'vitest/prefer-strict-boolean-matchers': 'error',
        'vitest/prefer-strict-equal': 'error',
        'vitest/prefer-to-be': 'error',
        'vitest/prefer-to-be-object': 'error',
        'vitest/prefer-to-contain': 'error',
        'vitest/prefer-to-have-been-called-times': 'error',
        'vitest/prefer-to-have-length': 'error',
        'vitest/prefer-todo': 'error',
        'vitest/require-awaited-expect-poll': 'error',
        'vitest/require-hook': 'error',
        'vitest/require-mock-type-parameters': 'error',
        'vitest/require-to-throw-message': 'error',
        'vitest/require-top-level-describe': 'error',
        'vitest-js/no-conditional-in-test': 'error',
        'vitest/padding-around-after-all-blocks': 'error',
        'vitest/padding-around-after-each-blocks': 'error',
        'vitest/padding-around-before-all-blocks': 'error',
        'vitest/padding-around-before-each-blocks': 'error',
        'vitest/padding-around-describe-blocks': 'error',
        'vitest/padding-around-test-blocks': 'error',
        'vitest-js/prefer-vi-mocked': 'error',
      },
    },
    {
      files: ['**/*.test-d.ts*'],
      rules: {
        // Type tests narrow results with `if` to check the type of each state
        'vitest-js/no-conditional-in-test': 'off',
      },
    },
    {
      files: ['**/__tests__/**/*.test.ts*', '**/__tests__/**/*.test-d.ts*'],
      excludeFiles: ['**/*.internal.*'],
      rules: {
        'no-restricted-imports': [
          'error',
          restrictSourceImports('^\\.\\.(/|$)'),
        ],
      },
    },
    {
      // Next to `src`, where a parent directory can also have test helpers
      files: ['**/tests/**/*.test.ts*', '**/tests/**/*.test-d.ts*'],
      excludeFiles: ['**/*.internal.*'],
      rules: {
        'no-restricted-imports': [
          'error',
          restrictSourceImports('^(\\.\\./)+src(/|$)'),
        ],
      },
    },
  ],
})

/** For packages whose tests `integrations/typescript/compat` does not check. */
export const sourceTestsConfig = defineConfig({
  overrides: [
    {
      files: ['**/*.test.ts*', '**/*.test-d.ts*'],
      rules: {
        'no-restricted-imports': 'off',
      },
    },
  ],
})

/**
 * Native Oxlint equivalent of 'eslint-config-preact', applied on top of the root config.
 *
 * Not ported because Oxlint does not implement them: `no-dupe-args`,
 * `no-undef-init`, `strict`, `react/jsx-no-bind`, `react/jsx-uses-react`,
 * `react/jsx-uses-vars`, `react/no-deprecated` and `react/prefer-stateless-function`.
 * The `expect` and `browser` globals are not ported either, because tests import `expect` from Vitest.
 *
 * Oxlint does not inherit `env` and `settings` through `extends`, so package configs spread them.
 */
export const preactConfig = defineConfig({
  env: { browser: true, node: true },
  plugins: ['import', 'typescript', 'unicorn', 'vitest', 'react'],
  settings: {
    react: { version: '16.0' },
  },
  rules: {
    // 'eslint:recommended'
    'constructor-super': 'error',
    'getter-return': 'error',
    'no-case-declarations': 'error',
    'no-const-assign': 'error',
    'no-dupe-class-members': 'error',
    'no-dupe-keys': 'error',
    'no-func-assign': 'error',
    'no-new-native-nonconstructor': 'error',
    'no-obj-calls': 'error',
    'no-prototype-builtins': 'error',
    'no-setter-return': 'error',
    'no-this-before-super': 'error',
    'no-undef': 'error',
    'no-unexpected-multiline': 'error',
    'no-unreachable': 'error',
    'no-unsafe-negation': 'error',

    // Preact / JSX
    'react/display-name': ['warn', { ignoreTranspilerName: false }],
    'react/jsx-key': ['error', { checkFragmentShorthand: true }],
    'react/jsx-no-comment-textnodes': 'error',
    'react/jsx-no-duplicate-props': 'error',
    'react/jsx-no-target-blank': 'error',
    'react/jsx-no-undef': 'error',
    'react/no-danger': 'warn',
    'react/no-did-mount-set-state': 'error',
    'react/no-did-update-set-state': 'error',
    'react/no-find-dom-node': 'error',
    'react/no-is-mounted': 'error',
    'react/no-string-refs': 'error',
    'react/prefer-es6-class': 'error',
    'react/require-render-return': 'error',
    'react/self-closing-comp': 'error',

    // Hooks
    'react/rules-of-hooks': 'error',
    'react/exhaustive-deps': 'warn',

    // General JavaScript error avoidance
    'no-caller': 'error',
    'no-else-return': 'warn',
    'no-empty-pattern': 'off',
    'no-iterator': 'error',
    'no-lonely-if': 'error',
    'no-multi-str': 'warn',
    'no-new-wrappers': 'error',
    'no-proto': 'error',
    'no-shadow': 'off',
    'no-unneeded-ternary': 'error',
    'no-useless-call': 'warn',
    'no-useless-computed-key': 'warn',
    'no-useless-concat': 'warn',
    'no-useless-constructor': 'warn',
    'no-useless-escape': 'warn',
    'no-useless-rename': 'warn',
    'no-var': 'warn',

    // General JavaScript style
    'object-shorthand': 'warn',
    'prefer-arrow-callback': 'warn',
    'prefer-rest-params': 'warn',
    'prefer-spread': 'warn',
    'prefer-template': 'warn',
    radix: 'warn',
    'unicode-bom': 'error',
  },
})

/**
 * '@eslint-react' `recommended` with native Oxlint rules where available, applied on top of the root config.
 */
export const reactConfig = defineConfig({
  plugins: ['import', 'typescript', 'unicorn', 'vitest', 'react'],
  jsPlugins: ['@eslint-react/eslint-plugin'],
  rules: {
    'react/error-boundaries': 'error',
    'react/exhaustive-deps': 'error',
    'react/globals': 'error',
    'react/immutability': 'error',
    'react/incompatible-library': 'error',
    'react/jsx-no-comment-textnodes': 'warn',
    'react/no-clone-element': 'warn',
    'react/no-danger-with-children': 'error',
    'react/no-did-update-set-state': 'warn',
    'react/no-namespace': 'error',
    'react/no-react-children': 'warn',
    'react/preserve-manual-memoization': 'error',
    'react/purity': 'error',
    'react/refs': 'error',
    'react/rules-of-hooks': 'error',
    'react/set-state-in-effect': 'error',
    'react/set-state-in-render': 'error',
    'react/static-components': 'error',
    'react/unsupported-syntax': 'error',
    'react/use-memo': 'error',
    ...pluginReact.configs.recommended.rules,
    '@eslint-react/no-context-provider': 'off', // We need to be React 18 compatible
    '@eslint-react/no-use-context': 'off', // We need to be React 18 compatible
    // Covered by Oxlint's native 'react' plugin
    '@eslint-react/dom-no-dangerously-set-innerhtml-with-children': 'off',
    '@eslint-react/error-boundaries': 'off',
    '@eslint-react/exhaustive-deps': 'off',
    '@eslint-react/globals': 'off',
    '@eslint-react/immutability': 'off',
    '@eslint-react/jsx-no-comment-textnodes': 'off',
    '@eslint-react/jsx-no-namespace': 'off',
    '@eslint-react/no-clone-element': 'off',
    '@eslint-react/no-set-state-in-component-did-update': 'off',
    '@eslint-react/purity': 'off',
    '@eslint-react/refs': 'off',
    '@eslint-react/rules-of-hooks': 'off',
    '@eslint-react/set-state-in-effect': 'off',
    '@eslint-react/set-state-in-render': 'off',
    '@eslint-react/static-components': 'off',
    '@eslint-react/unsupported-syntax': 'off',
    '@eslint-react/use-memo': 'off',
    // Covered by react/no-react-children
    '@eslint-react/no-children-count': 'off',
    '@eslint-react/no-children-for-each': 'off',
    '@eslint-react/no-children-map': 'off',
    '@eslint-react/no-children-only': 'off',
    '@eslint-react/no-children-to-array': 'off',
  },
  overrides: [
    {
      // These native rules skip plain TS files. Files other than JSX and TSX keep the @eslint-react rules.
      files: ['**/*.{jsx,tsx}'],
      rules: {
        'react/no-did-mount-set-state': 'warn',
        'react/no-direct-mutation-state': 'error',
        'react/no-render-return-value': 'error',
        'react/no-will-update-set-state': 'warn',
        '@eslint-react/no-direct-mutation-state': 'off',
        '@eslint-react/no-set-state-in-component-did-mount': 'off',
        '@eslint-react/no-set-state-in-component-will-update': 'off',
        // @eslint-react/dom-no-render still catches named and aliased imports.
        '@eslint-react/dom-no-render-return-value': 'off',
      },
    },
  ],
})

/**
 * 'eslint-plugin-solid' `typescript` config, applied on top of the root config.
 */
export const solidConfig = defineConfig({
  jsPlugins: ['eslint-plugin-solid'],
  rules: {
    ...pluginSolid.rules,
    'solid/jsx-uses-vars': 'off',
  },
})

/**
 * Native Oxlint equivalent of 'eslint-plugin-vue' 'flat/recommended', applied on top of the root config.
 *
 * Only the rules Oxlint implements are ported. Template rules are not, because Oxlint only lints
 * the `<script>` blocks of `.vue` files.
 */
export const vueConfig = defineConfig({
  plugins: ['import', 'typescript', 'unicorn', 'vitest', 'vue'],
  rules: {
    'vue/component-definition-name-casing': 'warn',
    'vue/no-arrow-functions-in-watch': 'error',
    'vue/no-async-in-computed-properties': 'error',
    'vue/no-computed-properties-in-data': 'error',
    'vue/no-deprecated-data-object-declaration': 'error',
    'vue/no-deprecated-delete-set': 'error',
    'vue/no-deprecated-destroyed-lifecycle': 'error',
    'vue/no-deprecated-events-api': 'error',
    'vue/no-deprecated-model-definition': 'error',
    'vue/no-deprecated-props-default-this': 'error',
    'vue/no-deprecated-vue-config-keycodes': 'error',
    'vue/no-dupe-keys': 'error',
    'vue/no-export-in-script-setup': 'error',
    'vue/no-expose-after-await': 'error',
    'vue/no-lifecycle-after-await': 'error',
    'vue/no-multiple-slot-args': 'warn',
    'vue/no-required-prop-with-default': 'warn',
    'vue/no-reserved-component-names': 'error',
    'vue/no-reserved-keys': 'error',
    'vue/no-reserved-props': 'error',
    'vue/no-shared-component-data': 'error',
    'vue/no-side-effects-in-computed-properties': 'error',
    'vue/no-watch-after-await': 'error',
    'vue/prefer-import-from-vue': 'error',
    'vue/prop-name-casing': 'warn',
    'vue/require-default-prop': 'warn',
    'vue/require-prop-type-constructor': 'error',
    'vue/require-prop-types': 'warn',
    'vue/require-render-return': 'error',
    'vue/require-slots-as-functions': 'error',
    'vue/return-in-computed-property': 'error',
    'vue/return-in-emits-validator': 'error',
    'vue/valid-define-emits': 'error',
    'vue/valid-define-options': 'error',
    'vue/valid-define-props': 'error',
    'vue/valid-next-tick': 'error',
  },
})
