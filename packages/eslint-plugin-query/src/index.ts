import { rules } from './rules'
import type { RuleModule } from '@typescript-eslint/utils/ts-eslint'
import type { ESLint, Linter } from 'eslint'

type RuleKey = keyof typeof rules

/**
 * The ESLint plugin object: its `rules`, and its configs — the legacy `recommended` and
 * `recommendedStrict`, and the flat `flat/recommended` and `flat/recommended-strict`.
 */
export interface Plugin extends Omit<ESLint.Plugin, 'rules'> {
  /**
   * The rules of the plugin, keyed by rule name.
   */
  rules: Record<RuleKey, RuleModule<any, any, any>>
  /**
   * The shareable configs: the legacy `recommended` and `recommendedStrict`, and the flat
   * `flat/recommended` and `flat/recommended-strict`.
   */
  configs: {
    recommended: ESLint.ConfigData
    recommendedStrict: ESLint.ConfigData
    'flat/recommended': Array<Linter.Config>
    'flat/recommended-strict': Array<Linter.Config>
  }
}

const recommendedRules = {
  '@tanstack/query/exhaustive-deps': 'error',
  '@tanstack/query/no-rest-destructuring': 'warn',
  '@tanstack/query/stable-query-client': 'error',
  '@tanstack/query/no-unstable-deps': 'error',
  '@tanstack/query/infinite-query-property-order': 'error',
  '@tanstack/query/no-void-query-fn': 'error',
  '@tanstack/query/mutation-property-order': 'error',
  '@tanstack/query/no-unfiltered-cache-subscribe': 'warn',
} as const

const recommendedStrictRules = {
  ...recommendedRules,
  '@tanstack/query/prefer-query-options': 'error',
} as const

export const plugin = {
  meta: {
    name: '@tanstack/eslint-plugin-query',
  },
  configs: {
    recommended: {
      plugins: ['@tanstack/query'],
      rules: recommendedRules,
    },
    recommendedStrict: {
      plugins: ['@tanstack/query'],
      rules: recommendedStrictRules,
    },
    'flat/recommended': [
      {
        name: 'tanstack/query/flat/recommended',
        plugins: {
          '@tanstack/query': {}, // Assigned after plugin object created
        },
        rules: recommendedRules,
      },
    ],
    'flat/recommended-strict': [
      {
        name: 'tanstack/query/flat/recommended-strict',
        plugins: {
          '@tanstack/query': {}, // Assigned after plugin object created
        },
        rules: recommendedStrictRules,
      },
    ],
  },
  rules,
} satisfies Plugin

plugin.configs['flat/recommended'][0]!.plugins['@tanstack/query'] = plugin
plugin.configs['flat/recommended-strict'][0]!.plugins['@tanstack/query'] =
  plugin

export default plugin
