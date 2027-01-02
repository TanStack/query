import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Vitest replaces the content of imported CSS files with an empty string.
const cssText = readFileSync(resolve(__dirname, '../styles.css'), 'utf8')

const getStatusTagRule = (css: string) => {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const rule = Array.from(style.sheet!.cssRules).find(
    (cssRule): cssRule is CSSStyleRule =>
      'selectorText' in cssRule &&
      cssRule.selectorText === '.tsqd-style-query-status-tag',
  )
  style.remove()
  return rule!
}

describe('styles', () => {
  it('should keep the status tag padding when the rule is copied through its "cssText"', () => {
    const copiedRule = getStatusTagRule(getStatusTagRule(cssText).cssText)

    expect(copiedRule.style.getPropertyValue('padding')).not.toBe('')
  })
})
