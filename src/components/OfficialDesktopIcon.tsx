import type { CSSProperties } from 'react';

interface OfficialDesktopIconProps {
  kind: 'app' | 'folder' | 'site';
  name: string;
  target?: string;
  size?: number;
  locked?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Renders authentic, recognizable official app / folder / browser SVG icons
 * matching the real icons children see on Windows 11 desktops.
 */
export function OfficialDesktopIcon({
  kind,
  name,
  target = '',
  size = 44,
  locked = false,
  className = '',
  style,
}: OfficialDesktopIconProps) {
  const key = `${name} ${target}`.toLowerCase();
  const wrapStyle: CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    filter: locked ? 'grayscale(0.35) brightness(0.86)' : 'drop-shadow(0 3px 6px rgba(0,0,0,0.32))',
    ...style,
  };

  if (kind === 'folder') {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <WindowsFolderIcon size={size} />
      </span>
    );
  }

  // Figma — official 5-shape brand mark on dark rounded square
  if (key.includes('figma')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#1E1E1E" />
          <path d="M23 14h9v12h-9a6 6 0 1 1 0-12Z" fill="#F24E1E" />
          <path d="M32 14h9a6 6 0 1 1 0 12h-9V14Z" fill="#FF7262" />
          <path d="M23 26h9v12h-9a6 6 0 1 1 0-12Z" fill="#A259FF" />
          <circle cx="38" cy="32" r="6" fill="#1ABCFE" />
          <path d="M23 38h9v6a6 6 0 1 1-6-6h-3Z" fill="#0ACF83" />
        </svg>
      </span>
    );
  }

  // VS Code — official blue ribbon icon
  if (key.includes('vs code') || key.includes('vscode') || key.includes('code.exe') || /\bcode\b/.test(key)) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#FFFFFF" />
          <path d="M44.5 11.2 26.2 28.4 15.8 20.6l-4.3 2.5v17.8l4.3 2.5 10.4-7.8 18.3 17.2 8-3.9V15.1l-8-3.9Z" fill="#0065A9" />
          <path d="M52.5 15.1 44.5 11.2v41.6l8-3.9V15.1Z" fill="#1F9CF0" />
          <path d="M11.5 40.9 44.5 11.2v12.4L20.1 43.4l-8.6-2.5Z" fill="#007ACC" opacity="0.92" />
          <path d="M11.5 23.1 44.5 52.8V40.4L20.1 20.6l-8.6 2.5Z" fill="#29B6F6" opacity="0.88" />
          <path d="M44.5 22.8 33.4 32l11.1 9.2V22.8Z" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Scratch 3 — official orange stylized "S" cat emblem
  if (key.includes('scratch')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="15" fill="#F9A825" />
          <rect x="3" y="3" width="58" height="58" rx="13" fill="url(#scrGrad)" />
          <defs>
            <linearGradient id="scrGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFCA28" />
              <stop offset="100%" stopColor="#F57C00" />
            </linearGradient>
          </defs>
          <path
            d="M42.8 20.6c-2.6-2.6-6.9-3.9-11.5-3.4-6.4.7-11.7 4.9-11.7 10.6 0 5.4 4.7 8.1 10.3 9.3l3.1.7c3.6.8 5.2 1.8 5.2 3.8 0 2.5-2.8 4.4-6.7 4.4-4 0-7.2-1.8-9.3-4.3l-5.6 4.7c3.3 4.3 8.8 6.8 14.9 6.8 8.3 0 14.7-4.5 14.7-11.6 0-5.7-4.1-9-10.8-10.5l-3.1-.7c-3-.7-4.7-1.6-4.7-3.4 0-1.9 2.1-3.3 5-3.3 2.7 0 5.2 1 7.1 2.7l3.1-5.8Z"
            fill="#FFFFFF"
            stroke="#5D4037"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="18" r="2.2" fill="#4C97FF" />
          <circle cx="44" cy="46" r="2.6" fill="#4C97FF" />
        </svg>
      </span>
    );
  }

  // Google Chrome — official 4-color circle
  if (key.includes('chrome')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFFFFF" />
          <path d="M32 4a28 28 0 0 1 24.2 14H32a14 14 0 0 0-12.1 7L9.8 14.5A27.9 27.9 0 0 1 32 4Z" fill="#EA4335" />
          <path d="M9.8 14.5 19.9 25a14 14 0 0 0 11 20.9L21.1 57.7A28 28 0 0 1 9.8 14.5Z" fill="#34A853" />
          <path d="M56.2 18A28 28 0 0 1 21.1 57.7l9.8-11.8A14 14 0 0 0 46 32c0-1.4-.2-2.7-.6-4H56.2Z" fill="#FBBC05" />
          <path d="M32 18h24.2a28 28 0 0 1 1.4 10H45.4A14 14 0 0 0 32 18Z" fill="#FBBC05" />
          <circle cx="32" cy="32" r="13.2" fill="#FFFFFF" />
          <circle cx="32" cy="32" r="10.4" fill="#1A73E8" />
        </svg>
      </span>
    );
  }

  // Microsoft Edge — official swirling wave
  if (key.includes('edge') || key.includes('msedge')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="edgeG1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0C59A4" />
              <stop offset="100%" stopColor="#1B9CE2" />
            </linearGradient>
            <linearGradient id="edgeG2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#35C1F1" />
              <stop offset="100%" stopColor="#4CE5B1" />
            </linearGradient>
          </defs>
          <path d="M54.8 41.2A26 26 0 0 1 12.2 46c-5-8-6.4-17.8-2.6-26.2C14.3 9.7 24.4 5 34.4 5c13.2 0 24.4 9.5 24.4 23 0 6.8-3 10.6-8 10.6H31.5c0 4.5 4.2 8.2 10.4 8.2 4.8 0 9.4-2.1 12.9-5.6Z" fill="url(#edgeG1)" />
          <path d="M58.8 28c0-13.5-11.2-23-24.4-23-9.3 0-18 4.4-22.4 13.1 4.2-3.5 9.8-4.7 15.8-4.2 10.8.8 18.6 8.3 18.6 17.5 0 2.5-.6 4.9-1.7 7.2h6.1c5 0 8-3.8 8-10.6Z" fill="url(#edgeG2)" />
          <circle cx="31.5" cy="34.5" r="10.2" fill="#0B2E59" opacity="0.2" />
          <circle cx="31.5" cy="33.5" r="9.6" fill="#0B4F8A" />
        </svg>
      </span>
    );
  }

  // Roblox Studio — official blue tilted square with cutout
  if (key.includes('roblox studio') || key.includes('robloxstudio')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="rbxStud" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <g transform="rotate(14 32 32)">
            <rect x="11" y="11" width="42" height="42" rx="5" fill="url(#rbxStud)" stroke="#FFFFFF" strokeWidth="1.5" />
            <rect x="26" y="26" width="12" height="12" rx="1.5" fill="#FFFFFF" />
          </g>
        </svg>
      </span>
    );
  }

  // Roblox Player — official dark-silver tilted square
  if (key.includes('roblox')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#18181B" />
          <g transform="rotate(15 32 32)">
            <rect x="16" y="16" width="32" height="32" rx="3" fill="#F4F4F5" />
            <rect x="27" y="27" width="10" height="10" rx="1" fill="#18181B" />
          </g>
        </svg>
      </span>
    );
  }

  // Blender — official orange-and-blue emblem
  if (key.includes('blender')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#FFFFFF" />
          <path d="M29.8 14.5 14 27.6c-1.8 1.5-1.5 4.2.5 5.2 2 1 4.2.3 5.5-.8l3.5-2.9c-.4 1.6-.6 3.3-.6 5 0 8.8 7.5 16 16.8 16s16.8-7.2 16.8-16-7.5-16-16.8-16c-1.3 0-2.6.1-3.8.4l-2.3-4.1c-1.1-1.6-2.5-1.4-3.8.1Z" fill="#EA7600" />
          <path d="M12.5 42.5 23 34.4c1.3 4.5 4.6 8.1 9.1 10l-14.2 3.2c-3 .6-7.1-3.5-5.4-5.1Z" fill="#EA7600" />
          <circle cx="39.7" cy="34.1" r="9.4" fill="#FFFFFF" />
          <circle cx="39.7" cy="34.1" r="6.1" fill="#265787" />
        </svg>
      </span>
    );
  }

  // Unity Hub — official isometric cube
  if (key.includes('unity')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#171923" />
          <path d="M32 13 48 22.2v18.4L42 37V27.6L32 33.4 22 27.6V37l-6 3.6V22.2L32 13Z" fill="#FFFFFF" />
          <path d="M32 51 16 41.8v-7.2l8.3 4.8L32 43.9l7.7-4.5 8.3-4.8v7.2L32 51Z" fill="#CBD5E1" />
        </svg>
      </span>
    );
  }

  // Steam — official blue piston circle
  if (key.includes('steam')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="stmGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B2838" />
              <stop offset="100%" stopColor="#2A475E" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="28" fill="url(#stmGrad)" />
          <circle cx="41" cy="24" r="9.2" fill="none" stroke="#FFFFFF" strokeWidth="4.2" />
          <circle cx="41" cy="24" r="4.4" fill="#FFFFFF" />
          <path d="M7.5 39.2 21.5 45a7 7 0 0 0 9.1-3.8l7-10.2-6-4-7 10.2a7 7 0 0 0-3-.2L7.5 31.2" fill="#FFFFFF" />
          <circle cx="24" cy="40.5" r="5" fill="#1B2838" stroke="#FFFFFF" strokeWidth="2.8" />
        </svg>
      </span>
    );
  }

  // Python
  if (key.includes('python') || key.includes('pycharm')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#FFFFFF" />
          <path d="M31.6 11c-9.8 0-9.2 4.3-9.2 4.3v4.5h9.4v1.4H18.5S12 20.4 12 30.2s5.7 9.5 5.7 9.5h3.4v-4.6s-.2-5.7 5.6-5.7h9.4s5.3.1 5.3-5.2V16s.8-5-9.8-5Zm-5.1 3a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z" fill="#3776AB" />
          <path d="M32.4 53c9.8 0 9.2-4.3 9.2-4.3v-4.5h-9.4v-1.4h13.3s6.5.8 6.5-9-5.7-9.5-5.7-9.5h-3.4v4.6s.2 5.7-5.6 5.7h-9.4s-5.3-.1-5.3 5.2V48s-.8 5 9.8 5Zm5.1-3a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z" fill="#FFD43B" />
        </svg>
      </span>
    );
  }

  // GitHub
  if (key.includes('github')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#181717" />
          <path d="M32 14c-10 0-18 8.2-18 18.2 0 8 5.1 14.8 12.2 17.2.9.2 1.2-.4 1.2-.9v-3c-5 1.1-6-2.4-6-2.4-.8-2.1-2-2.6-2-2.6-1.6-1.1.1-1.1.1-1.1 1.8.1 2.7 1.9 2.7 1.9 1.6 2.8 4.2 2 5.2 1.5.2-1.2.6-2 1.1-2.4-4-.5-8.2-2-8.2-9 0-2 .7-3.6 1.9-4.9-.2-.5-.8-2.3.2-4.8 0 0 1.5-.5 5 1.9a17 17 0 0 1 9 0c3.4-2.4 5-1.9 5-1.9 1 2.5.4 4.3.2 4.8 1.2 1.3 1.9 2.9 1.9 4.9 0 7-4.2 8.5-8.2 9 .6.6 1.2 1.6 1.2 3.3v4.9c0 .5.3 1.1 1.2.9C44.9 47 50 40.2 50 32.2 50 22.2 42 14 32 14Z" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Replit
  if (key.includes('replit')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#0F172A" />
          <rect x="17" y="14" width="16" height="12" rx="3" fill="#F26207" />
          <rect x="33" y="26" width="15" height="12" rx="3" fill="#F26207" />
          <rect x="17" y="38" width="16" height="12" rx="3" fill="#F26207" />
        </svg>
      </span>
    );
  }

  // Tinkercad — colorful 3x3 blocks
  if (key.includes('tinkercad')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#FFFFFF" />
          <rect x="10" y="10" width="13" height="13" rx="2" fill="#E53935" />
          <rect x="25.5" y="10" width="13" height="13" rx="2" fill="#FB8C00" />
          <rect x="41" y="10" width="13" height="13" rx="2" fill="#FDD835" />
          <rect x="10" y="25.5" width="13" height="13" rx="2" fill="#43A047" />
          <rect x="25.5" y="25.5" width="13" height="13" rx="2" fill="#00ACC1" />
          <rect x="41" y="25.5" width="13" height="13" rx="2" fill="#1E88E5" />
          <rect x="10" y="41" width="13" height="13" rx="2" fill="#8E24AA" />
          <rect x="25.5" y="41" width="13" height="13" rx="2" fill="#3949AB" />
          <rect x="41" y="41" width="13" height="13" rx="2" fill="#D81B60" />
        </svg>
      </span>
    );
  }

  // Stepik
  if (key.includes('stepik')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#222222" />
          <path d="M18 40h10v6H18v-6Zm0-12h14v6H18v-6Zm14-10h14v6H32v-6Zm6 10h8v18h-8V28Z" fill="#54AD54" />
        </svg>
      </span>
    );
  }

  // Yandex Browser — official red Y on white circle
  if (key.includes('yandex') || key.includes('яндекс') || key.includes('browser.exe')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
          <path d="M32 35.8 14.5 21.4a4.6 4.6 0 0 1 5.9-7.1L32 23.8l11.6-9.5a4.6 4.6 0 0 1 5.9 7.1L32 35.8Z" fill="#FC3F1D" />
          <rect x="27.4" y="29" width="9.2" height="23" rx="4.6" fill="#FC3F1D" />
        </svg>
      </span>
    );
  }

  // Mozilla Firefox — official orange-purple swirling globe
  if (key.includes('firefox')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="ffOrb" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9059FF" />
              <stop offset="100%" stopColor="#3B82F6" />
            </linearGradient>
            <linearGradient id="ffTail" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#FF3647" />
              <stop offset="55%" stopColor="#FF7139" />
              <stop offset="100%" stopColor="#FFD22E" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="24" fill="url(#ffOrb)" />
          <path d="M51 19c4 7 4 17 0 25-5 10-16 16-28 14-12-2-20-13-18-26 1-8 6-15 13-19-2 5-2 10 0 14 2-4 7-7 13-6-5 4-7 10-4 16 3 7 12 10 18 5 6-5 8-14 6-23Z" fill="url(#ffTail)" />
        </svg>
      </span>
    );
  }

  // Brave Browser — official orange lion shield
  if (key.includes('brave')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <path d="M32 6 52 13l-3 28-17 17-17-17-3-28L32 6Z" fill="#FB542B" />
          <path d="M32 14 45 20l-4 7 4 6-8 14-5 3-5-3-8-14 4-6-4-7 13-6Z" fill="#FFFFFF" />
          <path d="M32 23 39 27l-3 5 2 3-6 4-6-4 2-3-3-5 7-4Z" fill="#FB542B" />
        </svg>
      </span>
    );
  }

  // Minecraft — official grass & dirt cube
  if (key.includes('minecraft') || key.includes('tlauncher')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect x="6" y="6" width="52" height="52" rx="10" fill="#795548" />
          <path d="M6 16a10 10 0 0 1 10-10h32a10 10 0 0 1 10 10v10h-6v7h-8v-5h-7v9h-10v-7h-8v5h-6v-9H6V16Z" fill="#55B432" />
          <rect x="14" y="12" width="8" height="7" fill="#76D14B" opacity="0.7" />
          <rect x="34" y="10" width="10" height="8" fill="#439625" opacity="0.65" />
          <rect x="16" y="39" width="8" height="8" fill="#5D4037" />
          <rect x="40" y="42" width="9" height="8" fill="#5D4037" />
        </svg>
      </span>
    );
  }

  // Discord — official blurple emblem
  if (key.includes('discord')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="15" fill="#5865F2" />
          <path d="M44.6 20.4A31 31 0 0 0 37 18l-1 2.2a29 29 0 0 0-8 0L27 18a31 31 0 0 0-7.6 2.4c-4.8 7.2-6.1 14.3-5.4 21.3A31 31 0 0 0 23.4 46l2-2.8c-1.1-.4-2.1-.9-3.1-1.5l.8-.6c6 2.8 12.6 2.8 18.6 0l.8.6c-1 .6-2 1.1-3.1 1.5l2 2.8a31 31 0 0 0 9.4-4.3c.8-8.1-1.3-15.1-6.2-21.3ZM25.8 36.8c-1.8 0-3.3-1.7-3.3-3.7 0-2 1.4-3.7 3.3-3.7 1.9 0 3.3 1.7 3.3 3.7 0 2-1.4 3.7-3.3 3.7Zm12.4 0c-1.8 0-3.3-1.7-3.3-3.7 0-2 1.4-3.7 3.3-3.7 1.9 0 3.3 1.7 3.3 3.7 0 2-1.4 3.7-3.3 3.7Z" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Telegram — official blue paper plane
  if (key.includes('telegram')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#229ED9" />
          <path d="m47.4 18.5-5.6 26.6c-.4 1.9-1.5 2.4-3.1 1.5l-8.6-6.3-4.1 4c-.5.5-.9.9-1.8.9l.6-8.7 15.9-14.3c.7-.6-.2-1-1.1-.4L20 34.2l-8.5-2.7c-1.8-.6-1.9-1.8.4-2.7l33.1-12.8c1.5-.6 2.9.4 2.4 2.5Z" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Adobe Photoshop — official Ps dark navy tile
  if (key.includes('photoshop')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#001E36" />
          <text x="32" y="42" textAnchor="middle" fill="#31A8FF" fontFamily="Segoe UI, Arial, sans-serif" fontWeight="700" fontSize="29">Ps</text>
        </svg>
      </span>
    );
  }

  // Tilda — official monochrome T inside circle
  if (key.includes('tilda')) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#111111" />
          <path d="M18 25c2.2-5 6.8-6.6 14-3.2 5.4 2.5 8.8 1.5 11.4-2.8l3.2 2c-3.4 5.8-8.8 7.3-16.2 4-4.7-2.2-7.6-1.5-9.2 1.8L18 25Z" fill="#FFFFFF" />
          <rect x="29.5" y="25" width="5" height="23" rx="2" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Website fallback — clean Chrome/Web globe badge
  if (kind === 'site') {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="webGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="27" fill="url(#webGrad)" />
          <ellipse cx="32" cy="32" rx="12" ry="26" fill="none" stroke="#FFFFFF" strokeWidth="2.8" opacity="0.9" />
          <line x1="6" y1="32" x2="58" y2="32" stroke="#FFFFFF" strokeWidth="2.8" opacity="0.9" />
          <line x1="10" y1="20" x2="54" y2="20" stroke="#FFFFFF" strokeWidth="2.2" opacity="0.7" />
          <line x1="10" y1="44" x2="54" y2="44" stroke="#FFFFFF" strokeWidth="2.2" opacity="0.7" />
        </svg>
      </span>
    );
  }

  // Generic Windows App icon
  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={wrapStyle}>
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        <rect x="6" y="10" width="52" height="44" rx="10" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
        <rect x="6" y="10" width="52" height="11" rx="6" fill="#334155" />
        <circle cx="15" cy="15.5" r="2" fill="#EF4444" />
        <circle cx="22" cy="15.5" r="2" fill="#F59E0B" />
        <circle cx="29" cy="15.5" r="2" fill="#22C55E" />
        <rect x="16" y="29" width="32" height="4" rx="2" fill="#60A5FA" />
        <rect x="16" y="38" width="22" height="4" rx="2" fill="#94A3B8" />
      </svg>
    </span>
  );
}

/** Authentic Windows 11 golden Explorer folder icon */
export function WindowsFolderIcon({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id="fldBack" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E69E14" />
          <stop offset="100%" stopColor="#C97F06" />
        </linearGradient>
        <linearGradient id="fldFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE173" />
          <stop offset="40%" stopColor="#FFC83D" />
          <stop offset="100%" stopColor="#E9A314" />
        </linearGradient>
      </defs>
      <path d="M5 17a5 5 0 0 1 5-5h14.6a4 4 0 0 1 2.9 1.2L31 17h23a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V17Z" fill="url(#fldBack)" />
      <rect x="10" y="18" width="44" height="6" rx="2" fill="#FFFFFF" opacity="0.72" />
      <path d="M5 24a4 4 0 0 1 4-4h15.2l4.4 4.2H55a4 4 0 0 1 4 4V49a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V24Z" fill="url(#fldFront)" />
      <path d="M5 25a4 4 0 0 1 4-4h14.8l4.4 4H55a4 4 0 0 1 4 4v1.5H5V25Z" fill="#FFF3B0" opacity="0.45" />
    </svg>
  );
}

/** Authentic Windows 11 Start button icon */
export function WindowsStartIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="2" y="2" width="9.2" height="9.2" rx="1.4" fill="#38BDF8" />
      <rect x="12.8" y="2" width="9.2" height="9.2" rx="1.4" fill="#60A5FA" />
      <rect x="2" y="12.8" width="9.2" height="9.2" rx="1.4" fill="#0EA5E9" />
      <rect x="12.8" y="12.8" width="9.2" height="9.2" rx="1.4" fill="#2563EB" />
    </svg>
  );
}
