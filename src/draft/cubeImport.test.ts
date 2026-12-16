import { describe, expect, it } from 'vitest'
import { cubeFileToText, nameSimilarity, parseCubeList } from './cubeImport'
import { cubeSizeProblem } from './packBuilder'

describe('cube files', () => {
  it('passes a plain list through', () => {
    expect(cubeFileToText('﻿Sol Ring\r\n\r\n2x Opt\r\n')).toBe('Sol Ring\n2x Opt')
  })

  it('reads names from a CSV, adding up repeats and skipping the maybeboard', () => {
    const csv = 'name,CMC,maybeboard\n"Borborygmos, Enraged",8,false\nOpt,1,false\nOpt,1,false\nShock,1,true'
    expect(cubeFileToText(csv)).toBe('Borborygmos, Enraged\n2x Opt')
  })

  it('uses a count column', () => {
    expect(parseCubeList(cubeFileToText('Quantity,Name\n3,Forest\n1,Opt'))).toMatchObject([
      { name: 'Forest', quantity: 3 },
      { name: 'Opt', quantity: 1 },
    ])
  })

  it('gives nothing for an empty file', () => {
    expect(cubeFileToText(' \n ')).toBe('')
  })
})

it('ranks a misspelling closest to what was meant', () => {
  expect(nameSimilarity('Lightening Helix', 'Lightning Helix')).toBeGreaterThan(nameSimilarity('Lightening Helix', 'Lightning Bolt'))
  expect(nameSimilarity('Séance', 'seance')).toBe(1)
})

it('explains a cube too small for the table', () => {
  const config = { packSize: 15, packsPerPlayer: 3, seats: [0, 1] as (0 | 1)[] }
  expect(cubeSizeProblem('Mine', 90, config)).toBeNull()
  expect(cubeSizeProblem('Mine', 89, config)).toContain('2 players need 90')
})
