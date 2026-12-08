import { describe, expect, it } from 'vitest'
import { stripSynergySlayerDisplayTitle } from '../lib/fumadocs/sidebar-display-title'

describe('stripSynergySlayerDisplayTitle', () => {
  it('removes the phrase in any casing and collapses leftover whitespace', () => {
    expect(stripSynergySlayerDisplayTitle('Synergy Slayer of Critique Decision-Frames in Debate')).toBe(
      'of Critique Decision-Frames in Debate',
    )
    expect(stripSynergySlayerDisplayTitle('synergy slayer of Critical Theory Fields in Debate')).toBe(
      'of Critical Theory Fields in Debate',
    )
    expect(stripSynergySlayerDisplayTitle('SYNERGY  SLAYER on the Debate Singularity')).toBe(
      'on the Debate Singularity',
    )
  })

  it('leaves titles without the phrase alone', () => {
    expect(stripSynergySlayerDisplayTitle('Journal of Argument Intelligence')).toBe('Journal of Argument Intelligence')
    expect(stripSynergySlayerDisplayTitle('1. The Concerned Reader Standard')).toBe(
      '1. The Concerned Reader Standard',
    )
  })

  it('passes non-string names through unchanged', () => {
    const node = { kind: 'code' }
    expect(stripSynergySlayerDisplayTitle(node)).toBe(node)
  })
})
