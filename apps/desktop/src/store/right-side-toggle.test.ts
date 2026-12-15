// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { findGroupOfPane, group, type LayoutNode, split } from '@/components/pane-shell/tree/model'
import { $collapsedTreeSides, $hiddenTreePanes, $layoutTree, moveTreePane } from '@/components/pane-shell/tree/store'
import { registry } from '@/contrib/registry'
import {
  $fileBrowserOpen,
  $layoutHasLeftSide,
  $leftSideOpen,
  $panesFlipped,
  $rightSideOpen,
  $sidebarOpen,
  setFileBrowserOpen,
  setSidebarOpen,
  toggleLeftSide,
  toggleRightSide
} from '@/store/layout'

// The right-side toggle must be POSITIONAL: it acts on whatever column is
// physically rightmost in the root row — including a preview-tile column
// (the Browser), whose panes register with `placement: 'main'` and are
// therefore invisible to the semantic side derivation. Ground truth for the
// "⌘J / titlebar toggle does nothing to the browser pane" bug: the old
// pane-bound toggle pressed the files pane, which the user had dragged into
// the left stack.

const BROWSER = 'preview-tile:url:browser'
const ROUTINES = 'hermes-bots:routines'

// Mirror controller.tsx registrations: sessions left, files/terminal right,
// and a preview tile / routines pane that dock beside main with placement 'main'.
beforeAll(() => {
  const placements = {
    sessions: 'left',
    files: 'right',
    terminal: 'right',
    [BROWSER]: 'main',
    [ROUTINES]: 'main',
    workspace: 'main'
  }

  for (const [id, placement] of Object.entries(placements)) {
    registry.register({ id, area: 'panes', title: id, data: { placement }, render: () => null })
  }
})

beforeEach(() => {
  window.localStorage.clear()
  $collapsedTreeSides.set(new Set())
  $hiddenTreePanes.set(new Set())
  setSidebarOpen(true)
  setFileBrowserOpen(true)
})

const groupOf = (paneId: string) => findGroupOfPane($layoutTree.get() as LayoutNode, paneId)

describe('positional right-side toggle', () => {
  // User's arrangement: left stack holds sessions+files (dragged), browser
  // column is its own zone on the right of the root row.
  const browserRight = () =>
    $layoutTree.set(split('row', [group(['sessions', 'files']), group(['workspace']), group([BROWSER])]))

  it('folds the rightmost side column (the browser) to a minimized rail', () => {
    browserRight()

    toggleRightSide()

    expect(groupOf(BROWSER)?.minimized).toBe(true)
  })

  it('round-trips: a second press restores the zone', () => {
    browserRight()

    toggleRightSide()
    toggleRightSide()

    expect(groupOf(BROWSER)?.minimized).toBe(false)
  })

  it('leaves the left stack (sessions+files) untouched', () => {
    browserRight()

    toggleRightSide()

    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
  })

  // Nothing right of main, or a nested right-hand split the positional fold
  // can't target: the search must never cross main into the left sidebar.
  it.each([
    ['no right column', () => split('row', [group(['sessions']), group(['workspace'])])],
    [
      'a nested right split',
      () =>
        split('row', [
          group(['sessions']),
          group(['workspace']),
          split('column', [group(['files']), group(['terminal'])])
        ])
    ]
  ])('never folds the left sidebar (%s)', (_, tree) => {
    $layoutTree.set(tree())

    toggleRightSide()

    expect(Boolean(groupOf('sessions')?.minimized)).toBe(false)
    expect($collapsedTreeSides.get().has('left')).toBe(false)
  })

  // A side collapsed through its owner (the files toggle) is hidden even
  // though its zone isn't minimized: the first press must OPEN it, through
  // that owner, so the store the titlebar reads agrees.
  it('first press reopens a right side collapsed by setFileBrowserOpen(false)', () => {
    $layoutTree.set(split('row', [group(['sessions']), group(['workspace']), group(['files'])]))
    setFileBrowserOpen(false)

    toggleRightSide()

    expect($collapsedTreeSides.get().has('right')).toBe(false)
    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
    expect($fileBrowserOpen.get()).toBe(true)
  })
})

// The LEFT titlebar button has the same positional contract (#66357): after a
// ⌘\ flip the sessions pane sits physically RIGHT and the file tree LEFT, so
// the old pane-bound left toggle folded the sessions column from the LEFT
// button — leaving the physically-left file tree unreachable and BOTH
// buttons acting on the same column.
describe('positional left-side toggle', () => {
  // Flipped arrangement: files physically left, main, sessions right.
  const filesLeft = () => {
    $panesFlipped.set(true)
    $layoutTree.set(split('row', [group(['files']), group(['workspace']), group(['sessions'])]))
  }

  it('folds the physically-left files column after a flip, never the sessions pane', () => {
    filesLeft()

    toggleLeftSide()

    expect(Boolean(groupOf('files')?.minimized)).toBe(true)
    expect(Boolean(groupOf('sessions')?.minimized)).toBe(false)
  })

  it('round-trips: a second press restores the zone', () => {
    filesLeft()

    toggleLeftSide()
    toggleLeftSide()

    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
  })

  it('folds the sessions leaf column on the unflipped layout, not the right column', () => {
    $layoutTree.set(split('row', [group(['sessions']), group(['workspace']), group(['files'])]))

    toggleLeftSide()

    expect(Boolean(groupOf('sessions')?.minimized)).toBe(true)
    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
  })

  // Nothing left of main: the search must never cross main into the right
  // column — it falls back to the semantic sidebar branch instead.
  it('falls back to the sidebar branch when main is leftmost', () => {
    $panesFlipped.set(false)
    $layoutTree.set(split('row', [group(['workspace']), group(['files'])]))

    toggleLeftSide()

    expect($collapsedTreeSides.get().has('right')).toBe(false)
    expect($sidebarOpen.get()).toBe(false)
  })

  it('first press reopens a left side collapsed by setSidebarOpen(false) when flipped', () => {
    filesLeft()
    setFileBrowserOpen(false)

    toggleLeftSide()

    expect($collapsedTreeSides.get().has('left')).toBe(false)
    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
    expect($fileBrowserOpen.get()).toBe(true)
  })

  it('$leftSideOpen tracks the physically-left column, not the sidebar pane', () => {
    filesLeft()
    setFileBrowserOpen(false)

    expect($leftSideOpen.get()).toBe(false)

    setFileBrowserOpen(true)
    expect($leftSideOpen.get()).toBe(true)

    // Folding the zone through the toggle flips it too.
    toggleLeftSide()
    expect($leftSideOpen.get()).toBe(false)
  })

  it('never toggles the right column when panes are flipped and nothing sits left of main', () => {
    $panesFlipped.set(true)
    $layoutTree.set(split('row', [group(['workspace']), group(['sessions'])]))

    toggleLeftSide()

    expect($collapsedTreeSides.get().has('right')).toBe(false)
    expect(Boolean(groupOf('sessions')?.minimized)).toBe(false)
    expect($sidebarOpen.get()).toBe(true)
  })

  it('never toggles the left column from toggleRightSide when panes are flipped and nothing sits right of main', () => {
    $panesFlipped.set(true)
    $layoutTree.set(split('row', [group(['files']), group(['workspace'])]))

    toggleRightSide()

    expect($collapsedTreeSides.get().has('left')).toBe(false)
    expect(Boolean(groupOf('files')?.minimized)).toBe(false)
    expect($fileBrowserOpen.get()).toBe(true)
  })

  it('collapses and restores a stacked right column (including placement=main Routines) when flipped without opening closed Files', () => {
    $panesFlipped.set(true)
    $fileBrowserOpen.set(false)
    $hiddenTreePanes.set(new Set(['files']))
    $layoutTree.set(
      split('row', [
        group(['workspace']),
        split('column', [group(['sessions']), group([ROUTINES])]),
        group(['files'])
      ])
    )

    expect($layoutHasLeftSide.get()).toBe(false)
    expect($rightSideOpen.get()).toBe(true)

    toggleRightSide()
    expect($collapsedTreeSides.get().has('right')).toBe(true)
    expect($rightSideOpen.get()).toBe(false)

    toggleRightSide()
    expect($collapsedTreeSides.get().has('right')).toBe(false)
    expect($rightSideOpen.get()).toBe(true)
    expect($fileBrowserOpen.get()).toBe(false)
  })

  it('keeps $layoutHasLeftSide true and collapses/restores a stacked left column containing placement=main Routines', () => {
    $panesFlipped.set(false)
    $layoutTree.set(
      split('row', [
        split('column', [group(['sessions']), group([ROUTINES])]),
        group(['workspace']),
        group(['files'])
      ])
    )

    expect($layoutHasLeftSide.get()).toBe(true)
    expect($leftSideOpen.get()).toBe(true)

    toggleLeftSide()
    expect($collapsedTreeSides.get().has('left')).toBe(true)
    expect($leftSideOpen.get()).toBe(false)

    toggleLeftSide()
    expect($collapsedTreeSides.get().has('left')).toBe(false)
    expect($leftSideOpen.get()).toBe(true)
  })

  it('promotes dragging a sidebar pane onto left/right of workspace inside a column split into a real collapsible root-row sidebar', () => {
    $panesFlipped.set(false)
    $layoutTree.set(
      split(
        'row',
        [
          split('column', [group(['workspace'], { id: 'grp-main' }), group(['terminal'], { id: 'grp-term' })], [3, 1], 'spl-center'),
          group(['sessions'], { id: 'grp-sessions' })
        ],
        [3, 1],
        'spl-root'
      )
    )

    expect($layoutHasLeftSide.get()).toBe(false)

    // Dragging sessions onto the left edge of workspace (nested inside spl-center)
    // must create a root-row left sidebar rather than trapping it inside spl-center.
    moveTreePane('sessions', { groupId: 'grp-main', pos: 'left' })

    expect($layoutHasLeftSide.get()).toBe(true)
    toggleLeftSide()
    expect(Boolean(groupOf('sessions')?.minimized)).toBe(true)
  })
})
