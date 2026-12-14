import type { PortalChrome, PortalController } from './portalTypes'

export function mountPortal(
  root: HTMLElement,
  onView: (view: PortalChrome, focus?: string) => void,
): PortalController