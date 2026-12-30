import { useEffect, useRef, type RefObject } from 'react';
import type { LauncherAmbientEffect } from '../types';
import { playSoftBubblePop } from '../lib/launcherThemes';

interface AmbientItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  hue: number;
  opacity: number;
}

interface PopRipple {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

interface DesktopAmbientOverlayProps {
  surfaceRef: RefObject<HTMLElement | null>;
  effect: LauncherAmbientEffect;
  soundFx?: boolean;
  compact?: boolean;
}

export function DesktopAmbientOverlay({
  surfaceRef,
  effect,
  soundFx = false,
  compact = false,
}: DesktopAmbientOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemsRef = useRef<AmbientItem[]>([]);
  const popsRef = useRef<PopRipple[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const surface = surfaceRef.current;
    if (effect === 'none' || !canvas || !surface) {
      itemsRef.current = [];
      popsRef.current = [];
      return;
    }

    const count = compact ? 14 : effect === 'snow' ? 46 : effect === 'bubbles' ? 18 : 26;
    const rect = surface.getBoundingClientRect();
    const w0 = Math.max(240, rect.width || 800);
    const h0 = Math.max(180, rect.height || 500);

    const makeItem = (fromEdge = false): AmbientItem => {
      if (effect === 'bubbles') {
        const r = compact ? 10 + Math.random() * 14 : 15 + Math.random() * 24;
        return {
          x: Math.random() * w0,
          y: fromEdge ? h0 + r + Math.random() * 40 : Math.random() * h0,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -(0.38 + Math.random() * 0.55),
          r,
          phase: Math.random() * Math.PI * 2,
          hue: 185 + Math.random() * 130,
          opacity: 0.45 + Math.random() * 0.3,
        };
      }
      if (effect === 'snow') {
        const r = compact ? 2 + Math.random() * 2.5 : 2.2 + Math.random() * 4;
        return {
          x: Math.random() * w0,
          y: fromEdge ? -10 - Math.random() * 30 : Math.random() * h0,
          vx: (Math.random() - 0.4) * 0.45,
          vy: 0.65 + Math.random() * 1.15,
          r,
          phase: Math.random() * Math.PI * 2,
          hue: 205,
          opacity: 0.55 + Math.random() * 0.4,
        };
      }
      if (effect === 'sakura') {
        const r = compact ? 4 + Math.random() * 4 : 5 + Math.random() * 5;
        return {
          x: Math.random() * w0,
          y: fromEdge ? -12 - Math.random() * 30 : Math.random() * h0,
          vx: 0.35 + Math.random() * 0.6,
          vy: 0.55 + Math.random() * 0.85,
          r,
          phase: Math.random() * Math.PI * 2,
          hue: 335 + Math.random() * 20,
          opacity: 0.65 + Math.random() * 0.25,
        };
      }
      if (effect === 'pixels') {
        const r = compact ? 5 + Math.random() * 5 : 6 + Math.random() * 7;
        return {
          x: Math.random() * w0,
          y: fromEdge ? h0 + 12 : Math.random() * h0,
          vx: (Math.random() - 0.5) * 0.3,
          vy: -(0.3 + Math.random() * 0.55),
          r,
          phase: Math.random() * Math.PI * 2,
          hue: [145, 190, 45, 280][Math.floor(Math.random() * 4)],
          opacity: 0.42 + Math.random() * 0.35,
        };
      }
      // fireflies
      const r = compact ? 2.5 + Math.random() * 2 : 3 + Math.random() * 3;
      return {
        x: Math.random() * w0,
        y: Math.random() * h0,
        vx: (Math.random() - 0.5) * 0.45,
        vy: (Math.random() - 0.5) * 0.35,
        r,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random() > 0.4 ? 46 : 178,
        opacity: 0.55 + Math.random() * 0.4,
      };
    };

    itemsRef.current = Array.from({ length: count }, () => makeItem(false));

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

    const onMouseDown = (e: MouseEvent) => {
      if (effect !== 'bubbles') return;
      const r = surface.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const list = itemsRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i];
        const dx = mx - b.x;
        const dy = my - b.y;
        if (dx * dx + dy * dy <= (b.r + 10) * (b.r + 10)) {
          popsRef.current.push({
            x: b.x,
            y: b.y,
            r: b.r,
            life: 0,
            maxLife: 18,
            color: `hsla(${b.hue}, 90%, 75%, 0.9)`,
          });
          if (soundFx) playSoftBubblePop();
          list[i] = makeItem(true);
          break;
        }
      }
    };

    surface.addEventListener('mousedown', onMouseDown);

    let rafId = 0;
    const tick = () => {
      const ctx = canvas.getContext('2d');
      const r = surface.getBoundingClientRect();
      const w = r.width;
      const h = r.height;
      if (ctx && w > 0 && h > 0) {
        ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < itemsRef.current.length; i++) {
          const it = itemsRef.current[i];
          it.phase += 0.032;
          it.x += it.vx + Math.sin(it.phase) * (effect === 'bubbles' || effect === 'sakura' ? 0.35 : 0.18);
          it.y += it.vy;

          if (effect === 'bubbles' || effect === 'pixels') {
            if (it.y < -it.r * 2) itemsRef.current[i] = makeItem(true);
            if (it.x < -30) it.x = w + 20;
            if (it.x > w + 30) it.x = -20;
          } else if (effect === 'snow' || effect === 'sakura') {
            if (it.y > h + 20) itemsRef.current[i] = makeItem(true);
            if (it.x > w + 30) it.x = -20;
            if (it.x < -30) it.x = w + 20;
          } else {
            if (it.x < 10 || it.x > w - 10) it.vx *= -1;
            if (it.y < 10 || it.y > h - 10) it.vy *= -1;
          }

          ctx.save();
          if (effect === 'bubbles') {
            const g = ctx.createRadialGradient(
              it.x - it.r * 0.32,
              it.y - it.r * 0.32,
              it.r * 0.1,
              it.x,
              it.y,
              it.r,
            );
            g.addColorStop(0, 'rgba(255,255,255,0.55)');
            g.addColorStop(0.55, `hsla(${it.hue}, 85%, 78%, 0.14)`);
            g.addColorStop(0.88, `hsla(${(it.hue + 60) % 360}, 92%, 72%, 0.35)`);
            g.addColorStop(1, 'rgba(255,255,255,0.72)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.65)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.beginPath();
            ctx.ellipse(it.x - it.r * 0.35, it.y - it.r * 0.35, it.r * 0.22, it.r * 0.12, -0.6, 0, Math.PI * 2);
            ctx.fill();
          } else if (effect === 'snow') {
            ctx.globalAlpha = it.opacity;
            ctx.fillStyle = '#FFFFFF';
            ctx.shadowColor = 'rgba(186, 230, 253, 0.8)';
            ctx.shadowBlur = 4;
            ctx.beginPath();
            ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
            ctx.fill();
          } else if (effect === 'sakura') {
            ctx.globalAlpha = it.opacity;
            ctx.translate(it.x, it.y);
            ctx.rotate(it.phase);
            ctx.fillStyle = `hsl(${it.hue}, 92%, 82%)`;
            ctx.beginPath();
            ctx.ellipse(0, 0, it.r, it.r * 0.56, 0, 0, Math.PI * 2);
            ctx.fill();
          } else if (effect === 'pixels') {
            ctx.globalAlpha = it.opacity;
            ctx.translate(it.x, it.y);
            ctx.rotate(Math.sin(it.phase * 0.5) * 0.25);
            ctx.fillStyle = `hsla(${it.hue}, 82%, 58%, 0.72)`;
            ctx.fillRect(-it.r / 2, -it.r / 2, it.r, it.r);
            ctx.strokeStyle = 'rgba(255,255,255,0.45)';
            ctx.lineWidth = 1;
            ctx.strokeRect(-it.r / 2, -it.r / 2, it.r, it.r);
          } else {
            const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(it.phase * 1.8));
            ctx.globalAlpha = it.opacity * pulse;
            const g = ctx.createRadialGradient(it.x, it.y, 0, it.x, it.y, it.r * 3.4);
            g.addColorStop(0, '#FFFFFF');
            g.addColorStop(0.35, `hsla(${it.hue}, 95%, 68%, 0.9)`);
            g.addColorStop(1, 'transparent');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(it.x, it.y, it.r * 3.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Pop ripples + droplets for popped bubbles
        for (let i = popsRef.current.length - 1; i >= 0; i--) {
          const p = popsRef.current[i];
          p.life += 1;
          if (p.life >= p.maxLife) {
            popsRef.current.splice(i, 1);
            continue;
          }
          const t = p.life / p.maxLife;
          ctx.save();
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r + t * 18, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          for (let d = 0; d < 6; d++) {
            const a = (d / 6) * Math.PI * 2 + 0.3;
            const dist = p.r * 0.7 + t * 20;
            ctx.beginPath();
            ctx.arc(p.x + Math.cos(a) * dist, p.y + Math.sin(a) * dist, 1.8 * (1 - t), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      surface.removeEventListener('mousedown', onMouseDown);
      ro.disconnect();
    };
  }, [effect, soundFx, compact, surfaceRef]);

  if (effect === 'none') return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-20 w-full h-full"
        aria-hidden="true"
      />
      {effect === 'snow' && !compact && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5 z-20"
          style={{
            background:
              'linear-gradient(to top, rgba(255,255,255,0.72) 0%, rgba(224,242,254,0.35) 55%, transparent 100%)',
          }}
          aria-hidden="true"
        />
      )}
    </>
  );
}
