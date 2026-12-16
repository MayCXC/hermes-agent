import { useStore } from '@nanostores/react'
import { computed } from 'nanostores'

import { $widthClass } from '@/app/redesign/breakpoints'
import { $layoutTree, $narrowViewport } from '@/components/pane-shell/tree/store'
import { $chromiumAppWindow } from '@/lib/keybinds/app-window'
import { canUseHud } from '@/store/hud'
import { $interfaceMode, type InterfaceMode } from '@/store/interface-mode'
import { $layoutHasLeftSide, $layoutHasRightSide, $leftSideOpen } from '@/store/layout'
import { $portalShell } from '@/store/shell-variant'
import { $titlebarAppActionsSide, type BandToolId, titlebarAppActionsClusterCounts } from '@/store/titlebar-app-actions'

import { $workspaceIsPage } from '../routes'

import { bandOffersHistory } from './history-position'

/** Where a wide redesigned window still offers the band's positional sidebar tool: only Advanced
 *  when the column left of main is folded. Simple's conversation header carries its own chats
 *  toggle, and pages have no sidebar to bring back. The open Chats rail button folds the same list
 *  (Figma 1054:20985). */
export const $sidebarRevealSurface = computed(
  [$portalShell, $narrowViewport, $workspaceIsPage, $interfaceMode, $leftSideOpen],
  (portal, narrow, workspacePage, mode, leftSideOpen): 'band' | null => {
    if (!portal || narrow || workspacePage || mode === 'simple') {
      return null
    }

    return leftSideOpen ? null : 'band'
  }
)

/** The band's fixed tools hidden in this window's state. TitlebarControls renders from it and the
 *  titlebar width reservation counts from it, so a hidden tool never holds a phantom slot. A hook,
 *  not a computed store: the host facts it reads (HUD support, browser hosting) are not stores. */
export function useBandHiddenTools(): ReadonlySet<BandToolId> {
  const portal = useStore($portalShell)
  const compact = useStore($widthClass) === 'compact'
  const narrow = useStore($narrowViewport)
  const hasTree = useStore($layoutTree) !== null
  const hasLeftSide = useStore($layoutHasLeftSide)
  const hasRightSide = useStore($layoutHasRightSide)
  const workspacePage = useStore($workspaceIsPage)
  const mode = useStore($interfaceMode)
  const reveal = useStore($sidebarRevealSurface)
  const appWindow = useStore($chromiumAppWindow)
  const portalCompact = portal && compact
  const noHistory = !portal || !bandOffersHistory(compact, appWindow)
  const classicWideTree = !portal && !narrow && hasTree

  // Below wide the sidebar button is the band's menu: the chat sidebar as a sheet, and on a
  // compact page (no rail) the rail as one; a medium page keeps its rail and needs none. A wide
  // band carries it only where the reveal surface is the band. In the classic wide shell, hide
  // either edge toggle when no collapsible column sits on that side of main.
  const hidden: Record<BandToolId, boolean> = {
    'agent-settings': !portal || workspacePage,
    'flip-panes': portalCompact,
    'history-back': noHistory,
    'history-forward': noHistory,
    hud: !canUseHud(),
    layout: portalCompact,
    'right-sidebar': classicWideTree && !hasRightSide,
    settings: portal,
    sidebar: portal ? (narrow ? workspacePage && !compact : reveal !== 'band') : classicWideTree && !hasLeftSide
  }

  return new Set((Object.keys(hidden) as BandToolId[]).filter(id => hidden[id]))
}

/** The titlebar's app-action cluster counts for this window. Both shells drop tools hidden by
 *  `useBandHiddenTools`, so a hidden sidebar toggle never reserves a phantom titlebar slot. */
export function useTitlebarClusterCounts(leftExtras: number, mode: InterfaceMode): { left: number; right: number } {
  const side = useStore($titlebarAppActionsSide)
  const portal = useStore($portalShell)
  const hidden = useBandHiddenTools()

  if (portal) {
    return titlebarAppActionsClusterCounts(side, leftExtras, 0, mode, hidden)
  }

  const base = titlebarAppActionsClusterCounts(side, leftExtras, 0, mode)

  return {
    left: Math.max(0, base.left - Number(hidden.has('sidebar'))),
    right: Math.max(0, base.right - Number(mode === 'advanced' && hidden.has('right-sidebar')))
  }
}
