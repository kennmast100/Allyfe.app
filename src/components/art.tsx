import { useEffect, useState } from 'react';
import type { AvatarSpec, Category, ImageRef } from '../domain/types';

/** Static, app-authored SVG markup only. Never pass user input here. */
const Svg = ({ html, className, style }: { html: string; className?: string; style?: React.CSSProperties }) => (
  <span className={className} style={style} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
);

export const MARK_SVG =
  '<svg viewBox="0 0 100 100"><path class="mk-d" d="M2 95 L35 22 Q39 13 46 10 L50 21 L22 95 Z" fill="#0E1F3B"/><path d="M37 24 Q46 3 62 3 Q74 3 79 16 L99 95 L79 95 L63 38 Q60 27 53 27 Q46 27 42 34 Z" fill="#F59E0B"/><path d="M17 76 C31 57 53 53 74 61 C56 62 43 73 36 95 L13 95 Z" fill="#14B8A6"/><circle cx="53" cy="46" r="7.5" fill="#F59E0B"/></svg>';

export function Logo({ size = 27 }: { size?: number }) {
  return (
    <span className="logo">
      <Svg html={MARK_SVG} style={{ width: size, height: size, display: 'inline-flex' }} />
      <span>
        Ally<em>fe</em>
      </span>
    </span>
  );
}

export const ICONS = {
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-4.5 3.5V17H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M10 9.3a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.3"/><circle cx="12" cy="14.4" r=".6" fill="currentColor"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 11l8-6.5 8 6.5V20H4z"/><path d="M10 20v-5h4v5"/></svg>',
  discover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
  projects: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 9h6M9 13h6M9 17h3"/></svg>',
  jobs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  feed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M5 18.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8z"/><path d="M9 9.5h6M9 12.5h4"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="2.5"/><circle cx="16" cy="13.5" r="1.2" fill="currentColor"/></svg>',
  requests: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 6.5h16v11H4z"/><path d="M4 7l8 6 8-6"/></svg>',
  tools: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2 2 0 0 1-3-3z"/><path d="M5 5l4 4M4 8l4-4"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 16.5h12l-1.6-2.2V10a4.4 4.4 0 0 0-8.8 0v4.3z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a7 7 0 0 0-7 7c0 5 7 12 7 12s7-7 7-12a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M9 5l7 7-7 7"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  heartF: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
  saveF: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 18.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20a7 6 0 0 1 14 0"/></svg>',
  brief: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 19v-5M10 19v-8M15 19v-6M20 19V7"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10h16M8 14h2M12 14h2M8 17h2"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  wifiOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4.2-2.4M19 12.5a10 10 0 0 0-2.8-1.9M2 8.8a15 15 0 0 1 4.3-2.6M22 8.8A15 15 0 0 0 11 5"/><circle cx="12" cy="20" r="1" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
} as const;
export type IconName = keyof typeof ICONS;

export const Icon = ({ name, size, className }: { name: IconName; size?: number; className?: string }) => (
  <Svg html={ICONS[name]} className={'ic-' + name + (className ? ' ' + className : '')} style={{ width: size, height: size, display: 'inline-flex', flex: 'none' }} />
);

export const CATEGORY_STYLE: Record<Category, { bg: string; fg: string; svg: string }> = {
  Plumber: { bg: '#E0F2FE', fg: '#0369A1', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h7a3 3 0 0 1 3 3v8"/><path d="M4 4v6M14 18h4M18 15v6"/><path d="M8 14.5c0 1.2-.9 2-2 2s-2-.8-2-2c0-1.3 2-3.5 2-3.5s2 2.2 2 3.5z" fill="currentColor" stroke="none"/></svg>' },
  Woodworker: { bg: '#FEF3C7', fg: '#B45309', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l9-9 4 4-9 9H3z"/><path d="M14 6l2-2 4 4-2 2"/><path d="M6 14l1.5 1.5M8.5 11.5L10 13"/></svg>' },
  Electrician: { bg: '#FEF9C3', fg: '#CA8A04', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2L5 13.5h6L9.5 22 19 9.5h-6.5z"/></svg>' },
  Painter: { bg: '#EDE9FE', fg: '#6D28D9', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3.5" width="15" height="6" rx="1.5"/><path d="M18 6.5h2.5v6H11v3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="15" width="4" height="6.5" rx="1"/></svg>' },
  Tiler: { bg: '#DCFCE7', fg: '#15803D', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5" opacity=".55"/><rect x="3" y="13" width="8" height="8" rx="1.5" opacity=".55"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>' },
  'POP Installer': { bg: '#FFE4E0', fg: '#EA580C', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 5h20M4 5l2 4h12l2-4"/><path d="M12 9v4"/><path d="M8.5 17a3.5 3.5 0 0 1 7 0z" fill="currentColor"/><path d="M10 20h4"/></svg>' },
  Welder: { bg: '#E5E7EB', fg: '#374151', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 21V9M9 21V9M14 21V9M19 21V9M2 9h20M2 21h20"/><path d="M12 2l1 3M17 3l-1.5 2.5M7 3l1.5 2.5" stroke="#F59E0B"/></svg>' },
  'Aluminium Fabricator': { bg: '#E0E7FF', fg: '#4338CA', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M12 3v18M3 12h18"/><path d="M15 6.5l2 2" stroke-linecap="round"/></svg>' },
  'Glass Installer': { bg: '#CCFBF1', fg: '#0F766E', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="2.5" width="14" height="19" rx="1.5"/><path d="M9 7l-2 2M13 7l-6 6M15 11l-4 4"/></svg>' },
  Cleaner: { bg: '#DBEAFE', fg: '#1D4ED8', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 2h4v3h3l1 3H7l1-3h1z"/><path d="M7 9h10l-1 12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z"/><circle cx="19.5" cy="4" r="1.2"/><circle cx="21" cy="7.5" r="1"/></svg>' },
  'AC Technician': { bg: '#E0F2FE', fg: '#0284C7', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="2.5" y="4" width="19" height="8" rx="2"/><path d="M6 9h12"/><path d="M7 15v2M12 15v4M17 15v2"/></svg>' },
  Builder: { bg: '#FDE7C7', fg: '#C2410C', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="15" width="9" height="5" rx="1"/><rect x="13" y="15" width="9" height="5" rx="1"/><rect x="7" y="9" width="10" height="5" rx="1"/><path d="M5 8a7 7 0 0 1 14 0z" opacity=".55"/></svg>' },
  'Dry Cleaner': { bg: '#E0F2FE', fg: '#0E7490', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5a1.8 1.8 0 1 0-1.8-1.8"/><path d="M12 6.5v1.5L3 15a1.2 1.2 0 0 0 .7 2.2h16.6A1.2 1.2 0 0 0 21 15z"/><path d="M6 20.5h12" stroke-width="1.6"/></svg>' },
  Barber: { bg: '#FEE2E2', fg: '#B91C1C', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="17.5" r="3"/><circle cx="17.5" cy="17.5" r="3"/><path d="M8.2 15.5L19 3M15.3 15.5L5 3"/></svg>' },
  Hairdresser: { bg: '#FCE7F3', fg: '#BE185D', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="6" rx="2"/><path d="M6 9v9M9.5 9v12M13 9v9M16.5 9v12"/></svg>' },
  'Nail Technician': { bg: '#FAE8FF', fg: '#A21CAF', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M8 8h8l1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" opacity=".55"/><rect x="10" y="10" width="4" height="9" rx="2"/></svg>' },
  'Makeup Artist': { bg: '#FFE4E6', fg: '#E11D48', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 22v-9h6v9z" fill="currentColor"/><path d="M9.5 13V7.5L14 3l.5 10"/></svg>' },
  Tailor: { bg: '#ECFCCB', fg: '#4D7C0F', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3l-5 3 2 5 2-1v11h10V10l2 1 2-5-5-3c0 2-1.8 3.5-4 3.5S8 5 8 3z"/></svg>' },
  'Massage Therapist': { bg: '#D1FAE5', fg: '#047857', svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3c2.5 2.5 3.5 5.5 0 10-3.5-4.5-2.5-7.5 0-10z"/><path d="M3 9c4 0 7.5 2 9 6-4.5 1-8-1.5-9-6zM21 9c-4 0-7.5 2-9 6 4.5 1 8-1.5 9-6z" opacity=".6"/><path d="M5 19c4.5 2 9.5 2 14 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' },
};
export const CategoryIcon = ({ cat }: { cat: Category }) => {
  const c = CATEGORY_STYLE[cat];
  return <Svg html={c.svg} className="cat-ic" style={{ background: c.bg, color: c.fg }} />;
};

/** Smallest picture that carries the Allyfe watermark; below this the mark would be an unreadable dot. */
const WATERMARK_MIN = 36;

/** A person's display picture (their photo, or the illustration), with the Allyfe watermark. */
export function Avatar({ spec, size, watermark = true }: { spec: AvatarSpec; size: number; watermark?: boolean }) {
  const inner = spec.photo ? (
    <img className="av-in" src={spec.photo} alt="" style={{ objectFit: 'cover' }} />
  ) : (
    <Svg html={avatarSvg(spec)} className="av-in" />
  );
  const mark = watermark && size >= WATERMARK_MIN;
  return (
    <span className={'av' + (mark ? ' av-wm' : '')} style={{ width: size, height: size }}>
      {inner}
      {mark && <Svg html={MARK_SVG} className="av-mark" style={{ width: Math.round(size * 0.26), height: Math.round(size * 0.26), padding: Math.max(2, Math.round(size * 0.035)) }} />}
    </span>
  );
}

/** The illustrated avatar as SVG markup (also drawn into the share card). */
export function avatarSvg(spec: AvatarSpec) {
  const hair = {
    short: '<path d="M20 25c0-8 6-12 12-12s12 4 12 12c-3-4-7-5-12-5s-9 1-12 5z" fill="#1F1A17"/>',
    long: '<path d="M18 30c-1-11 5-17 14-17s15 6 14 17c-2 6-3 10-3 14H21c0-4-1-8-3-14z" fill="#1F1A17"/>',
    wrap: '<path d="M18 26c0-9 6-15 14-15s14 6 14 15c-4-3-9-4-14-4s-10 1-14 4z" fill="#EA580C"/><circle cx="44" cy="15" r="6" fill="#EA580C"/>',
    hat: '<path d="M18 26a14 13 0 0 1 28 0z" fill="#FBBF24"/><rect x="15" y="24" width="34" height="4.5" rx="2.2" fill="#F59E0B"/><rect x="30.5" y="13" width="3" height="11" rx="1.5" fill="#F59E0B"/>',
  }[spec.hair];
  const backH = spec.hair === 'long' ? hair : '';
  const front = spec.hair === 'long' ? '' : hair;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${spec.bg}"/>${backH}<path d="M8 66c2-14 11-21 24-21s22 7 24 21z" fill="${spec.shirt}"/>${spec.vest ? '<path d="M21 47l5 19h-6l-4-16zM43 47l-5 19h6l4-16z" fill="#F59E0B"/>' : ''}<rect x="28" y="38" width="8" height="9" rx="3" fill="${spec.skin}"/><circle cx="32" cy="29" r="11.5" fill="${spec.skin}"/>${front}</svg>`;
}

const SCENES: Record<string, string> = {
  cabinet: '<rect width="160" height="100" fill="#EDE5D8"/><rect x="0" y="62" width="160" height="38" fill="#C9B79C"/><rect x="10" y="10" width="140" height="30" rx="2" fill="#B9875A"/><path d="M45 10v30M80 10v30M115 10v30" stroke="#8A5A33" stroke-width="2"/><rect x="0" y="56" width="160" height="7" fill="#3F3A36"/><rect x="10" y="63" width="140" height="32" fill="#B9875A"/><path d="M45 63v32M80 63v32M115 63v32" stroke="#8A5A33" stroke-width="2"/><rect x="38" y="20" width="3" height="10" rx="1.5" fill="#F3E9DA"/><rect x="73" y="20" width="3" height="10" rx="1.5" fill="#F3E9DA"/><rect x="108" y="20" width="3" height="10" rx="1.5" fill="#F3E9DA"/><rect x="38" y="72" width="3" height="10" rx="1.5" fill="#F3E9DA"/><rect x="108" y="72" width="3" height="10" rx="1.5" fill="#F3E9DA"/>',
  ceiling: '<rect width="160" height="100" fill="#D9CFC1"/><path d="M0 0h160v34L130 44H30L0 34z" fill="#F4F1EC"/><path d="M30 44h100" stroke="#E2DBD0" stroke-width="3"/><circle cx="50" cy="20" r="4" fill="#FDE68A"/><circle cx="80" cy="20" r="4" fill="#FDE68A"/><circle cx="110" cy="20" r="4" fill="#FDE68A"/><circle cx="80" cy="20" r="18" fill="#FDE68A" opacity=".25"/><rect x="20" y="62" width="60" height="22" rx="5" fill="#8C6E54"/><rect x="96" y="54" width="34" height="30" fill="#A7C4BC"/>',
  tiles: '<rect width="160" height="100" fill="#DCE7EA"/><g stroke="#B7C9CE" stroke-width="1.5"><path d="M0 20h160M0 40h160M0 60h160M0 80h160M20 0v100M40 0v100M60 0v100M80 0v100M100 0v100M120 0v100M140 0v100"/></g><rect x="96" y="44" width="50" height="40" rx="8" fill="#fff"/><rect x="104" y="50" width="34" height="22" rx="10" fill="#E6EEF0"/>',
  solar: '<rect width="160" height="100" fill="#BFDBFE"/><circle cx="135" cy="18" r="10" fill="#FDE68A"/><path d="M10 100L50 40h80l20 60z" fill="#7C2D12"/><g fill="#1E3A8A" stroke="#93C5FD" stroke-width="1"><path d="M42 58l10-14h26l-6 14z"/><path d="M76 58l6-14h26l-2 14z"/><path d="M36 76l9-14h26l-6 14z"/><path d="M73 76l6-14h26l-2 14z"/></g>',
  room: '<rect width="160" height="100" fill="#A7C4BC"/><rect x="0" y="74" width="160" height="26" fill="#C9B79C"/><rect x="26" y="50" width="78" height="28" rx="8" fill="#F59E0B"/><rect x="20" y="58" width="12" height="22" rx="5" fill="#D97706"/><rect x="98" y="58" width="12" height="22" rx="5" fill="#D97706"/><rect x="118" y="20" width="26" height="34" fill="#F8F6F1"/><rect x="122" y="24" width="18" height="26" fill="#14B8A6" opacity=".6"/><path d="M135 74c0-12 6-18 10-22-1 8 0 14-4 22z" fill="#0F766E"/>',
  wardrobe: '<rect width="160" height="100" fill="#EFE7DB"/><rect x="30" y="8" width="100" height="88" rx="3" fill="#6B4A31"/><path d="M63 8v88M97 8v88" stroke="#4B321F" stroke-width="2"/><rect x="57" y="44" width="3" height="14" rx="1.5" fill="#E8D5B5"/><rect x="66" y="44" width="3" height="14" rx="1.5" fill="#E8D5B5"/><rect x="91" y="44" width="3" height="14" rx="1.5" fill="#E8D5B5"/><rect x="100" y="44" width="3" height="14" rx="1.5" fill="#E8D5B5"/>',
  kitchen: '<rect width="160" height="100" fill="#F3EDE4"/><rect x="0" y="0" width="160" height="38" fill="#E7DCCB"/><g fill="#2F4F4F"><rect x="8" y="6" width="34" height="26" rx="2"/><rect x="118" y="6" width="34" height="26" rx="2"/></g><path d="M80 0v14M64 0v10M96 0v10" stroke="#3F3A36" stroke-width="1"/><g fill="#F59E0B"><path d="M74 14h12l-3 6h-6z"/><path d="M58 10h12l-3 6h-6z"/><path d="M90 10h12l-3 6h-6z"/></g><g fill="#FDE68A" opacity=".35"><circle cx="80" cy="24" r="9"/><circle cx="64" cy="20" r="8"/><circle cx="96" cy="20" r="8"/></g><rect x="0" y="80" width="160" height="20" fill="#C9B79C"/><rect x="40" y="52" width="80" height="30" rx="2" fill="#2F4F4F"/><rect x="36" y="48" width="88" height="6" rx="2" fill="#F8F6F1"/><path d="M60 54v28M80 54v28M100 54v28" stroke="#243D3D" stroke-width="1.5"/><g fill="#B9875A"><rect x="48" y="60" width="2" height="8"/><rect x="88" y="60" width="2" height="8"/><rect x="108" y="60" width="2" height="8"/></g><rect x="70" y="42" width="6" height="7" rx="2" fill="#14B8A6"/><path d="M90 48c0-6 6-7 8-3" stroke="#9CA3AF" stroke-width="1.5" fill="none"/>',
  bathroom: '<rect width="160" height="100" fill="#E8EEF0"/><g stroke="#CFDADE" stroke-width="1"><path d="M0 14h160M0 28h160M0 42h160M0 56h160M0 70h160M0 84h160M16 0v100M32 0v100M48 0v100M64 0v100M80 0v100M96 0v100M112 0v100M128 0v100M144 0v100"/></g><rect x="52" y="8" width="50" height="86" fill="#BFE3EC" opacity=".55" stroke="#9CA3AF" stroke-width="1.5"/><path d="M62 16h18" stroke="#9CA3AF" stroke-width="2"/><circle cx="70" cy="20" r="4" fill="#D1D5DB"/><g stroke="#93C5FD" stroke-width="1" opacity=".8"><path d="M67 26v10M70 26v12M73 26v9"/></g><path d="M58 22l10 60" stroke="#fff" stroke-width="3" opacity=".6"/><rect x="112" y="18" width="30" height="36" rx="15" fill="#E5E7EB" stroke="#9CA3AF" stroke-width="1.5"/><rect x="110" y="62" width="34" height="8" rx="2" fill="#F8F6F1"/><rect x="114" y="70" width="26" height="22" fill="#B9875A"/><path d="M127 58v4M123 58h8" stroke="#9CA3AF" stroke-width="2"/><rect x="12" y="40" width="28" height="4" rx="2" fill="#F59E0B"/><rect x="14" y="44" width="24" height="16" fill="#FDE68A" opacity=".5"/>',
  gate: '<rect width="160" height="100" fill="#BFDBFE"/><circle cx="132" cy="18" r="9" fill="#FDE68A"/><rect x="0" y="34" width="34" height="66" fill="#E8E2D6"/><rect x="126" y="34" width="34" height="66" fill="#E8E2D6"/><rect x="0" y="30" width="38" height="6" fill="#D6CCBC"/><rect x="122" y="30" width="38" height="6" fill="#D6CCBC"/><rect x="34" y="24" width="8" height="76" fill="#1F2937"/><rect x="118" y="24" width="8" height="76" fill="#1F2937"/><g stroke="#1F2937" stroke-width="2.2" fill="none"><path d="M42 40h76M42 90h76M80 30v68"/><path d="M48 36v58M54 34v60M60 33v61M66 32v62M72 31v63M88 31v63M94 32v62M100 33v61M106 34v60M112 36v58"/><path d="M42 40q38-22 76 0"/><circle cx="61" cy="65" r="8"/><circle cx="99" cy="65" r="8"/></g><g fill="#F59E0B"><circle cx="61" cy="65" r="2.5"/><circle cx="99" cy="65" r="2.5"/><path d="M78 26l2-6 2 6z"/></g><rect x="0" y="96" width="160" height="4" fill="#9CA3AF"/>',
  ac: '<rect width="160" height="100" fill="#EDE9FE"/><rect x="0" y="78" width="160" height="22" fill="#C9B79C"/><rect x="38" y="16" width="84" height="26" rx="6" fill="#fff" stroke="#D1D5DB" stroke-width="1.5"/><rect x="44" y="34" width="72" height="3" rx="1.5" fill="#E5E7EB"/><circle cx="112" cy="22" r="1.6" fill="#14B8A6"/><g stroke="#7DD3FC" stroke-width="2" fill="none" stroke-linecap="round" opacity=".9"><path d="M52 46q4 8 0 16"/><path d="M68 46q4 9 0 18"/><path d="M84 46q4 10 0 20"/><path d="M100 46q4 9 0 18"/></g><rect x="24" y="58" width="46" height="22" rx="8" fill="#6D28D9" opacity=".85"/><rect x="20" y="64" width="10" height="18" rx="4" fill="#5B21B6"/><path d="M130 78c0-14 7-20 11-24-1 9 0 16-4 24z" fill="#0F766E"/><rect x="128" y="70" width="14" height="10" rx="2" fill="#B45309"/>',
  braids: '<rect width="160" height="100" fill="#FCE7F3"/><circle cx="130" cy="20" r="22" fill="#FBCFE8" opacity=".7"/><path d="M50 100c2-20 14-28 30-28s28 8 30 28z" fill="#BE185D"/><rect x="74" y="60" width="12" height="14" rx="5" fill="#6B3F22"/><ellipse cx="80" cy="44" rx="22" ry="24" fill="#1F1A17"/><g stroke="#3A2E28" stroke-width="2" fill="none"><path d="M62 36c2 10 0 30-4 54M68 30c2 14 2 38-2 62M74 26c1 18 1 44 0 68M80 24v72M86 26c-1 18-1 44 0 68M92 30c-2 14-2 38 2 62M98 36c-2 10 0 30 4 54"/></g><g fill="#F59E0B"><circle cx="58" cy="90" r="2"/><circle cx="66" cy="92" r="2"/><circle cx="74" cy="94" r="2"/><circle cx="80" cy="96" r="2"/><circle cx="86" cy="94" r="2"/><circle cx="94" cy="92" r="2"/><circle cx="102" cy="90" r="2"/></g>',
  nails: '<rect width="160" height="100" fill="#FAE8FF"/><circle cx="30" cy="22" r="14" fill="#F5D0FE"/><path d="M40 100V64c0-6 4-8 8-8h50c8 0 12 6 12 14v30z" fill="#7A4A2A"/><g fill="#7A4A2A"><rect x="48" y="22" width="12" height="40" rx="6"/><rect x="62" y="14" width="12" height="46" rx="6"/><rect x="76" y="16" width="12" height="44" rx="6"/><rect x="90" y="24" width="11" height="38" rx="5.5"/><path d="M104 74c6-10 14-14 22-12-4 6-10 14-16 20z"/></g><g fill="#DB2777"><rect x="50" y="22" width="8" height="10" rx="4"/><rect x="64" y="14" width="8" height="10" rx="4"/><rect x="78" y="16" width="8" height="10" rx="4"/><rect x="92" y="24" width="7" height="9" rx="3.5"/></g><g fill="#fff" opacity=".7"><circle cx="54" cy="25" r="1.2"/><circle cx="68" cy="17" r="1.2"/><circle cx="82" cy="19" r="1.2"/><circle cx="95" cy="27" r="1.2"/></g><rect x="124" y="70" width="10" height="20" rx="2" fill="#DB2777"/><rect x="126" y="62" width="6" height="9" fill="#1F2937"/>',
  tailor: '<rect width="160" height="100" fill="#FEF9C3"/><rect x="0" y="86" width="160" height="14" fill="#C9B79C"/><rect x="76" y="76" width="8" height="12" fill="#6B4A31"/><rect x="64" y="86" width="32" height="4" rx="2" fill="#6B4A31"/><circle cx="80" cy="14" r="6" fill="#D6CCBC"/><path d="M58 24h44l10 52H48z" fill="#0F766E"/><path d="M58 24l-14 28 8 4 10-20zM102 24l14 28-8 4-10-20z" fill="#0F766E"/><path d="M72 24l8 14 8-14" fill="#F8F6F1"/><g stroke="#F59E0B" stroke-width="1.6" fill="none"><path d="M80 38v36"/><path d="M66 46c6 4 22 4 28 0M64 58c8 5 24 5 32 0"/></g><g fill="#F59E0B"><circle cx="80" cy="46" r="1.5"/><circle cx="80" cy="56" r="1.5"/><circle cx="80" cy="66" r="1.5"/></g><path d="M118 20q14 30 0 60" stroke="#F59E0B" stroke-width="2.5" fill="none" stroke-dasharray="3 3"/><rect x="18" y="62" width="22" height="24" rx="3" fill="#B45309"/><circle cx="29" cy="58" r="5" fill="#DC2626"/>',
  paint: '<rect width="160" height="100" fill="#F8F6F1"/><rect x="0" y="0" width="92" height="84" fill="#0F766E"/><path d="M92 0h6v84h-6z" fill="#0D9488" opacity=".6"/><rect x="0" y="84" width="160" height="16" fill="#C9B79C"/><rect x="0" y="80" width="160" height="5" fill="#fff"/><rect x="104" y="20" width="26" height="12" rx="4" fill="#0F766E"/><rect x="100" y="22" width="4" height="8" fill="#9CA3AF"/><path d="M117 32v14h-6v34" stroke="#9CA3AF" stroke-width="2.5" fill="none"/><rect x="108" y="78" width="6" height="8" rx="2" fill="#B45309"/><rect x="124" y="62" width="22" height="22" rx="2" fill="#E5E7EB"/><rect x="124" y="62" width="22" height="7" fill="#0F766E"/><path d="M146 66c4 0 4 12 0 12" stroke="#9CA3AF" stroke-width="1.5" fill="none"/><path d="M20 20h50M20 40h50" stroke="#14B8A6" stroke-width="2" opacity=".35"/>',
  window: '<rect width="160" height="100" fill="#E8E2D6"/><rect x="28" y="12" width="104" height="70" rx="2" fill="#D1D5DB"/><rect x="32" y="16" width="47" height="62" fill="#BFDBFE"/><rect x="81" y="16" width="47" height="62" fill="#93C5FD"/><path d="M80 14v66" stroke="#9CA3AF" stroke-width="3"/><path d="M36 22l20 50M86 22l22 50" stroke="#fff" stroke-width="3" opacity=".5"/><circle cx="58" cy="36" r="7" fill="#FDE68A" opacity=".9"/><path d="M84 78c4-16 14-22 22-24-6 8-8 16-8 24z" fill="#15803D" opacity=".7"/><rect x="24" y="82" width="112" height="6" rx="1" fill="#9CA3AF"/><rect x="0" y="92" width="160" height="8" fill="#C9B79C"/><rect x="74" y="44" width="3" height="10" rx="1.5" fill="#4B5563"/>',
  lights: '<rect width="160" height="100" fill="#1E293B"/><path d="M0 0h160v22H0z" fill="#F4F1EC"/><path d="M20 22h120l-10 6H30z" fill="#E2DBD0"/><g fill="#FDE68A"><circle cx="40" cy="15" r="3"/><circle cx="80" cy="15" r="3"/><circle cx="120" cy="15" r="3"/></g><path d="M80 28v14" stroke="#D4A017" stroke-width="1.5"/><path d="M64 46h32l-6 10H70z" fill="#D4A017"/><g fill="#FDE68A" opacity=".18"><path d="M40 18L20 90h40z"/><path d="M120 18l-20 72h40z"/><path d="M70 56L48 100h64L90 56z"/></g><rect x="0" y="84" width="160" height="16" fill="#334155"/><rect x="28" y="64" width="64" height="22" rx="7" fill="#475569"/><rect x="24" y="70" width="10" height="18" rx="4" fill="#3B4A60"/><rect x="104" y="58" width="30" height="28" fill="#0F766E" opacity=".7"/>',
  blocks: '<rect width="160" height="100" fill="#BAE6FD"/><circle cx="28" cy="18" r="9" fill="#FDE68A"/><rect x="0" y="86" width="160" height="14" fill="#A16207" opacity=".55"/><g fill="#D6D3D1" stroke="#A8A29E" stroke-width="1"><rect x="20" y="70" width="24" height="16"/><rect x="44" y="70" width="24" height="16"/><rect x="68" y="70" width="24" height="16"/><rect x="92" y="70" width="24" height="16"/><rect x="116" y="70" width="24" height="16"/><rect x="32" y="54" width="24" height="16"/><rect x="56" y="54" width="24" height="16"/><rect x="80" y="54" width="24" height="16"/><rect x="104" y="54" width="24" height="16"/><rect x="44" y="38" width="24" height="16"/><rect x="68" y="38" width="24" height="16"/><rect x="92" y="38" width="24" height="16"/></g><path d="M18 86V30M142 86V30" stroke="#F59E0B" stroke-width="2"/><path d="M18 30h124" stroke="#F59E0B" stroke-width="1" stroke-dasharray="3 2"/><path d="M124 34l10-8 4 4-12 6z" fill="#6B7280"/>',
  clean: '<rect width="160" height="100" fill="#ECFEFF"/><rect x="0" y="62" width="160" height="38" fill="#E0F2F1"/><g stroke="#B2DFDB" stroke-width="1"><path d="M0 74h160M0 86h160M30 62l-16 38M70 62l-8 38M110 62v38M150 62l8 38"/></g><path d="M20 72c20-4 40 4 60 0" stroke="#fff" stroke-width="4" opacity=".9"/><path d="M96 14l-12 60" stroke="#B45309" stroke-width="3"/><path d="M74 72h22l4 10H70z" fill="#14B8A6"/><rect x="110" y="56" width="28" height="26" rx="3" fill="#0EA5E9"/><path d="M110 60h28" stroke="#0369A1" stroke-width="2"/><path d="M114 56c0-8 20-8 20 0" stroke="#0369A1" stroke-width="2" fill="none"/><g fill="#fff"><path d="M40 30l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M128 26l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><path d="M60 50l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/></g>',
  makeup: '<rect width="160" height="100" fill="#FFF1F2"/><rect x="22" y="34" width="76" height="46" rx="6" fill="#1F2937"/><g><circle cx="38" cy="48" r="7" fill="#F59E0B"/><circle cx="56" cy="48" r="7" fill="#B45309"/><circle cx="74" cy="48" r="7" fill="#DB2777"/><circle cx="38" cy="66" r="7" fill="#7C2D12"/><circle cx="56" cy="66" r="7" fill="#C2410C"/><circle cx="74" cy="66" r="7" fill="#FBBF24"/></g><rect x="86" y="42" width="8" height="30" rx="3" fill="#FCD34D"/><path d="M108 82l26-56" stroke="#1F2937" stroke-width="4" stroke-linecap="round"/><path d="M134 26l6-12 4 2-4 13z" fill="#F9A8D4"/><rect x="118" y="60" width="10" height="24" rx="3" fill="#BE123C"/><rect x="119" y="52" width="8" height="9" rx="2" fill="#FDA4AF"/>',
  laundry: '<rect width="160" height="100" fill="#ECFEFF"/><path d="M14 16h132" stroke="#0E7490" stroke-width="2.5"/><g stroke="#475569" stroke-width="1.5" fill="none"><path d="M40 16v6M80 16v6M120 16v6"/></g><path d="M28 30l12-8 12 8v40H28z" fill="#F8F6F1" stroke="#CBD5E1"/><path d="M68 30l12-8 12 8v46H68z" fill="#0E1F3B"/><path d="M76 24l4 10 4-10" fill="#fff"/><path d="M108 30l12-8 12 8v36h-24z" fill="#BE185D"/><rect x="36" y="82" width="88" height="6" rx="2" fill="#0E7490"/><rect x="40" y="76" width="80" height="6" rx="2" fill="#F59E0B"/><rect x="44" y="70" width="72" height="6" rx="2" fill="#14B8A6" opacity=".0"/>',
  'stock-pipes': '<rect width="160" height="100" fill="#E5E7EB"/><rect x="0" y="84" width="160" height="16" fill="#9CA3AF"/><g fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.5"><circle cx="40" cy="74" r="10"/><circle cx="60" cy="74" r="10"/><circle cx="80" cy="74" r="10"/><circle cx="100" cy="74" r="10"/><circle cx="120" cy="74" r="10"/><circle cx="50" cy="56" r="10"/><circle cx="70" cy="56" r="10"/><circle cx="90" cy="56" r="10"/><circle cx="110" cy="56" r="10"/><circle cx="60" cy="38" r="10"/><circle cx="80" cy="38" r="10"/><circle cx="100" cy="38" r="10"/></g><g fill="#CBD5E1"><circle cx="40" cy="74" r="6"/><circle cx="60" cy="74" r="6"/><circle cx="80" cy="74" r="6"/><circle cx="100" cy="74" r="6"/><circle cx="120" cy="74" r="6"/><circle cx="50" cy="56" r="6"/><circle cx="70" cy="56" r="6"/><circle cx="90" cy="56" r="6"/><circle cx="110" cy="56" r="6"/><circle cx="60" cy="38" r="6"/><circle cx="80" cy="38" r="6"/><circle cx="100" cy="38" r="6"/></g><rect x="62" y="8" width="36" height="12" rx="3" fill="#14B8A6"/>',
  'stock-paint': '<rect width="160" height="100" fill="#F5F5F4"/><rect x="10" y="50" width="140" height="4" fill="#A8A29E"/><rect x="10" y="92" width="140" height="4" fill="#A8A29E"/><g><rect x="20" y="24" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="20" y="30" width="26" height="9" fill="#0F766E"/><rect x="52" y="24" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="52" y="30" width="26" height="9" fill="#F59E0B"/><rect x="84" y="24" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="84" y="30" width="26" height="9" fill="#DC2626"/><rect x="116" y="24" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="116" y="30" width="26" height="9" fill="#2563EB"/><rect x="20" y="66" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="20" y="72" width="26" height="9" fill="#7C3AED"/><rect x="52" y="66" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="52" y="72" width="26" height="9" fill="#0E1F3B"/><rect x="84" y="66" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="84" y="72" width="26" height="9" fill="#14B8A6"/><rect x="116" y="66" width="26" height="26" rx="2" fill="#fff" stroke="#D6D3D1"/><rect x="116" y="72" width="26" height="9" fill="#FBBF24"/></g>',
  'stock-cables': '<rect width="160" height="100" fill="#FEF3C7"/><rect x="0" y="86" width="160" height="14" fill="#D6D3D1"/><g fill="none" stroke-width="5"><circle cx="46" cy="64" r="20" stroke="#DC2626"/><circle cx="46" cy="64" r="12" stroke="#B91C1C"/><circle cx="96" cy="62" r="22" stroke="#1D4ED8"/><circle cx="96" cy="62" r="13" stroke="#1E40AF"/><circle cx="134" cy="70" r="14" stroke="#15803D"/><circle cx="134" cy="70" r="7" stroke="#166534"/></g><g fill="#F8FAFC" stroke="#94A3B8"><rect x="28" y="14" width="20" height="26" rx="3"/><rect x="54" y="14" width="20" height="26" rx="3"/></g><g fill="#94A3B8"><rect x="34" y="22" width="2" height="6"/><rect x="40" y="22" width="2" height="6"/><rect x="60" y="22" width="2" height="6"/><rect x="66" y="22" width="2" height="6"/></g><rect x="104" y="14" width="34" height="16" rx="3" fill="#F59E0B"/>',
};
export const SCENE_KEYS = Object.keys(SCENES);

/** Private documents (ID, CAC…) are opened through a short-lived signed link; the app store provides it. */
let privateResolver: ((ref: string) => Promise<string | null>) | null = null;
export const setPrivateMediaResolver = (fn: typeof privateResolver): void => {
  privateResolver = fn;
};
const isVideoUrl = (u: string) => /\.(mp4|webm|mov)(\?|$)/i.test(u);

function PrivatePicture({ src, className, alt }: { src: string; className?: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    privateResolver?.(src).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [src]);
  if (!url) return <span className={'pic private-ph ' + (className ?? '')} role="img" aria-label={alt || 'Private document'}>🔒</span>;
  return <img className={'pic ' + (className ?? '')} src={url} alt={alt} />;
}

/** Shows a built-in illustration, an uploaded photo/video (R2 link, or inline when R2 is off), or a private document. */
export function Picture({ src, className, alt = '' }: { src: ImageRef; className?: string; alt?: string }) {
  if (src.startsWith('r2priv:')) return <PrivatePicture src={src} className={className} alt={alt} />;
  if (/^https?:\/\//.test(src)) {
    return isVideoUrl(src) ? (
      <video className={'pic ' + (className ?? '')} src={src} controls playsInline muted preload="metadata" aria-label={alt || 'Video'} />
    ) : (
      <img className={'pic ' + (className ?? '')} src={src} alt={alt} loading="lazy" />
    );
  }
  if (src.startsWith('data:image/')) return <img className={'pic ' + (className ?? '')} src={src} alt={alt} />;
  if (src.startsWith('data:video/')) return <video className={'pic ' + (className ?? '')} src={src} controls playsInline muted preload="metadata" aria-label={alt || 'Video'} />;
  const body = SCENES[src] ?? SCENES.room;
  return <Svg className={'pic ' + (className ?? '')} html={`<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice">${body}</svg>`} />;
}

export function HouseArt() {
  return (
    <Svg
      className="house-art"
      html={`<svg viewBox="0 0 220 170" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%"><defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B2E52"/><stop offset="1" stop-color="#0E1F3B"/></linearGradient><linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0E1F3B"/><stop offset=".35" stop-color="#0E1F3B" stop-opacity="0"/></linearGradient></defs><rect width="220" height="170" fill="url(#sk)"/><rect x="40" y="58" width="150" height="80" fill="#24324A"/><rect x="30" y="50" width="170" height="10" fill="#E8E2D6"/><rect x="60" y="20" width="110" height="32" fill="#2C3B57"/><rect x="54" y="14" width="122" height="8" fill="#E8E2D6"/><g fill="#FBBF24"><rect x="70" y="26" width="26" height="20" opacity=".9"/><rect x="104" y="26" width="26" height="20" opacity=".8"/><rect x="138" y="26" width="24" height="20" opacity=".9"/><rect x="52" y="70" width="34" height="50" opacity=".85"/><rect x="96" y="70" width="34" height="50" opacity=".95"/><rect x="140" y="70" width="38" height="50" opacity=".8"/></g><g stroke="#24324A" stroke-width="2"><path d="M69 70v50M113 70v50M159 70v50M83 26v20M117 26v20"/></g><rect x="0" y="138" width="220" height="32" fill="#16233B"/><path d="M190 138c4-26 14-40 24-46-2 18-6 34-10 46z" fill="#0F766E"/><path d="M20 138c-2-16 2-26 10-32 0 12 2 22-2 32z" fill="#14B8A6" opacity=".7"/><rect width="220" height="170" fill="url(#fade)"/></svg>`}
    />
  );
}
