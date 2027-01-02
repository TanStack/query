import { ESLintUtils } from '@typescript-eslint/utils'
import { ASTUtils } from '../../utils/ast-utils'
import { detectTanstackQueryImports } from '../../utils/detect-react-query-imports'
import { getDocsUrl } from '../../utils/get-docs-url'
import type { ParserServicesWithTypeInformation } from '@typescript-eslint/utils'
import type { ExtraRuleDocs } from '../../types'

export const name = 'no-void-query-fn'

const createRule = ESLintUtils.RuleCreator<ExtraRuleDocs>(getDocsUrl)

export const rule = createRule({
  name,
  meta: {
    type: 'problem',
    docs: {
      description: 'Ensures queryFn returns a non-undefined value',
      recommended: 'error',
    },
    messages: {
      noVoidReturn: 'queryFn must return a non-undefined value',
    },
    schema: [],
  },
  defaultOptions: [],

  create: detectTanstackQueryImports((context) => {
    return {
      Property(node) {
        if (
          !ASTUtils.isObjectExpression(node.parent) ||
          !ASTUtils.isIdentifierWithName(node.key, 'queryFn')
        ) {
          return
        }

        const parserServices = context.sourceCode.parserServices

        if (
          !parserServices ||
          !parserServices.esTreeNodeToTSNodeMap ||
          !parserServices.program
        ) {
          return
        }

        const checker = parserServices.program.getTypeChecker()
        const tsNode = parserServices.esTreeNodeToTSNodeMap.get(node.value)
        const type = checker.getTypeAtLocation(tsNode)

        if (hasIllegalCallReturn(checker, tsNode, type)) {
          context.report({
            node: node.value,
            messageId: 'noVoidReturn',
          })
        }
      },
    }
  }),
})

type Program = ParserServicesWithTypeInformation['program']
type TypeChecker = ReturnType<Program['getTypeChecker']>
type Type = ReturnType<TypeChecker['getTypeAtLocation']>
type Signature = ReturnType<Type['getCallSignatures']>[number]
type SignatureDeclaration = ReturnType<Signature['getDeclaration']>
type TSNode = Parameters<TypeChecker['getTypeAtLocation']>[0]
type ExpressionNode = Parameters<TypeChecker['getContextualType']>[0]

/**
 * Checks whether a `queryFn` type, or any callable member of a union (such as with `skipToken` or
 * `undefined`), resolves to an overload returning `void` or `undefined`.
 * @param checker - The TypeScript type checker.
 * @param tsNode - The TypeScript AST node for the `queryFn` value.
 * @param type - The type of the `queryFn` property value.
 * @returns `true` if any callable branch returns `void` or `undefined`.
 */
function hasIllegalCallReturn(
  checker: TypeChecker,
  tsNode: TSNode,
  type: Type,
): boolean {
  if (type.isUnion()) {
    return type.types.some((member) =>
      hasIllegalCallReturn(checker, tsNode, member),
    )
  }

  const returnType = getApplicableSignature(
    checker,
    tsNode,
    type.getCallSignatures(),
  )?.getReturnType()

  return returnType !== undefined && isIllegalReturn(checker, returnType)
}

/**
 * Selects the call signature applicable when TanStack Query invokes `queryFn(context)` with a
 * single `QueryFunctionContext` argument.
 * @param checker - The TypeScript type checker.
 * @param tsNode - The TypeScript AST node for the `queryFn` value.
 * @param signatures - The call signatures of a callable `queryFn` branch.
 * @returns The applicable call signature, if any.
 */
function getApplicableSignature(
  checker: TypeChecker,
  tsNode: TSNode,
  signatures: ReadonlyArray<Signature>,
): Signature | undefined {
  if (signatures.length <= 1) {
    return signatures[0]
  }

  const oneArgSignatures = signatures.filter((sig) =>
    acceptsSingleArgument(checker, sig),
  )

  if (oneArgSignatures.length > 0) {
    const contextType = getExpectedContextType(
      checker,
      checker.getContextualType(tsNode as ExpressionNode),
      tsNode,
    )

    if (contextType !== undefined) {
      const matched = oneArgSignatures.find((sig) => {
        const firstParam = sig.getParameters()[0]

        return (
          firstParam === undefined ||
          checker.isTypeAssignableTo(
            contextType,
            checker.getTypeOfSymbolAtLocation(firstParam, tsNode),
          )
        )
      })

      if (matched !== undefined) {
        return matched
      }
    }

    return oneArgSignatures[0]
  }

  return (
    signatures.find((sig) => sig.getParameters().length === 0) ?? signatures[0]
  )
}

/**
 * Checks whether a signature declares at least one parameter (or rest parameter) and requires at
 * most one argument.
 * @param checker - The TypeScript type checker.
 * @param signature - The call signature to inspect.
 * @returns `true` if the signature explicitly accepts a single-argument call.
 */
function acceptsSingleArgument(
  checker: TypeChecker,
  signature: Signature,
): boolean {
  const declaration = signature.getDeclaration() as
    | SignatureDeclaration
    | undefined
  const params = declaration?.parameters

  if (!params) {
    return signature.getParameters().length === 1
  }

  if (params.length === 0) {
    return false
  }

  let requiredCount = 0
  for (const param of params) {
    if (!param.dotDotDotToken && !checker.isOptionalParameter(param)) {
      requiredCount++
    }
  }

  return requiredCount <= 1
}

/**
 * Extracts the first parameter type expected by a contextual `queryFn` signature, unwrapping
 * union members such as `SkipToken` or `undefined`.
 * @param checker - The TypeScript type checker.
 * @param contextualType - The contextual type of the `queryFn` expression.
 * @param tsNode - The TypeScript AST node used for symbol type resolution.
 * @returns The expected `QueryFunctionContext` parameter type, if available.
 */
function getExpectedContextType(
  checker: TypeChecker,
  contextualType: Type | undefined,
  tsNode: TSNode,
): Type | undefined {
  if (!contextualType) {
    return undefined
  }

  if (contextualType.isUnion()) {
    for (const member of contextualType.types) {
      const found = getExpectedContextType(checker, member, tsNode)
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }

  const firstParam = contextualType.getCallSignatures()[0]?.getParameters()[0]

  return firstParam !== undefined
    ? checker.getTypeOfSymbolAtLocation(firstParam, tsNode)
    : undefined
}

/**
 * Checks whether a query function's return type resolves to `void` or `undefined`, including in any
 * member of a union.
 * @param checker - The TypeScript type checker.
 * @param type - The return type of the query function.
 * @returns `true` if the awaited type, or a member of it, is `void` or `undefined`.
 */
function isIllegalReturn(checker: TypeChecker, type: Type): boolean {
  const awaited = checker.getAwaitedType(type)

  if (!awaited) return false

  if (awaited.isUnion()) {
    return awaited.types.some((t) => isIllegalReturn(checker, t))
  }

  const typeString = checker.typeToString(awaited)
  return typeString === 'void' || typeString === 'undefined'
}
