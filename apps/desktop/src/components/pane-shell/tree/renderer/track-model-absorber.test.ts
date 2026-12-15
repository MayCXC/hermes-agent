import { describe, expect, it } from 'vitest'

import type { Contribution } from '@/contrib/types'

import { group, split } from '../model'

import { allFixedAbsorberIndex, edgeFixedZone, fixedTrackSize, MINIMIZED_TRACK, type TrackContext } from './track-model'

describe('allFixedAbsorberIndex', () => {
  it('picks the last uncapped track', () => {
    // terminal (uncapped height) + logs (uncapped) → logs absorbs
    const growable = [0, 1]
    const max = (i: number) => (i === 0 ? '80vh' : undefined)

    expect(allFixedAbsorberIndex(growable, max)).toBe(1)
  })

  it('skips a capped last track and picks an earlier uncapped one', () => {
    // uncapped tool panel + capped files rail at the end of a column
    const growable = [0, 1]
    const max = (i: number) => (i === 1 ? '20rem' : undefined)

    expect(allFixedAbsorberIndex(growable, max)).toBe(0)
  })

  it('refuses to absorb when every fixed track is capped (review/files rail)', () => {
    // Default right rail: review | preview | files — all declare maxWidth.
    // Promoting any of them to grow-1 dropped the clamp and ballooned ⌘G/⌘J.
    const growable = [0, 1, 2]
    const max = () => '20rem'

    expect(allFixedAbsorberIndex(growable, max)).toBe(-1)
  })

  it('refuses a lone capped sidebar', () => {
    // ⌘G alone: only review is visible in the rail — must stay at 237px / max 20rem.
    expect(allFixedAbsorberIndex([0], () => '20rem')).toBe(-1)
  })
})

describe('fixedTrackSize and edgeFixedZone across minimized orthogonal splits', () => {
  const panes = new Map<string, Contribution>([
    ['editor', { area: 'panes', data: { minWidth: '22rem', placement: 'main' }, id: 'editor', render: () => null, title: 'Editor' }],
    ['terminal', { area: 'panes', data: { height: '20vh', placement: 'bottom' }, id: 'terminal', render: () => null, title: 'Terminal' }],
    ['files', { area: 'panes', data: { maxWidth: '320px', minWidth: '160px', placement: 'right', width: '237px' }, id: 'files', render: () => null, title: 'Files' }]
  ])

  const ctx: TrackContext = {
    overrides: {},
    paneFor: id => panes.get(id),
    paneGone: () => false
  }

  it('keeps a flex column split flex horizontally when its bottom terminal is minimized', () => {
    const col = split('column', [group(['editor'], { id: 'grp-editor' }), group(['terminal'], { id: 'grp-term', minimized: true })])

    expect(fixedTrackSize(col, 'row', ctx)).toBeNull()
    expect(edgeFixedZone(col, 'start', 'row', ctx)).toBeNull()
    expect(fixedTrackSize(col, 'column', ctx)).toBeNull()
  })

  it('keeps a flex row split flex vertically when its side terminal is minimized', () => {
    const row = split('row', [group(['editor'], { id: 'grp-editor' }), group(['terminal'], { id: 'grp-term', minimized: true })])

    expect(fixedTrackSize(row, 'column', ctx)).toBeNull()
    expect(fixedTrackSize(row, 'row', ctx)).toBeNull()
    expect(edgeFixedZone(row, 'end', 'row', ctx)).toBeNull()
  })

  it('keeps fixed + minimized along the same axis summed to calc(width + MINIMIZED_TRACK)', () => {
    const row = split('row', [group(['files'], { id: 'grp-files' }), group(['terminal'], { id: 'grp-term', minimized: true })])

    expect(fixedTrackSize(row, 'row', ctx)).toBe(`calc(237px + ${MINIMIZED_TRACK})`)
    expect(edgeFixedZone(row, 'start', 'row', ctx)?.id).toBe('grp-files')
    expect(edgeFixedZone(row, 'end', 'row', ctx)).toBeNull()
  })
})
