import {
  AST_NODE_TYPES,
  ASTUtils as ESLintASTUtils,
  ESLintUtils,
} from '@typescript-eslint/utils'
import { ASTUtils } from '../../utils/ast-utils'
import { detectTanstackQueryImports } from '../../utils/detect-react-query-imports'
import { getDocsUrl } from '../../utils/get-docs-url'
import type { TSESLint } from '@typescript-eslint/utils'
import type { ExtraRuleDocs } from '../../types'

export const name = 'stable-query-client'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

/**
 * Checks whether the fixer can reference `React.useState` at the call site.
 * @param scope - The scope containing the client constructor.
 * @returns Whether `React` resolves to a runtime default or namespace import from React.
 */
function hasReactImport(scope: TSESLint.Scope.Scope) {
  const specifier = ESLintASTUtils.findVariable(scope, 'React')?.defs[0]?.node
  return (
    (specifier?.type === AST_NODE_TYPES.ImportNamespaceSpecifier ||
      specifier?.type === AST_NODE_TYPES.ImportDefaultSpecifier) &&
    specifier.parent.source.value === 'react' &&
    specifier.parent.importKind !== 'type'
  )
}

export const rule = createRule({
  name,
  meta: {
    type: 'problem',
    docs: {
      description: 'Makes sure that QueryClient is stable',
      recommended: 'error',
    },
    messages: {
      unstable: [
        'QueryClient is not stable. It should be either extracted from the component or wrapped in React.useState.',
        'See https://tkdodo.eu/blog/react-query-fa-qs#2-the-queryclient-is-not-stable',
      ].join('\n'),
      fixTo: 'Fix to {{result}}',
    },
    hasSuggestions: true,
    fixable: 'code',
    schema: [],
  },
  defaultOptions: [],

  create: detectTanstackQueryImports((context, _, helpers) => {
    return {
      NewExpression: (node) => {
        if (
          node.callee.type !== AST_NODE_TYPES.Identifier ||
          !helpers.isSpecificTanstackQueryImport(
            node.callee,
            '@tanstack/react-query',
            'QueryClient',
          )
        ) {
          return
        }

        const fnAncestor = context.sourceCode
          .getAncestors(node)
          .reverse()
          .find((ancestor) =>
            ASTUtils.isNodeOfOneOf(ancestor, [
              AST_NODE_TYPES.FunctionDeclaration,
              AST_NODE_TYPES.FunctionExpression,
              AST_NODE_TYPES.ArrowFunctionExpression,
            ]),
          )
        const fnName =
          fnAncestor?.parent.type === AST_NODE_TYPES.VariableDeclarator &&
          fnAncestor.parent.id.type === AST_NODE_TYPES.Identifier
            ? fnAncestor.parent.id
            : fnAncestor?.id
        const isReactServerComponent = fnAncestor?.async === true

        if (
          !ASTUtils.isValidReactComponentOrHookName(fnName) ||
          isReactServerComponent
        ) {
          return
        }

        context.report({
          node:
            node.parent.type === AST_NODE_TYPES.VariableDeclarator
              ? node.parent
              : node,
          messageId: 'unstable',
          fix: (() => {
            const { parent } = node

            if (
              parent.type !== AST_NODE_TYPES.VariableDeclarator ||
              parent.id.type !== AST_NODE_TYPES.Identifier
            ) {
              return
            }

            // we need the fallbacks for backwards compat with eslint < 8.37.0
            // oxlint-disable-next-line typescript/no-unnecessary-condition
            const sourceCode = context.sourceCode ?? context.getSourceCode()
            if (
              node.callee.name !== 'QueryClient' &&
              !hasReactImport(sourceCode.getScope(node))
            ) {
              return
            }

            const nodeText = sourceCode.getText(node)
            const variableName = parent.id.name

            return (fixer: TSESLint.RuleFixer) => {
              return fixer.replaceTextRange(
                [parent.range[0], parent.range[1]],
                `[${variableName}] = React.useState(() => ${nodeText})`,
              )
            }
          })(),
        })
      },
    }
  }),
})
