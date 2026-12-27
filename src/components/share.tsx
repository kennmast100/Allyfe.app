import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Avatar, MARK_SVG, avatarSvg } from './art';
import { BackBar } from './ui';
import type { User } from '../domain/types';
import { useApp } from '../store/store';

/** The address that opens this person's page in the Allyfe app. */
export const profileLink = (u: Pick<User, 'id'>, origin = typeof location !== 'undefined' ? location.origin : '') => `${origin}/p/${encodeURIComponent(u.id)}`;

const NAVY = '#0E1F3B';
const ORANGE = '#F59E0B';
const TEAL = '#14B8A6';

/** One line under the name: what the person does on Allyfe. */
export function whoLine(u: User) {
  if (u.role === 'artisan') return `${u.kind === 'team' && u.teamName ? u.teamName : u.trade} · ${u.city}`;
  if (u.role === 'vendor') return `Vendor · ${u.market}, ${u.city}`;
  return `On Allyfe · ${u.city}`;
}
const scanLine = (u: User) => (u.role === 'artisan' ? 'Scan to see my work and hire me on Allyfe' : u.role === 'vendor' ? 'Scan to see my shop on Allyfe' : 'Scan to join me on Allyfe');

/** Share your own Allyfe link: QR code, copy, share, and a picture of the card to post on WhatsApp or print. */
export function ShareLink() {
  const { user, toast } = useApp();
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const link = user ? profileLink(user) : '';
  useEffect(() => {
    if (!link) return;
    void QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: NAVY, light: '#FFFFFF' } }).then(setQr);
  }, [link]);
  if (!user) return null;
  const text = user.role === 'artisan' ? `Hire me on Allyfe: ${user.name}, ${whoLine(user)}` : user.role === 'vendor' ? `My shop on Allyfe: ${user.name}` : `Join me on Allyfe`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Allyfe', text, url: link });
      else {
        await navigator.clipboard.writeText(link);
        toast('Link copied. Paste it anywhere to share.');
      }
    } catch {
      /* closed the share sheet */
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied.');
    } catch {
      toast(link);
    }
  };
  const download = async () => {
    setBusy(true);
    try {
      const blob = await cardImage(user, link);
      const file = new File([blob], `allyfe-${user.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Allyfe', text: `${text} ${link}` });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Saved. Post it on WhatsApp or print it for your shop.');
      }
    } catch {
      /* closed the share sheet */
    }
    setBusy(false);
  };

  return (
    <>
      <BackBar label="Back" />
      <h2>Share my Allyfe link</h2>
      <p className="sub">
        {user.role === 'artisan'
          ? 'Anyone who scans the code or opens the link sees your profile and work, and can hire you through Allyfe.'
          : user.role === 'vendor'
            ? 'Anyone who scans the code or opens the link sees your shop on Allyfe.'
            : 'Friends who scan the code or open the link can join Allyfe.'}
      </p>
      <div className="share-card">
        <div className="share-top">
          <span className="share-logo" dangerouslySetInnerHTML={{ __html: MARK_SVG }} aria-hidden="true" />
          <span>
            Ally<em>fe</em>
          </span>
        </div>
        <Avatar spec={user.avatar} size={92} />
        <b className="share-name">{user.name}</b>
        <span className="share-who">{whoLine(user)}</span>
        <div className="share-qr" role="img" aria-label={`QR code for ${link}`}>
          {qr ? <span dangerouslySetInnerHTML={{ __html: qr }} /> : <span className="share-qr-wait" />}
          <span className="share-qr-mark" dangerouslySetInnerHTML={{ __html: MARK_SVG }} aria-hidden="true" />
        </div>
        <span className="share-scan">{scanLine(user)}</span>
        <span className="share-url">{link.replace(/^https?:\/\//, '')}</span>
      </div>
      <button className="btn primary mt14" onClick={share}>
        Share my link
      </button>
      <div className="row mt8">
        <button className="btn secondary" onClick={copy}>
          Copy link
        </button>
        <button className="btn secondary" onClick={download} disabled={busy} aria-busy={busy}>
          {busy ? 'Making picture…' : 'Save as picture'}
        </button>
      </div>
    </>
  );
}

const loadImage = (src: string, cors: boolean) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.includes('xmlns') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));

/** The share card as a 1080×1350 picture (the shape WhatsApp status and Instagram show whole). */
export async function cardImage(u: User, link: string): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const draw = async (withPhoto: boolean) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    await document.fonts?.ready;
    const font = (w: number, px: number) => `${w} ${px}px 'Plus Jakarta Sans', system-ui, sans-serif`;
    // Background
    g.fillStyle = NAVY;
    g.fillRect(0, 0, W, H);
    g.fillStyle = TEAL;
    g.globalAlpha = 0.18;
    g.beginPath();
    g.arc(W - 60, 120, 260, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = ORANGE;
    g.beginPath();
    g.arc(80, H - 80, 220, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    // Logo
    const mark = await loadImage(svgUrl(MARK_SVG), false);
    g.drawImage(mark, W / 2 - 150, 70, 64, 64);
    g.font = font(800, 58);
    g.textBaseline = 'middle';
    g.fillStyle = '#FFFFFF';
    g.fillText('Ally', W / 2 - 72, 104);
    const allyW = g.measureText('Ally').width;
    g.fillStyle = ORANGE;
    g.fillText('fe', W / 2 - 72 + allyW, 104);
    // Picture, with the watermark
    const cx = W / 2;
    const cy = 300;
    const r = 120;
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    let pic: HTMLImageElement;
    try {
      pic = withPhoto && u.avatar.photo ? await loadImage(u.avatar.photo, !u.avatar.photo.startsWith('data:')) : await loadImage(svgUrl(avatarSvg(u.avatar)), false);
    } catch {
      pic = await loadImage(svgUrl(avatarSvg(u.avatar)), false);
    }
    const s = Math.max((2 * r) / pic.width, (2 * r) / pic.height);
    g.drawImage(pic, cx - (pic.width * s) / 2, cy - (pic.height * s) / 2, pic.width * s, pic.height * s);
    g.restore();
    g.lineWidth = 8;
    g.strokeStyle = '#FFFFFF';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(cx + r * 0.62, cy + r * 0.66, 30, 0, Math.PI * 2);
    g.fill();
    g.drawImage(mark, cx + r * 0.62 - 20, cy + r * 0.66 - 20, 40, 40);
    // Name and line
    g.textAlign = 'center';
    g.fillStyle = '#FFFFFF';
    g.font = font(800, 60);
    g.fillText(fit(g, u.name, W - 120), W / 2, 500);
    g.font = font(600, 36);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillText(fit(g, whoLine(u), W - 120), W / 2, 560);
    // QR code on a white card, with the mark in the middle
    const box = 520;
    const bx = (W - box) / 2;
    const by = 600;
    g.fillStyle = '#FFFFFF';
    roundRect(g, bx, by, box, box, 40);
    g.fill();
    const qr = await QRCode.toDataURL(link, { margin: 0, width: box - 80, errorCorrectionLevel: 'H', color: { dark: NAVY, light: '#FFFFFF' } });
    g.drawImage(await loadImage(qr, false), bx + 40, by + 40, box - 80, box - 80);
    g.fillStyle = '#FFFFFF';
    roundRect(g, W / 2 - 52, by + box / 2 - 52, 104, 104, 24);
    g.fill();
    g.drawImage(mark, W / 2 - 40, by + box / 2 - 40, 80, 80);
    // Call to action and link
    g.fillStyle = ORANGE;
    g.font = font(700, 38);
    g.fillText(fit(g, scanLine(u), W - 100), W / 2, by + box + 70);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.font = font(500, 32);
    g.fillText(fit(g, link.replace(/^https?:\/\//, ''), W - 100), W / 2, by + box + 125);
    g.font = font(600, 26);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillText('Skilled People • Real Work • Brighter Lives', W / 2, H - 50);
    return new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('no picture'))), 'image/png'));
  };
  try {
    return await draw(true);
  } catch {
    // A photo from another address can block saving the picture; use the illustration instead.
    return draw(false);
  }
}

function fit(g: CanvasRenderingContext2D, text: string, max: number) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
