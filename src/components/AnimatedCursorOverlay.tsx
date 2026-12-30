import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { LauncherCursorStyle } from '../types';
import { getCursorDef } from '../lib/launcherThemes';

interface CursorGlyphProps {
  styleId: LauncherCursorStyle;
  size?: number;
  animate?: boolean;
}

export function CursorGlyph({ styleId, size = 30, animate = false }: CursorGlyphProps) {
  const uid = useId().replace(/:/g, '');
  const floatCls = animate ? 'cursor-anim-float' : '';
  const sparkCls = animate ? 'cursor-anim-sparkle' : '';
  const enchantCls = animate ? 'cursor-anim-enchant' : '';

  if (styleId === 'roblox') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <linearGradient id={`rbx_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="52%" stopColor="#E0F2FE" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        {/* Sleek tilted glossy Roblox pointer oriented with top-left corner at (5,5) */}
        <g transform="rotate(-14 17 17)">
          <rect
            x="6.5"
            y="6.5"
            width="21"
            height="21"
            rx="4"
            fill={`url(#rbx_${uid})`}
            stroke="#0F172A"
            strokeWidth="2.1"
          />
          <rect
            x="8.5"
            y="8.5"
            width="17"
            height="17"
            rx="2.6"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            opacity="0.85"
          />
          <rect
            x="13.8"
            y="13.8"
            width="6.4"
            height="6.4"
            rx="1.1"
            fill="#0F172A"
            stroke="#38BDF8"
            strokeWidth="1.2"
          />
        </g>
        {animate && (
          <path
            d="M29.5 4.5l1.1 2.7 2.7 1.1-2.7 1.1-1.1 2.7-1.1-2.7-2.7-1.1 2.7-1.1 1.1-2.7z"
            fill="#38BDF8"
            className={sparkCls}
          />
        )}
      </svg>
    );
  }

  if (styleId === 'minecraft_sword') {
    return (
      <svg
        viewBox="0 0 16 16"
        width={size}
        height={size}
        shapeRendering="crispEdges"
        className={floatCls}
        aria-hidden="true"
      >
        {/* True 16x16 pixel-art Minecraft Enchanted Diamond Sword */}
        {/* Blade dark outline */}
        <path
          d="M1 1h3v1h1v1h1v1h1v1h1v1h1v1h1v1H9v1H8v1H7V9H6V8H5V7H4V6H3V5H2V4H1V1z"
          fill="#0E4D64"
        />
        {/* Blade cyan & bright specular spine */}
        <rect x="2" y="2" width="2" height="1" fill="#CCFBF1" />
        <rect x="2" y="3" width="1" height="1" fill="#67E8F9" />
        <rect x="3" y="3" width="2" height="1" fill="#CCFBF1" />
        <rect x="4" y="4" width="2" height="1" fill="#67E8F9" />
        <rect x="5" y="5" width="2" height="1" fill="#CCFBF1" />
        <rect x="6" y="6" width="2" height="1" fill="#22D3EE" />
        <rect x="7" y="7" width="2" height="1" fill="#67E8F9" />
        <rect x="8" y="8" width="2" height="1" fill="#22D3EE" />
        <rect x="3" y="4" width="1" height="1" fill="#14B8A6" />
        <rect x="4" y="5" width="1" height="1" fill="#14B8A6" />
        <rect x="5" y="6" width="1" height="1" fill="#14B8A6" />
        <rect x="6" y="7" width="1" height="1" fill="#14B8A6" />
        <rect x="7" y="8" width="1" height="1" fill="#14B8A6" />
        {/* Enchantment shimmer overlay */}
        {animate && (
          <g className={enchantCls}>
            <rect x="3" y="2" width="2" height="2" fill="#E879F9" />
            <rect x="5" y="5" width="2" height="2" fill="#C084FC" />
            <rect x="8" y="7" width="2" height="2" fill="#E879F9" />
          </g>
        )}
        {/* Crossguard */}
        <rect x="11" y="7" width="1" height="3" fill="#0F172A" />
        <rect x="7" y="11" width="3" height="1" fill="#0F172A" />
        <rect x="10" y="8" width="1" height="2" fill="#22D3EE" />
        <rect x="8" y="10" width="2" height="1" fill="#22D3EE" />
        <rect x="9" y="9" width="2" height="2" fill="#0E7490" />
        {/* Wooden handle */}
        <rect x="10" y="10" width="2" height="2" fill="#92400E" />
        <rect x="11" y="11" width="2" height="2" fill="#78350F" />
        <rect x="12" y="12" width="2" height="2" fill="#451A03" />
        {/* Diamond pommel */}
        <rect x="13" y="13" width="2" height="2" fill="#0E4D64" />
        <rect x="13" y="13" width="1" height="1" fill="#67E8F9" />
      </svg>
    );
  }

  if (styleId === 'minecraft_pick') {
    return (
      <svg
        viewBox="0 0 16 16"
        width={size}
        height={size}
        shapeRendering="crispEdges"
        className={floatCls}
        aria-hidden="true"
      >
        {/* True 16x16 pixel-art Minecraft Diamond Pickaxe */}
        {/* Outline of curved diamond head */}
        <path
          d="M1 2h4v1h3v1h2v1h1v2h1v3h1v3h-2v-2h-1V9H9V7H7V5H5V4H2V3H1V2z"
          fill="#0E4D64"
        />
        <rect x="1" y="4" width="2" height="2" fill="#0E4D64" />
        <rect x="2" y="2" width="3" height="1" fill="#67E8F9" />
        <rect x="5" y="3" width="3" height="1" fill="#22D3EE" />
        <rect x="7" y="4" width="2" height="1" fill="#A5F3FC" />
        <rect x="9" y="5" width="1" height="2" fill="#22D3EE" />
        <rect x="10" y="7" width="1" height="2" fill="#06B6D4" />
        <rect x="11" y="9" width="1" height="3" fill="#22D3EE" />
        <rect x="2" y="3" width="1" height="2" fill="#A5F3FC" />
        {/* Wooden handle */}
        <rect x="5" y="5" width="2" height="2" fill="#78350F" />
        <rect x="6" y="6" width="2" height="2" fill="#B45309" />
        <rect x="8" y="8" width="2" height="2" fill="#92400E" />
        <rect x="9" y="9" width="2" height="2" fill="#78350F" />
        <rect x="11" y="11" width="2" height="2" fill="#B45309" />
        <rect x="12" y="12" width="2" height="2" fill="#78350F" />
        <rect x="13" y="13" width="2" height="2" fill="#451A03" />
        {animate && (
          <g className={sparkCls}>
            <rect x="1" y="1" width="1" height="1" fill="#FFFFFF" />
            <rect x="8" y="3" width="1" height="1" fill="#E879F9" />
          </g>
        )}
      </svg>
    );
  }

  if (styleId === 'creeper') {
    return (
      <svg
        viewBox="0 0 16 16"
        width={size}
        height={size}
        shapeRendering="crispEdges"
        className={floatCls}
        aria-hidden="true"
      >
        {/* Pixel corner pointer + authentic Minecraft Creeper mosaic */}
        <rect x="1" y="1" width="2" height="2" fill="#86EFAC" />
        <rect x="2" y="2" width="2" height="2" fill="#22C55E" />
        <rect x="3" y="3" width="12" height="12" fill="#14532D" />
        <rect x="4" y="4" width="10" height="10" fill="#22C55E" />
        {/* Creeper pixel texture */}
        <rect x="4" y="4" width="3" height="2" fill="#4ADE80" />
        <rect x="9" y="4" width="3" height="2" fill="#16A34A" />
        <rect x="12" y="5" width="2" height="3" fill="#4ADE80" />
        <rect x="4" y="8" width="2" height="4" fill="#16A34A" />
        <rect x="11" y="10" width="3" height="3" fill="#4ADE80" />
        <rect x="6" y="12" width="3" height="2" fill="#16A34A" />
        {/* Eyes & iconic frown */}
        <rect x="5" y="6" width="3" height="2" fill="#052E16" />
        <rect x="10" y="6" width="3" height="2" fill="#052E16" />
        <rect x="8" y="8" width="2" height="2" fill="#052E16" />
        <rect x="7" y="9" width="4" height="2" fill="#052E16" />
        <rect x="7" y="11" width="1" height="2" fill="#052E16" />
        <rect x="10" y="11" width="1" height="2" fill="#052E16" />
        {animate && <rect x="1" y="1" width="1" height="1" fill="#FFFFFF" className={sparkCls} />}
      </svg>
    );
  }

  if (styleId === 'kitty') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <radialGradient id={`paw_${uid}`} cx="38%" cy="35%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#FFF1F2" />
            <stop offset="100%" stopColor="#FBCFE8" />
          </radialGradient>
        </defs>
        {/* Adorable glossy kawaii Kitty Paw pointing top-left cleanly */}
        <g transform="rotate(-32 18 18)">
          {/* Three cute toe tips */}
          <ellipse cx="11" cy="11.5" rx="3.4" ry="4.4" fill={`url(#paw_${uid})`} stroke="#EC4899" strokeWidth="1.6" />
          <ellipse cx="18" cy="8.5" rx="3.6" ry="4.8" fill={`url(#paw_${uid})`} stroke="#EC4899" strokeWidth="1.6" />
          <ellipse cx="25" cy="11.5" rx="3.4" ry="4.4" fill={`url(#paw_${uid})`} stroke="#EC4899" strokeWidth="1.6" />
          {/* Main plump paw */}
          <path
            d="M9.5 21.5c0-4.7 3.8-8.2 8.5-8.2s8.5 3.5 8.5 8.2c0 4.8-3.4 8-8.5 8s-8.5-3.2-8.5-8z"
            fill={`url(#paw_${uid})`}
            stroke="#EC4899"
            strokeWidth="1.7"
          />
          {/* Pink toe bean pads */}
          <ellipse cx="11" cy="11.8" rx="1.6" ry="2.2" fill="#F472B6" />
          <ellipse cx="18" cy="9" rx="1.8" ry="2.4" fill="#F472B6" />
          <ellipse cx="25" cy="11.8" rx="1.6" ry="2.2" fill="#F472B6" />
          {/* Cute heart main pad */}
          <path
            d="M18 20c0-1.6 1.5-2.6 2.8-2.6 1.4 0 2.5 1.1 2.5 2.5 0 2.6-5.3 5.7-5.3 5.7s-5.3-3.1-5.3-5.7c0-1.4 1.1-2.5 2.5-2.5 1.3 0 2.8 1 2.8 2.6z"
            fill="#FB7185"
          />
        </g>
        {animate && (
          <path
            d="M29 5l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2z"
            fill="#F472B6"
            className={sparkCls}
          />
        )}
      </svg>
    );
  }

  if (styleId === 'bear') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <radialGradient id={`hood_${uid}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="65%" stopColor="#EAB308" />
            <stop offset="100%" stopColor="#CA8A04" />
          </radialGradient>
        </defs>
        {/* Top-left bear ear neatly marks click hotspot near (6,6) */}
        <circle cx="9.5" cy="9.5" r="5.2" fill={`url(#hood_${uid})`} stroke="#78350F" strokeWidth="1.6" />
        <circle cx="9.8" cy="9.8" r="2.5" fill="#92400E" />
        <circle cx="26.5" cy="9.5" r="5.2" fill={`url(#hood_${uid})`} stroke="#78350F" strokeWidth="1.6" />
        <circle cx="26.2" cy="9.8" r="2.5" fill="#92400E" />
        {/* Hood */}
        <circle cx="18" cy="19.5" r="12.5" fill={`url(#hood_${uid})`} stroke="#78350F" strokeWidth="1.6" />
        {/* Brown bear face */}
        <circle cx="18" cy="20.2" r="8.6" fill="#7C3F18" />
        {/* Rosy cheeks */}
        <ellipse cx="12.3" cy="21.8" rx="1.7" ry="1.1" fill="#FB7185" opacity="0.55" />
        <ellipse cx="23.7" cy="21.8" rx="1.7" ry="1.1" fill="#FB7185" opacity="0.55" />
        {/* Big shiny eyes */}
        <circle cx="14.6" cy="19" r="1.8" fill="#1E1B18" />
        <circle cx="21.4" cy="19" r="1.8" fill="#1E1B18" />
        <circle cx="14.1" cy="18.3" r="0.7" fill="#FFFFFF" />
        <circle cx="20.9" cy="18.3" r="0.7" fill="#FFFFFF" />
        {/* Cream muzzle & smile */}
        <ellipse cx="18" cy="23.2" rx="3.9" ry="2.8" fill="#FEF3C7" />
        <ellipse cx="18" cy="22.1" rx="1.4" ry="1" fill="#291709" />
        <path d="M16.5 23.8c.5.7 2.5.7 3 0" fill="none" stroke="#291709" strokeWidth="1.1" strokeLinecap="round" />
        {animate && (
          <path
            d="M30.5 18l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2z"
            fill="#FACC15"
            className={sparkCls}
          />
        )}
      </svg>
    );
  }

  if (styleId === 'wand') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <linearGradient id={`st_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="55%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id={`hd_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#C084FC" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <line x1="12.5" y1="12.5" x2="31" y2="31" stroke="#4C1D95" strokeWidth="5.8" strokeLinecap="round" />
        <line x1="12.5" y1="12.5" x2="31" y2="31" stroke={`url(#hd_${uid})`} strokeWidth="3.6" strokeLinecap="round" />
        <path
          d="M11 2l2.3 5.2 5.7.6-4.3 3.7 1.3 5.5-5-3-5 3 1.3-5.5L3 7.8l5.7-.6L11 2z"
          fill={`url(#st_${uid})`}
          stroke="#92400E"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <circle cx="11" cy="10.2" r="1.8" fill="#FFFFFF" opacity="0.85" />
        {animate && (
          <>
            <circle cx="24" cy="9" r="2" fill="#F472B6" className={sparkCls} />
            <circle cx="8" cy="24" r="1.7" fill="#38BDF8" className={sparkCls} />
          </>
        )}
      </svg>
    );
  }

  if (styleId === 'rocket') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <linearGradient id={`rk_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>
        {/* Exhaust flame */}
        <path
          d="M22 22l9 6-3 3-6-9z"
          fill="#F97316"
          className={animate ? sparkCls : ''}
        />
        <path d="M22.5 22.5l5.5 3.5-2 2-3.5-5.5z" fill="#FDE047" />
        {/* Side fins */}
        <path d="M16 20l-4 7 6-2z" fill="#EF4444" stroke="#0F172A" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M20 16l7-4-2 6z" fill="#EF4444" stroke="#0F172A" strokeWidth="1.2" strokeLinejoin="round" />
        {/* Glossy rocket body pointing toward (3,3) */}
        <path
          d="M3.5 3.5c6 1 13 5 18 10l4 8-4 4-8-4c-5-5-9-12-10-18z"
          fill={`url(#rk_${uid})`}
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Red nose cone */}
        <path d="M3.5 3.5c3.5.7 7 2.2 9.8 4.4L7.9 13.3C5.7 10.5 4.2 7 3.5 3.5z" fill="#EF4444" />
        {/* Glowing porthole */}
        <circle cx="15" cy="15" r="3.4" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.3" />
        <circle cx="14.1" cy="14.1" r="1.1" fill="#FFFFFF" />
      </svg>
    );
  }

  if (styleId === 'pixel') {
    return (
      <svg viewBox="0 0 36 36" width={size} height={size} className={floatCls} aria-hidden="true">
        <defs>
          <linearGradient id={`neo_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#A3E635" />
          </linearGradient>
        </defs>
        <path
          d="M4 3l22 14.5-9.5 2.4 5.2 9.8-3.8 2-5.2-9.8L6.5 27.5 4 3z"
          fill="#0F172A"
          stroke={`url(#neo_${uid})`}
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path
          d="M6.8 7.2l13.2 8.7-5.8 1.5 3.4 6.4-1.3.7-3.4-6.4-3.7 3.7-2.4-14.6z"
          fill={`url(#neo_${uid})`}
          opacity="0.88"
        />
        {animate && <circle cx="27" cy="9" r="2.2" fill="#A3E635" className={sparkCls} />}
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path
        d="M6 4l16 12-7 1.5 3.5 8-3 1.3-3.5-8L6 23V4z"
        fill="#FFFFFF"
        stroke="#0F172A"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface TrailParticle {
  kind: 'particle' | 'ring' | 'slash' | 'stamp';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  rot: number;
  vRot: number;
  color: string;
  secondaryColor?: string;
  shape: 'square' | 'diamond' | 'heart' | 'star' | 'spark' | 'paw';
}

interface AnimatedDesktopCursorProps {
  surfaceRef: RefObject<HTMLElement | null>;
  cursorStyle: LauncherCursorStyle;
  showTrail: boolean;
  paused?: boolean;
}

export function AnimatedDesktopCursor({
  surfaceRef,
  cursorStyle,
  showTrail,
  paused = false,
}: AnimatedDesktopCursorProps) {
  const def = getCursorDef(cursorStyle);
  const enabled = cursorStyle !== 'default' && !paused;

  const cursorBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<TrailParticle[]>([]);
  const lastSpawnRef = useRef(0);
  const [visible, setVisible] = useState(false);
  const [clicking, setClicking] = useState(false);
  const [overTarget, setOverTarget] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      setOverTarget(false);
      particlesRef.current = [];
      return;
    }

    const surface = surfaceRef.current;
    if (!surface) return;

    const spawnBurst = (cx: number, cy: number, count: number, burst: boolean) => {
      if (!showTrail) return;
      const list = particlesRef.current;

      if (burst) {
        // Expanding shockwave / reticle ring
        list.push({
          kind: def.clickFx === 'slash' ? 'slash' : 'ring',
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          size: def.clickFx === 'slash' ? 28 : 10,
          life: 0,
          maxLife: def.clickFx === 'slash' ? 18 : 24,
          rot: -0.6 + Math.random() * 0.4,
          vRot: 0,
          color: def.trailColors[0] || '#38BDF8',
          secondaryColor: def.trailColors[2] || '#FFFFFF',
          shape: def.trailShape,
        });

        // Persistent click stamp for playful cursors
        if (def.clickFx === 'paw' || def.clickFx === 'star' || def.clickFx === 'cube' || def.clickFx === 'hiss') {
          list.push({
            kind: 'stamp',
            x: cx + 2,
            y: cy + 4,
            vx: 0,
            vy: -0.15,
            size: def.clickFx === 'paw' ? 11 : 9,
            life: 0,
            maxLife: 88,
            rot: (Math.random() - 0.5) * 0.45,
            vRot: 0,
            color: def.trailColors[0] || '#F472B6',
            shape: def.clickFx === 'paw' ? 'paw' : def.trailShape,
          });
        }
      }

      for (let i = 0; i < count; i++) {
        if (list.length > 110) list.shift();
        const angle = Math.random() * Math.PI * 2;
        const speed = burst ? 1.5 + Math.random() * 3.1 : 0.4 + Math.random() * 1.1;
        list.push({
          kind: 'particle',
          x: cx + (Math.random() - 0.5) * 8,
          y: cy + (Math.random() - 0.5) * 8,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (burst ? 0.6 : 0.25),
          size: burst ? 5.5 + Math.random() * 5 : 3.8 + Math.random() * 3.8,
          life: 0,
          maxLife: burst ? 32 + Math.random() * 14 : 20 + Math.random() * 12,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.16,
          color: def.trailColors[Math.floor(Math.random() * def.trailColors.length)],
          shape: def.trailShape,
        });
      }
    };

    const onMove = (e: MouseEvent) => {
      const rect = surface.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (cursorBoxRef.current) {
        cursorBoxRef.current.style.transform = `translate3d(${x - 4}px, ${y - 4}px, 0)`;
      }
      const targetEl = e.target as HTMLElement | null;
      const isTile = Boolean(targetEl?.closest?.('[data-desktop-tile],[data-interactive-prop]'));
      setOverTarget(isTile);
      setVisible(true);
      const now = performance.now();
      if (showTrail && now - lastSpawnRef.current > (isTile ? 22 : 30)) {
        lastSpawnRef.current = now;
        spawnBurst(x + 12, y + 12, 1, false);
      }
    };

    const onLeave = () => {
      setVisible(false);
      setOverTarget(false);
    };

    const onDown = (e: MouseEvent) => {
      const rect = surface.getBoundingClientRect();
      setClicking(true);
      window.setTimeout(() => setClicking(false), 185);
      spawnBurst(e.clientX - rect.left + 6, e.clientY - rect.top + 6, 11, true);
    };

    surface.addEventListener('mousemove', onMove, { passive: true });
    surface.addEventListener('mouseleave', onLeave);
    surface.addEventListener('mousedown', onDown);

    return () => {
      surface.removeEventListener('mousemove', onMove);
      surface.removeEventListener('mouseleave', onLeave);
      surface.removeEventListener('mousedown', onDown);
    };
  }, [enabled, surfaceRef, showTrail, def]);

  // 60fps Canvas loop for animated trails, rings, slashes & stamps
  useEffect(() => {
    const canvas = canvasRef.current;
    const surface = surfaceRef.current;
    if (!enabled || !showTrail || !canvas || !surface) return;

    let rafId = 0;
    const syncSize = () => {
      const r = surface.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(surface);

    const drawHeart = (ctx: CanvasRenderingContext2D, s: number) => {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(-s * 0.55, -s * 0.25, -s * 0.9, s * 0.3, 0, s * 0.95);
      ctx.bezierCurveTo(s * 0.9, s * 0.3, s * 0.55, -s * 0.25, 0, s * 0.35);
      ctx.fill();
    };

    const drawPaw = (ctx: CanvasRenderingContext2D, s: number) => {
      ctx.beginPath();
      ctx.ellipse(0, s * 0.22, s * 0.45, s * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      const toes = [
        [-s * 0.42, -s * 0.28],
        [0, -s * 0.46],
        [s * 0.42, -s * 0.28],
      ];
      for (const [tx, ty] of toes) {
        ctx.beginPath();
        ctx.ellipse(tx, ty, s * 0.19, s * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawStar = (ctx: CanvasRenderingContext2D, s: number) => {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * s * 0.36, Math.sin(a + Math.PI / 4) * s * 0.36);
      }
      ctx.closePath();
      ctx.fill();
    };

    const tick = () => {
      const ctx = canvas.getContext('2d');
      const r = surface.getBoundingClientRect();
      if (ctx) {
        ctx.clearRect(0, 0, r.width, r.height);
        const list = particlesRef.current;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.life += 1;
          if (p.life >= p.maxLife) {
            list.splice(i, 1);
            continue;
          }
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vRot;
          const progress = p.life / p.maxLife;
          const alpha = 1 - progress;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);

          if (p.kind === 'ring') {
            ctx.globalAlpha = alpha * 0.85;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(1.2, 3 * alpha);
            ctx.beginPath();
            ctx.arc(0, 0, p.size + progress * 24, 0, Math.PI * 2);
            ctx.stroke();
          } else if (p.kind === 'slash') {
            ctx.globalAlpha = alpha * 0.92;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(2, 5.5 * alpha);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, p.size + progress * 10, -Math.PI * 0.72, Math.PI * 0.22);
            ctx.stroke();
            ctx.strokeStyle = p.secondaryColor || '#FFFFFF';
            ctx.lineWidth = Math.max(1, 2.5 * alpha);
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.78 + progress * 12, -Math.PI * 0.65, Math.PI * 0.14);
            ctx.stroke();
          } else if (p.kind === 'stamp') {
            ctx.globalAlpha = Math.min(0.68, alpha * 0.85);
            ctx.fillStyle = p.color;
            if (p.shape === 'paw') {
              drawPaw(ctx, p.size);
            } else if (p.shape === 'star') {
              drawStar(ctx, p.size);
            } else {
              ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            }
          } else {
            const sc = 0.65 + alpha * 0.5;
            ctx.globalAlpha = alpha * 0.9;
            ctx.fillStyle = p.color;
            const s = p.size * sc;
            if (p.shape === 'heart') {
              drawHeart(ctx, s);
            } else if (p.shape === 'star') {
              drawStar(ctx, s);
            } else if (p.shape === 'diamond') {
              ctx.rotate(Math.PI / 4);
              ctx.fillRect(-s / 2, -s / 2, s, s);
            } else if (p.shape === 'square') {
              ctx.fillRect(-s / 2, -s / 2, s, s);
            } else {
              ctx.beginPath();
              ctx.arc(0, 0, s * 0.45, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [enabled, showTrail, surfaceRef]);

  if (!enabled) return null;

  const getClickTransform = () => {
    if (!clicking) {
      return overTarget ? 'scale(1.1) rotate(-4deg)' : 'rotate(0deg) scale(1)';
    }
    switch (def.clickFx) {
      case 'slash':
        return 'rotate(-54deg) translate(-2px, 3px) scale(1.22)';
      case 'mine':
        return 'rotate(-48deg) translate(2px, 5px) scale(1.18)';
      case 'cube':
        return 'rotate(26deg) scale(1.16)';
      case 'thrust':
        return 'translate(-4px, -4px) scale(1.18)';
      case 'paw':
        return 'scale(0.88) translate(1px, 3px)';
      case 'star':
        return 'rotate(18deg) scale(1.22)';
      case 'hiss':
        return 'scale(1.24)';
      default:
        return 'rotate(-14deg) scale(1.14)';
    }
  };

  return (
    <>
      {showTrail && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 z-30 w-full h-full"
          aria-hidden="true"
        />
      )}
      <div
        ref={cursorBoxRef}
        className={`pointer-events-none absolute top-0 left-0 z-40 transition-opacity duration-100 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ willChange: 'transform' }}
        aria-hidden="true"
      >
        {/* Game-like reactive cursor aura */}
        {showTrail && (
          <div
            className="absolute -left-3 -top-3 w-11 h-11 rounded-full transition-transform duration-150"
            style={{
              background: `radial-gradient(circle, ${def.auraColor} 0%, transparent 72%)`,
              transform: clicking ? 'scale(1.55)' : overTarget ? 'scale(1.28)' : 'scale(0.92)',
            }}
          />
        )}
        <div
          className="relative transition-transform duration-100 drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]"
          style={{
            transformOrigin: '4px 4px',
            transform: getClickTransform(),
          }}
        >
          <CursorGlyph styleId={cursorStyle} size={34} animate />
        </div>
      </div>
    </>
  );
}
