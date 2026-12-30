import { ASTUtils, TSESTree } from '@typescript-eslint/utils'
import type { ESLintUtils, TSESLint } from '@typescript-eslint/utils'

type Create = Parameters<
  ReturnType<typeof ESLintUtils.RuleCreator>
>[0]['create']

type Context = Parameters<Create>[0]
type Options = Parameters<Create>[1]
type Helpers = {
  isSpecificTanstackQueryImport: (
    node: TSESTree.Identifier,
    source: string,
    importedName: string,
  ) => boolean
  isTanstackQueryImport: (node: TSESTree.Identifier) => boolean
}

type EnhancedCreate = (
  context: Context,
  options: Options,
  helpers: Helpers,
) => ReturnType<Create>

/**
 * Wraps a rule's `create` function to track the identifiers imported from TanStack Query packages,
 * and passes helpers that check them.
 * @param create - The rule's `create` function, which also receives the helpers.
 * @returns The wrapped `create` function.
 */
export function detectTanstackQueryImports(create: EnhancedCreate): Create {
  return (context, optionsWithDefault) => {
    const tanstackQueryImportSpecifiers: Array<TSESTree.ImportClause> = []

    const helpers: Helpers = {
      isSpecificTanstackQueryImport(node, source, importedName) {
        const variable = ASTUtils.findVariable(
          context.sourceCode.getScope(node),
          node,
        )
        const specifier = variable?.defs[0]?.node
        return (
          specifier?.type === TSESTree.AST_NODE_TYPES.ImportSpecifier &&
          specifier.parent.type === TSESTree.AST_NODE_TYPES.ImportDeclaration &&
          specifier.parent.source.value === source &&
          specifier.parent.importKind !== 'type' &&
          specifier.importKind !== 'type' &&
          (specifier.imported.type === TSESTree.AST_NODE_TYPES.Identifier
            ? specifier.imported.name
            : specifier.imported.value) === importedName
        )
      },
      isTanstackQueryImport(node) {
        return !!tanstackQueryImportSpecifiers.find((specifier) => {
          if (specifier.type === TSESTree.AST_NODE_TYPES.ImportSpecifier) {
            return node.name === specifier.local.name
          }

          return false
        })
      },
    }

    const detectionInstructions: TSESLint.RuleListener = {
      ImportDeclaration(node) {
        if (
          node.specifiers.length > 0 &&
          // oxlint-disable-next-line typescript/no-unnecessary-condition -- 'importKind' is undefined when the file is not parsed as TypeScript
          (node.importKind === 'value' || node.importKind === undefined) &&
          /^@tanstack\/(?:query-core|[\w-]+-query)(?:\/full)?$/.test(
            node.source.value,
          )
        ) {
          tanstackQueryImportSpecifiers.push(...node.specifiers)
        }
      },
    }

    // Call original rule definition
    const ruleInstructions = create(context, optionsWithDefault, helpers)
    const enhancedRuleInstructions: TSESLint.RuleListener = {}

    const allKeys = new Set(
      Object.keys(detectionInstructions).concat(Object.keys(ruleInstructions)),
    )

    // Iterate over ALL instructions keys so we can override original rule instructions
    // to prevent their execution if conditions to report errors are not met.
    allKeys.forEach((instruction) => {
      enhancedRuleInstructions[instruction] = (node) => {
        if (instruction in detectionInstructions) {
          detectionInstructions[instruction]?.(node)
        }

        const ruleInstruction = ruleInstructions[instruction]

        // TODO: canReportErrors()
        if (ruleInstruction) {
          return ruleInstruction(node)
        }

        return undefined
      }
    })

    return enhancedRuleInstructions
  }
}
