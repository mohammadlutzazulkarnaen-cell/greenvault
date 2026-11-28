import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatDate, formatDuration } from '../lib/format';

function clock(seconds) {
  return formatDuration((Number(seconds) || 0) * 1000);
}

export default function VideoViewer({ videos, index, onIndexChange, onClose, onDeleted, onLog }) {
  const video = videos[index];
  const playerRef = useRef(null);
  const stageRef = useRef(null);

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setConfirming(false);
    setError(null);
    setFailed(false);
  }, [video?.id]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.volume = muted ? 0 : volume;
  }, [muted, volume, video?.id]);

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.paused) player.play().catch(() => setFailed(true));
    else player.pause();
  }, []);

  const seekBy = useCallback((delta) => {
    const player = playerRef.current;
    if (!player) return;
    player.currentTime = Math.min(Math.max(player.currentTime + delta, 0), player.duration || 0);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else stage.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (document.fullscreenElement) return;
        if (confirming) setConfirming(false);
        else onClose();
      } else if (event.key === ' ') {
        if (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight') {
        if (index < videos.length - 1) onIndexChange(index + 1);
        else seekBy(5);
      } else if (event.key === 'ArrowLeft') {
        if (index > 0) onIndexChange(index - 1);
        else seekBy(-5);
      } else if (event.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirming, index, onClose, onIndexChange, seekBy, toggleFullscreen, togglePlay, videos.length]);

  if (!video) return null;

  async function handleDelete() {
    setWorking(true);
    setError(null);
    try {
      await api.deleteVideo(video.id);
      onLog?.([
        { tone: 'head', text: '[DELETED]' },
        { tone: 'out', text: `File: ${video.filename}` },
        { tone: 'dim', text: 'Video dihapus dari vault dan private storage.' },
      ]);
      onDeleted(video);
      setConfirming(false);
    } catch (err) {
      setError(err.message || 'Gagal menghapus video.');
    } finally {
      setWorking(false);
    }
  }

  function handleDownload() {
    const link = document.createElement('a');
    link.href = video.downloadUrl;
    link.download = video.filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    onLog?.([{ tone: 'dim', text: `[DOWNLOAD] ${video.filename}` }]);
  }

  const buttonClass =
    'border border-line px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] text-dim transition hover:border-neon/60 hover:text-neon disabled:cursor-not-allowed disabled:opacity-30';
  const progress = duration > 0 ? current / duration : 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-void/97 backdrop-blur-sm">
      <div className="crt-lines pointer-events-none absolute inset-0" />

      <header className="relative z-10 flex items-center justify-between gap-3 border-b border-line/80 px-4 py-2 text-[10px] uppercase tracking-[0.18em]">
        <span className="text-neon">
          [VIDEO PLAYER] {index + 1}/{videos.length}
        </span>
        <span className="min-w-0 flex-1 truncate text-center text-[11px] normal-case tracking-normal text-ink">
          {video.filename}
        </span>
        <button type="button" onClick={onClose} className={buttonClass}>
          Close ✕
        </button>
      </header>

      <div className="relative z-10 flex-1 overflow-auto">
        <div className="flex min-h-full flex-col items-center justify-center gap-3 p-3 sm:p-6">
          <div
            ref={stageRef}
            className="relative w-full max-w-4xl overflow-hidden border border-line/70 bg-black shadow-[0_0_60px_rgba(57,255,20,0.12)]"
          >
            <video
              ref={playerRef}
              src={video.fileUrl}
              preload="metadata"
              playsInline
              onClick={togglePlay}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
              onError={() => setFailed(true)}
              className="max-h-[62svh] w-full bg-black"
            />

            {failed && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-void/90 px-4 text-center">
                <p className="text-[12px] text-alert">[ERROR] Browser tidak dapat memutar format ini.</p>
                <p className="text-[10.5px] text-dim">
                  {video.format.toUpperCase()} mungkin tidak didukung codec browser. Gunakan Download untuk membuka di
                  perangkat.
                </p>
                <button type="button" onClick={handleDownload} className={buttonClass}>
                  Download file
                </button>
              </div>
            )}

            <div className="flex flex-col gap-1.5 border-t border-line/70 bg-void/90 px-2 py-1.5">
              <input
                type="range"
                min="0"
                max={duration || 0}
                step="0.1"
                value={Math.min(current, duration || 0)}
                aria-label="Video progress"
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (playerRef.current) playerRef.current.currentTime = next;
                  setCurrent(next);
                }}
                className="h-1 w-full cursor-pointer accent-[#39ff14]"
                style={{
                  background: `linear-gradient(to right, #39ff14 ${progress * 100}%, #203820 ${progress * 100}%)`,
                }}
              />

              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <button type="button" onClick={togglePlay} className={`${buttonClass} text-neon`} aria-label="Play or pause">
                  {playing ? '❚❚ Pause' : '▶ Play'}
                </button>
                <span className="tabular-nums text-dim">
                  {clock(current)} / {duration ? clock(duration) : formatDuration(video.durationMs)}
                </span>

                <span className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMuted((value) => !value)}
                    className={buttonClass}
                    aria-label="Mute or unmute"
                  >
                    {muted || volume === 0 ? '🔇' : '🔊'}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={muted ? 0 : volume}
                    aria-label="Volume"
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setVolume(next);
                      setMuted(next === 0);
                      if (playerRef.current) playerRef.current.volume = next;
                    }}
                    className="h-1 w-20 cursor-pointer accent-[#39ff14]"
                  />
                  <button type="button" onClick={toggleFullscreen} className={buttonClass} aria-label="Fullscreen">
                    ⛶ Fullscreen
                  </button>
                </span>
              </div>
            </div>
          </div>

          <div className="grid w-full max-w-4xl grid-cols-2 gap-x-4 gap-y-0.5 border border-line/60 bg-panel/40 px-3 py-2 text-[10.5px] text-dim sm:grid-cols-4">
            <span className="truncate">file: <span className="text-ink">{video.filename}</span></span>
            <span>size: <span className="text-ink">{formatBytes(video.sizeBytes)}</span></span>
            <span>
              duration: <span className="text-ink">{video.durationMs ? formatDuration(video.durationMs) : 'unknown'}</span>
            </span>
            <span>
              uploaded: <span className="text-ink">{formatDate(video.createdAt)}</span>
            </span>
          </div>
        </div>
      </div>

      {confirming && (
        <div className="relative z-20 border-t border-line/70 bg-plum/40 px-4 py-2 text-[11px]">
          <span className="text-alert">Hapus "{video.filename}" permanen? </span>
          <span className="text-dim">File video dan thumbnail akan dihapus dari private storage.</span>
          <span className="ml-2 inline-flex gap-2">
            <button type="button" onClick={handleDelete} disabled={working} className={buttonClass}>
              {working ? 'Deleting...' : 'Yes, delete'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={working} className={buttonClass}>
              Cancel
            </button>
          </span>
          {error && <span className="ml-2 text-alert">[ERROR] {error}</span>}
        </div>
      )}

      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-line/80 px-3 py-2.5 text-[10px]">
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} disabled={index === 0} onClick={() => onIndexChange(index - 1)}>
            ← Prev
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={index >= videos.length - 1}
            onClick={() => onIndexChange(index + 1)}
          >
            Next →
          </button>
          <span className="mx-1 hidden h-4 w-px bg-line sm:block" />
          <span className="hidden text-dim sm:inline">space · ← → · f · Esc</span>
        </span>

        <span className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} onClick={handleDownload}>
            Download
          </button>
          <button
            type="button"
            className={`${buttonClass} hover:border-alert hover:text-alert`}
            onClick={() => setConfirming(true)}
          >
            Delete
          </button>
        </span>
      </footer>
    </div>
  );
}
