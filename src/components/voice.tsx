import { useEffect, useRef, useState } from 'react';

/** Longest voice note, in seconds. Keeps uploads small on mobile data. */
export const MAX_VOICE_SECONDS = 120;

const pickType = () => {
  if (typeof MediaRecorder === 'undefined') return undefined;
  // Android/Chrome record WebM (Opus); iPhone records MP4 (AAC).
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
};

/** A plain data URL the server accepts: the codec part of the type is dropped. */
const toDataUrl = (blob: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => {
      const base64 = String(r.result).split('base64,')[1] ?? '';
      ok(`data:${(blob.type || 'audio/webm').split(';')[0]};base64,${base64}`);
    };
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Record a voice note, play it back, and record again or remove it. */
export function VoiceNoteInput({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'saving'>('idle');
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>(0);

  const stopTracks = () => rec.current?.stream.getTracks().forEach((t) => t.stop());
  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      if (rec.current?.state === 'recording') rec.current.stop();
      stopTracks();
    },
    [],
  );

  const start = async () => {
    setErr('');
    const type = pickType();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setErr("This phone's browser can't record here. Type the details instead.");
    setState('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState('idle');
      return setErr('Allow the microphone to record a voice note. You can also type the details.');
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    rec.current = r;
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      window.clearInterval(timer.current);
      stopTracks();
      setState('saving');
      try {
        const blob = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' });
        if (blob.size < 1000) setErr('That recording was too short. Hold on and speak for a few seconds.');
        else onChange(await toDataUrl(blob));
      } catch {
        setErr("The recording couldn't be saved. Try again.");
      }
      setState('idle');
    };
    r.start(1000);
    setSecs(0);
    setState('recording');
    const began = Date.now();
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSecs(s);
      if (s >= MAX_VOICE_SECONDS && r.state === 'recording') r.stop();
    }, 250);
  };
  const stop = () => rec.current?.state === 'recording' && rec.current.stop();

  return (
    <div className="voice">
      {state === 'recording' ? (
        <div className="voice-rec">
          <span className="voice-dot" aria-hidden="true" />
          <span className="grow">
            Recording · <b>{clock(secs)}</b> <span className="small">/ {clock(MAX_VOICE_SECONDS)}</span>
          </span>
          <button className="btn primary sm" onClick={stop}>
            Stop
          </button>
        </div>
      ) : value ? (
        <div className="voice-done">
          <audio controls src={value} preload="metadata" aria-label="Your voice note" />
          <div className="row mt8">
            <button className="btn secondary sm" onClick={start} disabled={state !== 'idle'}>
              Record again
            </button>
            <button className="btn secondary sm" onClick={() => onChange(undefined)} disabled={state !== 'idle'}>
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button className="btn secondary voice-start" onClick={start} disabled={state !== 'idle'}>
          <span aria-hidden="true">🎙</span> {state === 'starting' ? 'Allow the microphone…' : state === 'saving' ? 'Saving…' : 'Record a voice note'}
        </button>
      )}
      {err && <p className="small bad-ink m0 mt6">{err}</p>}
    </div>
  );
}

/** Plays a job's voice note, with a short label. */
export function VoiceNote({ src }: { src: string }) {
  return (
    <div className="voice-play">
      <div className="small mb4">
        <span aria-hidden="true">🎙</span> Voice note from the client
      </div>
      <audio controls src={src} preload="metadata" aria-label="Voice note from the client" />
    </div>
  );
}
