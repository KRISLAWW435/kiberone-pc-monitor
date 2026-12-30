import type { RefObject } from 'react';
import type { LauncherAmbientEffect } from '../types';

interface DesktopAmbientOverlayProps {
  surfaceRef: RefObject<HTMLElement | null>;
  effect: LauncherAmbientEffect;
  soundFx?: boolean;
  compact?: boolean;
}

/**
 * Ambient launcher effects intentionally disabled.
 */
export function DesktopAmbientOverlay(_props: DesktopAmbientOverlayProps) {
  return null;
}
