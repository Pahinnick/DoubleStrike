import { describe, expect, it } from 'vitest'
import { textFieldWantsDelete } from './useDeleteHoveredCard'

function field(value: string, start: number, end = start): HTMLInputElement {
  const input = document.createElement('input')
  input.value = value
  input.setSelectionRange(start, end)
  return input
}

describe('textFieldWantsDelete', () => {
  it('leaves Delete to a text field with something to delete', () => {
    expect(textFieldWantsDelete(field('sol ring', 3))).toBe(true)
    expect(textFieldWantsDelete(field('sol ring', 0, 8))).toBe(true)
  })

  it('gives it to the deck when the cursor is at the end, or nothing is being typed in', () => {
    expect(textFieldWantsDelete(field('sol ring', 8))).toBe(false)
    expect(textFieldWantsDelete(field('', 0))).toBe(false)
    expect(textFieldWantsDelete(document.createElement('button'))).toBe(false)
    expect(textFieldWantsDelete(null)).toBe(false)
  })

  it('leaves it to fields whose cursor cannot be read', () => {
    const input = document.createElement('input')
    input.type = 'number'
    input.value = '4'
    expect(textFieldWantsDelete(input)).toBe(true)
  })
})
