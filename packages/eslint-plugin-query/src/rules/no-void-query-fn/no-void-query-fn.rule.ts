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
type TypeParameter = NonNullable<
  ReturnType<Signature['getTypeParameters']>
>[number]
type ParameterSymbol = ReturnType<Signature['getParameters']>[number]
type IndexInfo = ReturnType<TypeChecker['getIndexInfosOfType']>[number]
type TSNode = Parameters<TypeChecker['getTypeAtLocation']>[0]
type ExpressionNode = Parameters<TypeChecker['getContextualType']>[0]

interface MutableSymbol extends ParameterSymbol {
  links?: {
    type?: Type
  }
}

interface InternalTypeChecker extends TypeChecker {
  readonly createAnonymousType?: (
    symbol: ParameterSymbol | undefined,
    members: ReadonlyMap<string, ParameterSymbol>,
    callSignatures: ReadonlyArray<Signature>,
    constructSignatures: ReadonlyArray<Signature>,
    indexInfos: ReadonlyArray<IndexInfo>,
  ) => Type
  readonly createSignature?: (
    declaration: SignatureDeclaration | undefined,
    typeParameters: ReadonlyArray<TypeParameter> | undefined,
    thisParameter: ParameterSymbol | undefined,
    parameters: ReadonlyArray<ParameterSymbol>,
    resolvedReturnType: Type | undefined,
    resolvedTypePredicate: undefined,
    minArgumentCount: number,
    flags: number,
  ) => Signature
  readonly createSymbol?: (flags: number, symbolName: string) => MutableSymbol
  readonly getExpandedParameters?: (
    signature: Signature,
  ) => ReadonlyArray<ReadonlyArray<ParameterSymbol>>
  readonly hasEffectiveRestParameter?: (signature: Signature) => boolean
}

const SYMBOL_FLAG_FUNCTION_SCOPED_VARIABLE = 1

const EMPTY_SYMBOL_MAP: ReadonlyMap<string, ParameterSymbol> = new Map()
const EMPTY_SIGNATURES: ReadonlyArray<Signature> = []
const EMPTY_INDEX_INFOS: ReadonlyArray<IndexInfo> = []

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
 * single `QueryFunctionContext` argument by delegating parameter assignability, arity, trailing
 * `void` omission, rest expansion, `this` parameters, and generic inference to TypeScript's own
 * type checker.
 * @param checker - The TypeScript type checker (with internal signature constructors when present).
 * @param tsNode - The TypeScript AST node for the `queryFn` value.
 * @param signatures - The call signatures of a callable `queryFn` branch.
 * @returns The applicable call signature, if any.
 */
function getApplicableSignature(
  checker: InternalTypeChecker,
  tsNode: TSNode,
  signatures: ReadonlyArray<Signature>,
): Signature | undefined {
  if (signatures.length <= 1) {
    return signatures[0]
  }

  const onePlusSignatures = signatures.filter((sig) =>
    acceptsAtLeastOneArgument(checker, sig),
  )
  const probeType =
    getContextualCallProbe(
      checker,
      checker.getContextualType(tsNode as ExpressionNode),
    ) ?? createAnyArgCallProbe(checker)

  if (onePlusSignatures.length > 0) {
    if (probeType !== undefined) {
      const matched = onePlusSignatures.find((sig) =>
        isSignatureAssignableToProbe(checker, sig, probeType),
      )
      if (matched !== undefined) {
        return matched
      }
    }

    return onePlusSignatures[0]
  }

  if (probeType !== undefined) {
    const zeroArgMatched = signatures.find((sig) =>
      isSignatureAssignableToProbe(checker, sig, probeType),
    )
    if (zeroArgMatched !== undefined) {
      return zeroArgMatched
    }
  }

  return (
    signatures.find((sig) => sig.getParameters().length === 0) ?? signatures[0]
  )
}

/**
 * Determines whether a call signature accepts at least one runtime argument (excluding `0`-parameter
 * signatures and empty `...args: []` rest tuples so they do not shadow `1`-argument context overloads).
 * @param checker - The TypeScript type checker.
 * @param signature - The candidate call signature.
 * @returns `true` if calling the signature with one argument is permitted by its parameter list.
 */
function acceptsAtLeastOneArgument(
  checker: InternalTypeChecker,
  signature: Signature,
): boolean {
  if (checker.hasEffectiveRestParameter && checker.getExpandedParameters) {
    return (
      checker.hasEffectiveRestParameter(signature) ||
      checker
        .getExpandedParameters(signature)
        .some((expandedList) => expandedList.length > 0)
    )
  }

  return signature.getParameters().length > 0
}

/**
 * Wraps a single candidate overload in an anonymous callable type and checks whether TypeScript
 * considers it assignable to the single-argument `QueryFunctionContext` call probe.
 * @param checker - The TypeScript type checker.
 * @param signature - The candidate call signature to test.
 * @param probeType - Anonymous callable type representing `(context) => unknown`.
 * @returns `true` if TypeScript's relation checker accepts `signature` for the probe call.
 */
function isSignatureAssignableToProbe(
  checker: InternalTypeChecker,
  signature: Signature,
  probeType: Type,
): boolean {
  if (!checker.createAnonymousType) {
    return false
  }

  const singleSignatureType = checker.createAnonymousType(
    undefined,
    EMPTY_SYMBOL_MAP,
    [signature],
    EMPTY_SIGNATURES,
    EMPTY_INDEX_INFOS,
  )

  return checker.isTypeAssignableTo(singleSignatureType, probeType)
}

/**
 * Builds a single-argument `(context: QueryFunctionContext) => unknown` callable probe from the
 * contextual `queryFn` type, unwrapping union members such as `SkipToken` or `undefined`.
 * @param checker - The TypeScript type checker.
 * @param contextualType - The contextual type of the `queryFn` expression.
 * @returns An anonymous single-signature callable type with `unknown` return, if available.
 */
function getContextualCallProbe(
  checker: InternalTypeChecker,
  contextualType: Type | undefined,
): Type | undefined {
  if (
    !contextualType ||
    !checker.createSignature ||
    !checker.createAnonymousType
  ) {
    return undefined
  }

  if (contextualType.isUnion()) {
    for (const member of contextualType.types) {
      const found = getContextualCallProbe(checker, member)
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }

  const contextualSig = contextualType.getCallSignatures()[0]
  const firstParam = contextualSig?.getParameters()[0]

  if (contextualSig === undefined || firstParam === undefined) {
    return undefined
  }

  const probeSig = checker.createSignature(
    undefined,
    contextualSig.typeParameters,
    contextualSig.thisParameter,
    [firstParam],
    checker.getUnknownType(),
    undefined,
    1,
    0,
  )

  return checker.createAnonymousType(
    undefined,
    EMPTY_SYMBOL_MAP,
    [probeSig],
    EMPTY_SIGNATURES,
    EMPTY_INDEX_INFOS,
  )
}

/**
 * Builds a fallback `(context: any) => unknown` callable probe when `queryFn` appears in a
 * standalone object literal so overloads requiring two or more arguments are still skipped.
 * @param checker - The TypeScript type checker.
 * @returns An anonymous `(context: any) => unknown` callable type, if supported by the checker.
 */
function createAnyArgCallProbe(checker: InternalTypeChecker): Type | undefined {
  if (
    !checker.createSymbol ||
    !checker.createSignature ||
    !checker.createAnonymousType
  ) {
    return undefined
  }

  const anyParam = checker.createSymbol(
    SYMBOL_FLAG_FUNCTION_SCOPED_VARIABLE,
    'context',
  )
  anyParam.links = { type: checker.getAnyType() }

  const probeSig = checker.createSignature(
    undefined,
    undefined,
    undefined,
    [anyParam],
    checker.getUnknownType(),
    undefined,
    1,
    0,
  )

  return checker.createAnonymousType(
    undefined,
    EMPTY_SYMBOL_MAP,
    [probeSig],
    EMPTY_SIGNATURES,
    EMPTY_INDEX_INFOS,
  )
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
