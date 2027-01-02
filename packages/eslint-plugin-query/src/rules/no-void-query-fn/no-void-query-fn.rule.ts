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
type TypeReference = Parameters<TypeChecker['getTypeArguments']>[0]
type TSNode = Parameters<TypeChecker['getTypeAtLocation']>[0]
type ExpressionNode = Parameters<TypeChecker['getContextualType']>[0]

interface ArgumentBounds {
  readonly min: number
  readonly max: number
}

interface TupleTarget {
  readonly minLength: number
  readonly fixedLength: number
  readonly combinedFlags: number
}

interface ResolvedSignatureMatch {
  readonly signature: Signature
  readonly sigTypeParams: ReadonlySet<Type>
  readonly inferred: ReadonlyMap<Type, Type>
}

const OBJECT_FLAG_REFERENCE = 4
const ELEMENT_FLAG_VARIABLE = 12
const SYMBOL_FLAG_OPTIONAL = 16777216

const EMPTY_TYPE_SET: ReadonlySet<Type> = new Set()
const EMPTY_TYPE_MAP: ReadonlyMap<Type, Type> = new Map()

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

  const match = getApplicableSignature(
    checker,
    tsNode,
    type.getCallSignatures(),
  )

  return (
    match !== undefined &&
    isIllegalReturn(
      checker,
      match.signature.getReturnType(),
      match.sigTypeParams,
      match.inferred,
    )
  )
}

/**
 * Selects the call signature applicable when TanStack Query invokes `queryFn(context)` with a
 * single `QueryFunctionContext` argument, inferring any generic type parameters on that signature.
 * @param checker - The TypeScript type checker.
 * @param tsNode - The TypeScript AST node for the `queryFn` value.
 * @param signatures - The call signatures of a callable `queryFn` branch.
 * @returns The applicable call signature and inferred generic bindings, if any.
 */
function getApplicableSignature(
  checker: TypeChecker,
  tsNode: TSNode,
  signatures: ReadonlyArray<Signature>,
): ResolvedSignatureMatch | undefined {
  if (signatures.length === 0) {
    return undefined
  }

  if (signatures.length === 1) {
    const only = signatures[0]!
    const sigTypeParams = new Set<Type>(only.getTypeParameters() ?? [])
    if (sigTypeParams.size === 0) {
      return {
        signature: only,
        sigTypeParams: EMPTY_TYPE_SET,
        inferred: EMPTY_TYPE_MAP,
      }
    }

    const inferred = new Map<Type, Type>()
    const bounds = getArgumentBounds(checker, only, tsNode)
    if (bounds.min <= 1 && bounds.max >= 1) {
      const contextType = getExpectedContextType(
        checker,
        checker.getContextualType(tsNode as ExpressionNode),
      )
      if (contextType !== undefined) {
        matchParamType(
          checker,
          contextType,
          only.getTypeParameterAtPosition(0),
          sigTypeParams,
          inferred,
          tsNode,
          new Set(),
        )
      }
    }

    return { signature: only, sigTypeParams, inferred }
  }

  const oneArgSignatures = signatures.filter((sig) => {
    const bounds = getArgumentBounds(checker, sig, tsNode)
    return bounds.min <= 1 && bounds.max >= 1
  })

  if (oneArgSignatures.length > 0) {
    const contextType = getExpectedContextType(
      checker,
      checker.getContextualType(tsNode as ExpressionNode),
    )

    if (contextType !== undefined) {
      for (const sig of oneArgSignatures) {
        const sigTypeParams = new Set<Type>(sig.getTypeParameters() ?? [])
        const inferred = new Map<Type, Type>()

        if (
          matchParamType(
            checker,
            contextType,
            sig.getTypeParameterAtPosition(0),
            sigTypeParams,
            inferred,
            tsNode,
            new Set(),
          )
        ) {
          return { signature: sig, sigTypeParams, inferred }
        }
      }
    }

    const fallback = oneArgSignatures[0]!
    return {
      signature: fallback,
      sigTypeParams: new Set<Type>(fallback.getTypeParameters() ?? []),
      inferred: EMPTY_TYPE_MAP,
    }
  }

  const zeroArg =
    signatures.find(
      (sig) => getArgumentBounds(checker, sig, tsNode).max === 0,
    ) ?? signatures[0]!

  return {
    signature: zeroArg,
    sigTypeParams: new Set<Type>(zeroArg.getTypeParameters() ?? []),
    inferred: EMPTY_TYPE_MAP,
  }
}

/**
 * Computes the minimum and maximum runtime argument counts accepted by a call signature,
 * excluding any explicit TypeScript `this` parameter and expanding array or tuple rest parameters.
 * @param checker - The TypeScript type checker.
 * @param signature - The call signature to inspect.
 * @param tsNode - The TypeScript AST node used for symbol type resolution.
 * @returns The minimum and maximum runtime argument counts.
 */
function getArgumentBounds(
  checker: TypeChecker,
  signature: Signature,
  tsNode: TSNode,
): ArgumentBounds {
  const paramSymbols = signature.getParameters()
  const declaration = signature.getDeclaration() as
    | SignatureDeclaration
    | undefined
  const declParams = declaration?.parameters
  const runtimeDecls = declParams
    ? declParams.slice(declParams.length - paramSymbols.length)
    : undefined

  let min = 0
  let max = 0

  for (let i = 0; i < paramSymbols.length; i++) {
    const sym = paramSymbols[i]!
    const paramDecl = runtimeDecls?.[i]

    if (paramDecl?.dotDotDotToken) {
      let restType = checker.getTypeOfSymbolAtLocation(sym, tsNode)
      if (restType.isTypeParameter()) {
        restType =
          checker.getBaseConstraintOfType(restType) ?? checker.getUnknownType()
      }

      if (checker.isTupleType(restType)) {
        const tupleTarget = (
          restType as TypeReference & { readonly target: TupleTarget }
        ).target
        min += tupleTarget.minLength
        if ((tupleTarget.combinedFlags & ELEMENT_FLAG_VARIABLE) !== 0) {
          max = Number.POSITIVE_INFINITY
        } else {
          max += tupleTarget.fixedLength
        }
      } else {
        max = Number.POSITIVE_INFINITY
      }
    } else {
      const isOptional = paramDecl
        ? checker.isOptionalParameter(paramDecl)
        : (sym.flags & SYMBOL_FLAG_OPTIONAL) !== 0

      if (!isOptional) {
        min += 1
      }
      if (max !== Number.POSITIVE_INFINITY) {
        max += 1
      }
    }
  }

  return { min, max }
}

/**
 * Checks whether a runtime argument type `source` is assignable to a signature parameter `target`,
 * inferring any generic type parameters declared on the candidate signature.
 * @param checker - The TypeScript type checker.
 * @param source - The supplied argument type (`QueryFunctionContext`).
 * @param target - The signature's parameter type at position 0.
 * @param sigTypeParams - Type parameters owned by the candidate signature.
 * @param inferred - Mutable map populated with inferred type arguments.
 * @param tsNode - The TypeScript AST node used for symbol type resolution.
 * @param visited - Cycle guard for recursive structural comparisons.
 * @returns `true` if `source` satisfies `target` under valid generic constraints.
 */
function matchParamType(
  checker: TypeChecker,
  source: Type,
  target: Type,
  sigTypeParams: ReadonlySet<Type>,
  inferred: Map<Type, Type>,
  tsNode: TSNode,
  visited: Set<string>,
): boolean {
  if (
    sigTypeParams.size === 0 ||
    !containsSigTypeParam(checker, target, sigTypeParams, new Set())
  ) {
    return checker.isTypeAssignableTo(source, target)
  }

  const pairKey = getTypePairKey(source, target)
  if (pairKey !== undefined) {
    if (visited.has(pairKey)) {
      return true
    }
    visited.add(pairKey)
  }

  if (sigTypeParams.has(target)) {
    const existing = inferred.get(target)
    if (existing !== undefined) {
      return (
        checker.isTypeAssignableTo(source, existing) ||
        checker.isTypeAssignableTo(existing, source)
      )
    }

    const constraint = checker.getBaseConstraintOfType(target)
    if (
      constraint !== undefined &&
      !matchParamType(
        checker,
        source,
        constraint,
        sigTypeParams,
        inferred,
        tsNode,
        visited,
      )
    ) {
      return false
    }

    inferred.set(target, source)
    return true
  }

  if (source.isUnion()) {
    return source.types.every((member) =>
      matchParamType(
        checker,
        member,
        target,
        sigTypeParams,
        inferred,
        tsNode,
        visited,
      ),
    )
  }

  if (target.isUnion()) {
    for (const member of target.types) {
      const snapshot = new Map(inferred)
      if (
        matchParamType(
          checker,
          source,
          member,
          sigTypeParams,
          snapshot,
          tsNode,
          new Set(visited),
        )
      ) {
        snapshot.forEach((val, key) => inferred.set(key, val))
        return true
      }
    }
    return false
  }

  if (target.isIntersection()) {
    return target.types.every((member) =>
      matchParamType(
        checker,
        source,
        member,
        sigTypeParams,
        inferred,
        tsNode,
        visited,
      ),
    )
  }

  if (
    isTypeReference(target) &&
    isTypeReference(source) &&
    source.target === target.target
  ) {
    const sourceArgs = checker.getTypeArguments(source)
    const targetArgs = checker.getTypeArguments(target)

    return targetArgs.every((targetArg, idx) => {
      const sourceArg = sourceArgs[idx]
      return (
        sourceArg === undefined ||
        matchParamType(
          checker,
          sourceArg,
          targetArg,
          sigTypeParams,
          inferred,
          tsNode,
          visited,
        )
      )
    })
  }

  if (
    target.getCallSignatures().length === 0 &&
    target.getConstructSignatures().length === 0
  ) {
    const targetProps = checker.getPropertiesOfType(target)
    if (targetProps.length > 0) {
      return targetProps.every((prop) => {
        const sourceProp = checker.getPropertyOfType(source, prop.getName())
        if (!sourceProp) {
          return (prop.flags & SYMBOL_FLAG_OPTIONAL) !== 0
        }

        return matchParamType(
          checker,
          checker.getTypeOfSymbolAtLocation(sourceProp, tsNode),
          checker.getTypeOfSymbolAtLocation(prop, tsNode),
          sigTypeParams,
          inferred,
          tsNode,
          visited,
        )
      })
    }
  }

  return false
}

/**
 * Checks whether `type` references any type parameter in `sigTypeParams`.
 * @param checker - The TypeScript type checker.
 * @param type - The type to inspect.
 * @param sigTypeParams - Type parameters owned by the candidate signature.
 * @param visited - Cycle guard for recursive types.
 * @returns `true` if `type` depends on any signature type parameter.
 */
function containsSigTypeParam(
  checker: TypeChecker,
  type: Type,
  sigTypeParams: ReadonlySet<Type>,
  visited: Set<Type>,
): boolean {
  if (sigTypeParams.has(type)) {
    return true
  }
  if (visited.has(type)) {
    return false
  }
  visited.add(type)

  if (type.isUnionOrIntersection()) {
    return type.types.some((member) =>
      containsSigTypeParam(checker, member, sigTypeParams, visited),
    )
  }

  if (isTypeReference(type)) {
    return checker
      .getTypeArguments(type)
      .some((arg) => containsSigTypeParam(checker, arg, sigTypeParams, visited))
  }

  if (
    type.getCallSignatures().length === 0 &&
    type.getConstructSignatures().length === 0
  ) {
    for (const prop of checker.getPropertiesOfType(type)) {
      if (
        containsSigTypeParam(
          checker,
          checker.getTypeOfSymbol(prop),
          sigTypeParams,
          visited,
        )
      ) {
        return true
      }
    }
  }

  return false
}

/**
 * Narrows a TypeScript `Type` to a `TypeReference` so type arguments can be inspected safely.
 * @param type - The type to test.
 * @returns `true` if `type` is an instantiated `TypeReference`.
 */
function isTypeReference(type: Type): type is TypeReference {
  const maybeRef = type as Partial<TypeReference>
  return (
    typeof maybeRef.objectFlags === 'number' &&
    (maybeRef.objectFlags & OBJECT_FLAG_REFERENCE) !== 0 &&
    maybeRef.target !== undefined
  )
}

/**
 * Builds an internal cache key for a `(source, target)` type pair when internal type IDs exist.
 * @param source - Candidate argument type from the call context.
 * @param target - Declared parameter type on the signature.
 * @returns A string key `"sourceId:targetId"`, or `undefined` if IDs are unavailable.
 */
function getTypePairKey(source: Type, target: Type): string | undefined {
  const sourceId = (source as { readonly id?: number }).id
  const targetId = (target as { readonly id?: number }).id

  return sourceId !== undefined && targetId !== undefined
    ? `${sourceId}:${targetId}`
    : undefined
}

/**
 * Extracts the first parameter type expected by a contextual `queryFn` signature, unwrapping
 * union members such as `SkipToken` or `undefined`.
 * @param checker - The TypeScript type checker.
 * @param contextualType - The contextual type of the `queryFn` expression.
 * @returns The expected `QueryFunctionContext` parameter type, if available.
 */
function getExpectedContextType(
  checker: TypeChecker,
  contextualType: Type | undefined,
): Type | undefined {
  if (!contextualType) {
    return undefined
  }

  if (contextualType.isUnion()) {
    for (const member of contextualType.types) {
      const found = getExpectedContextType(checker, member)
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }

  const contextualSig = contextualType.getCallSignatures()[0]

  return contextualSig !== undefined && contextualSig.getParameters().length > 0
    ? contextualSig.getTypeParameterAtPosition(0)
    : undefined
}

/**
 * Checks whether a query function's return type resolves to `void` or `undefined`, substituting
 * inferred, default, or constrained generic type parameters when needed.
 * @param checker - The TypeScript type checker.
 * @param type - The return type of the query function.
 * @param sigTypeParams - Type parameters owned by the selected signature.
 * @param inferred - Inferred generic type arguments for the selected signature.
 * @returns `true` if the awaited type, or a member of it, is `void` or `undefined`.
 */
function isIllegalReturn(
  checker: TypeChecker,
  type: Type,
  sigTypeParams: ReadonlySet<Type>,
  inferred: ReadonlyMap<Type, Type>,
): boolean {
  if (sigTypeParams.has(type)) {
    const resolved =
      inferred.get(type) ??
      checker.getDefaultFromTypeParameter(type) ??
      checker.getBaseConstraintOfType(type)

    return (
      resolved !== undefined &&
      isIllegalReturn(checker, resolved, EMPTY_TYPE_SET, EMPTY_TYPE_MAP)
    )
  }

  if (sigTypeParams.size > 0 && isTypeReference(type)) {
    const symbolName = type.getSymbol()?.getName()
    if (symbolName === 'Promise' || symbolName === 'PromiseLike') {
      const inner = checker.getTypeArguments(type)[0]
      if (inner !== undefined) {
        return isIllegalReturn(checker, inner, sigTypeParams, inferred)
      }
    }
  }

  const awaited = checker.getAwaitedType(type)

  if (!awaited) return false

  if (sigTypeParams.has(awaited)) {
    const resolved =
      inferred.get(awaited) ??
      checker.getDefaultFromTypeParameter(awaited) ??
      checker.getBaseConstraintOfType(awaited)

    return (
      resolved !== undefined &&
      isIllegalReturn(checker, resolved, EMPTY_TYPE_SET, EMPTY_TYPE_MAP)
    )
  }

  if (awaited.isUnion()) {
    return awaited.types.some((t) =>
      isIllegalReturn(checker, t, sigTypeParams, inferred),
    )
  }

  const typeString = checker.typeToString(awaited)
  return typeString === 'void' || typeString === 'undefined'
}
