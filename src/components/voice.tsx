import { useEffect, useMemo, useRef, useState } from 'react';

/** Longest voice note, in seconds. Keeps uploads small on mobile data. */
export const MAX_VOICE_SECONDS = 120;
/** Bars in a waveform. */
const BARS = 44;

const pickType = () => {
  if (typeof MediaRecorder === 'undefined') return undefined;
  // Android/Chrome record WebM (Opus); iPhone records MP4 (AAC).
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
};

/** A plain data URL the server accepts: the codec part of the type is dropped. */
const toDataUrl = (blob: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(`data:${(blob.type || 'audio/webm').split(';')[0]};base64,${String(r.result).split('base64,')[1] ?? ''}`);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });

const clock = (s: number) => (Number.isFinite(s) && s >= 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

/** A steady made-up shape for when the real one can't be read (e.g. the browser can't decode it). */
function seededBars(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += Math.max(1, Math.floor(seed.length / 200))) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return Array.from({ length: BARS }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const r = ((h >>> 0) % 1000) / 1000;
    return 0.25 + 0.6 * r * (0.6 + 0.4 * Math.sin((i / BARS) * Math.PI));
  });
}

/** Reads the recording's real loudness shape and length. */
async function analyse(src: string): Promise<{ bars: number[]; duration: number } | null> {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const buf = await (await fetch(src)).arrayBuffer();
    const ctx = new Ctx();
    const audio = await new Promise<AudioBuffer>((ok, fail) => ctx.decodeAudioData(buf, ok, fail));
    void ctx.close();
    const data = audio.getChannelData(0);
    const step = Math.floor(data.length / BARS) || 1;
    const peaks = Array.from({ length: BARS }, (_, i) => {
      let sum = 0;
      for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j++) sum += data[j] * data[j];
      return Math.sqrt(sum / step);
    });
    const max = Math.max(...peaks, 1e-6);
    return { bars: peaks.map((p) => 0.14 + 0.86 * Math.pow(p / max, 0.7)), duration: audio.duration };
  } catch {
    return null;
  }
}

/* ---------------- icons ---------------- */
const Mic = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7" />
  </svg>
);
const Play = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" />
  </svg>
);
const Pause = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
    <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
  </svg>
);
const Stop = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" />
  </svg>
);
const Redo = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);
const Bin = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
);

/* ---------------- player ---------------- */

/** A WhatsApp-style voice note: round play button, waveform you can tap to jump, and the time. */
export function VoicePlayer({ src, tone = 'light' }: { src: string; tone?: 'light' | 'peach' }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const fallback = useMemo(() => seededBars(src), [src]);
  const [bars, setBars] = useState(fallback);

  useEffect(() => {
    let live = true;
    setBars(fallback);
    setAt(0);
    setPlaying(false);
    void analyse(src).then((r) => {
      if (!live || !r) return;
      setBars(r.bars);
      if (Number.isFinite(r.duration) && r.duration > 0) setLength(r.duration);
    });
    return () => {
      live = false;
    };
  }, [src, fallback]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  };
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = audio.current;
    const total = length || a?.duration || 0;
    if (!a || !Number.isFinite(total) || total <= 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.min(total, Math.max(0, ((e.clientX - r.left) / r.width) * total));
    setAt(a.currentTime);
  };
  const progress = length > 0 ? Math.min(1, at / length) : 0;

  return (
    <div className={'vp ' + tone + (playing ? ' on' : '')}>
      <button className="vp-btn" onClick={toggle} aria-label={playing ? 'Pause voice note' : 'Play voice note'}>
        {playing ? <Pause /> : <Play />}
      </button>
      <div className="vp-body">
        <div
          className="vp-wave"
          onPointerDown={seek}
          role="slider"
          tabIndex={0}
          aria-label="Position in voice note"
          aria-valuemin={0}
          aria-valuemax={Math.round(length)}
          aria-valuenow={Math.round(at)}
          aria-valuetext={`${clock(at)} of ${clock(length)}`}
          onKeyDown={(e) => {
            const a = audio.current;
            if (!a || !(e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
            a.currentTime = Math.max(0, Math.min(length || a.duration || 0, a.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
          }}
        >
          {bars.map((h, i) => (
            <i key={i} className={(i + 0.5) / bars.length <= progress ? 'done' : ''} style={{ height: `${Math.round(h * 100)}%` }} />
          ))}
        </div>
        <div className="vp-time">
          <span>{playing || at > 0 ? clock(at) : clock(length)}</span>
          {(playing || at > 0) && <span>{clock(length)}</span>}
        </div>
      </div>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0 && setLength((l) => l || e.currentTarget.duration)}
      />
    </div>
  );
}

/* ---------------- recorder ---------------- */

/** Record a voice note with a live level meter, play it back, and record again or remove it. */
export function VoiceNoteInput({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'saving'>('idle');
  const [secs, setSecs] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.08));
  const [err, setErr] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef(0);
  const raf = useRef(0);
  const audioCtx = useRef<AudioContext | null>(null);
  const discard = useRef(false);

  const cleanup = () => {
    window.clearInterval(timer.current);
    cancelAnimationFrame(raf.current);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  };
  useEffect(
    () => () => {
      discard.current = true;
      if (rec.current?.state === 'recording') rec.current.stop();
      cleanup();
    },
    [],
  );

  const start = async () => {
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setErr("This phone's browser can't record here. Type the details instead.");
    setState('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState('idle');
      return setErr('Allow the microphone to record a voice note. You can also type the details.');
    }
    const type = pickType();
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    rec.current = r;
    discard.current = false;
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      cleanup();
      if (discard.current) return setState('idle');
      setState('saving');
      try {
        const blob = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' });
        if (blob.size < 1000) setErr('That was too short. Speak for a few seconds, then tap stop.');
        else onChange(await toDataUrl(blob));
      } catch {
        setErr("The recording couldn't be saved. Try again.");
      }
      setState('idle');
    };

    // Live level meter: the newest loudness enters on the right.
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtx.current = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let last = 0;
      const tick = (t: number) => {
        raf.current = requestAnimationFrame(tick);
        if (t - last < 90) return;
        last = t;
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / buf.length) * 4.5);
        setLevels((l) => [...l.slice(1), 0.08 + 0.92 * level]);
      };
      raf.current = requestAnimationFrame(tick);
    } catch {
      /* no meter on this phone; recording still works */
    }

    r.start(1000);
    setSecs(0);
    setLevels(Array(BARS).fill(0.08));
    setState('recording');
    const began = Date.now();
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSecs(s);
      if (s >= MAX_VOICE_SECONDS && r.state === 'recording') r.stop();
    }, 250);
  };
  const stop = () => rec.current?.state === 'recording' && rec.current.stop();
  const cancel = () => {
    discard.current = true;
    stop();
  };

  if (state === 'recording')
    return (
      <div className="vr rec" aria-live="polite">
        <div className="vr-top">
          <span className="vr-dot" aria-hidden="true" />
          <b>Recording</b>
          <span className="vr-clock">
            {clock(secs)} <em>/ {clock(MAX_VOICE_SECONDS)}</em>
          </span>
        </div>
        <div className="vr-meter" aria-hidden="true">
          {levels.map((h, i) => (
            <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />
          ))}
        </div>
        <div className="vr-bar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (secs / MAX_VOICE_SECONDS) * 100)}%` }} />
        </div>
        <div className="vr-actions">
          <button className="vr-ghost" onClick={cancel}>
            Cancel
          </button>
          <button className="vr-stop" onClick={stop} aria-label="Stop and keep the recording">
            <Stop />
          </button>
          <span className="vr-hint">Tap to finish</span>
        </div>
      </div>
    );

  if (value)
    return (
      <div className="vr done">
        <VoicePlayer src={value} />
        <div className="vr-tools">
          <span className="vr-ok">✓ Voice note added</span>
          <button className="vr-tool" onClick={start} disabled={state !== 'idle'}>
            <Redo /> Record again
          </button>
          <button className="vr-tool bad" onClick={() => onChange(undefined)} disabled={state !== 'idle'} aria-label="Delete voice note">
            <Bin />
          </button>
        </div>
        {err && <p className="vr-err">{err}</p>}
      </div>
    );

  return (
    <div className="vr idle">
      <button className="vr-start" onClick={start} disabled={state !== 'idle'} aria-busy={state !== 'idle'}>
        <span className="vr-mic">
          <Mic />
        </span>
        <span className="vr-copy">
          <b>{state === 'starting' ? 'Allow the microphone…' : state === 'saving' ? 'Saving your voice note…' : 'Record a voice note'}</b>
          <span>Explain the job by talking · up to 2 minutes · any language</span>
        </span>
      </button>
      {err && <p className="vr-err">{err}</p>}
    </div>
  );
}

/** A job's voice note, as artisans and Allyfe staff hear it. */
export function VoiceNote({ src, from, mine }: { src: string; from?: string; mine?: boolean }) {
  return (
    <div className="vn-card">
      <div className="vn-head">
        <span className="vn-ic">
          <Mic size={16} />
        </span>
        <span>
          <b>Voice note</b>
          <span>{mine ? 'What you told artisans about the job' : from ? `${from} explains the job` : 'The client explains the job'}</span>
        </span>
      </div>
      <VoicePlayer src={src} tone="peach" />
    </div>
  );
}
