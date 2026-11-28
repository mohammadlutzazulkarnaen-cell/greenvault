import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatDate } from '../lib/format';

export default function PhotoViewer({ photos, index, onIndexChange, onClose, onDeleted, onLog }) {
  const photo = photos[index];
  const [zoom, setZoom] = useState(1);
  const [showInfo, setShowInfo] = useState(false);
  const [meta, setMeta] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setZoom(1);
    setConfirming(false);
    setMeta(null);
    setError(null);
  }, [index, photo?.id]);

  useEffect(() => {
    if (!showInfo || !photo) return;
    let alive = true;
    api
      .photo(photo.id)
      .then((data) => {
        if (alive) setMeta(data);
      })
      .catch(() => {
        if (alive) setMeta(null);
      });
    return () => {
      alive = false;
    };
  }, [showInfo, photo?.id]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (confirming) setConfirming(false);
        else onClose();
      } else if (event.key === 'ArrowRight') {
        if (index < photos.length - 1) onIndexChange(index + 1);
      } else if (event.key === 'ArrowLeft') {
        if (index > 0) onIndexChange(index - 1);
      } else if (event.key === '+' || event.key === '=') {
        setZoom((value) => Math.min(6, value + 0.25));
      } else if (event.key === '-') {
        setZoom((value) => Math.max(1, value - 0.25));
      } else if (event.key === '0') {
        setZoom(1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirming, index, onClose, onIndexChange, photos.length]);

  if (!photo) return null;

  async function handleDelete() {
    setWorking(true);
    setError(null);
    try {
      await api.deletePhoto(photo.id);
      onLog?.([
        { tone: 'head', text: '[DELETED]' },
        { tone: 'out', text: `File: ${photo.filename}` },
        { tone: 'dim', text: 'Foto dihapus dari vault dan cloud storage.' },
      ]);
      onDeleted(photo);
      setConfirming(false);
    } catch (err) {
      setError(err.message || 'Gagal menghapus foto.');
    } finally {
      setWorking(false);
    }
  }

  function handleDownload() {
    const link = document.createElement('a');
    link.href = photo.downloadUrl;
    link.download = photo.filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    onLog?.([{ tone: 'dim', text: `[DOWNLOAD] ${photo.filename}` }]);
  }

  const buttonClass =
    'border border-line px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] text-dim transition hover:border-neon/60 hover:text-neon disabled:cursor-not-allowed disabled:opacity-30';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-void/97 backdrop-blur-sm">
      <div className="crt-lines pointer-events-none absolute inset-0" />

      <header className="relative z-10 flex items-center justify-between gap-3 border-b border-line/80 px-4 py-2 text-[10px] uppercase tracking-[0.18em]">
        <span className="text-neon">
          [VIEWER] {index + 1}/{photos.length}
        </span>
        <span className="min-w-0 flex-1 truncate text-center text-[11px] normal-case tracking-normal text-ink">
          {photo.filename}
        </span>
        <button type="button" onClick={onClose} className={buttonClass}>
          Close ✕
        </button>
      </header>

      <div className="relative z-10 flex-1 overflow-auto">
        <div className="flex min-h-full items-center justify-center p-3 sm:p-8">
          <img
            src={photo.fileUrl}
            alt={photo.filename}
            onDoubleClick={() => setZoom((value) => (value === 1 ? 2 : 1))}
            style={{ transform: `scale(${zoom})` }}
            className="zoomable max-h-[70svh] w-auto max-w-full object-contain shadow-[0_0_60px_rgba(57,255,20,0.12)]"
          />
        </div>
      </div>

      {showInfo && (
        <aside className="relative z-20 max-h-[34svh] overflow-y-auto border-t border-line/70 bg-panel/70 px-4 py-3 text-[11px]">
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neon">[PHOTO INFORMATION]</p>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
            <Row label="File" value={photo.filename} />
            <Row label="Format" value={`${photo.format.toUpperCase()} · ${photo.mimeType}`} />
            <Row label="Size" value={`${formatBytes(photo.sizeBytes)} (${photo.sizeBytes} bytes)`} />
            <Row label="Dimensions" value={photo.width && photo.height ? `${photo.width} × ${photo.height}` : 'unknown'} />
            <Row label="Uploaded" value={formatDate(photo.createdAt)} />
            <Row label="Albums" value={meta?.albums?.length ? meta.albums.map((album) => album.name).join(', ') : '—'} />
            <Row label="Photo ID" value={photo.id} />
            <Row label="Storage" value={meta?.photo?.storageLocation || 'r2://greenvault-media'} />
          </dl>
        </aside>
      )}

      {confirming && (
        <div className="relative z-20 border-t border-line/70 bg-plum/40 px-4 py-2 text-[11px]">
          <span className="text-alert">Hapus "{photo.filename}" permanen? </span>
          <span className="text-dim">Tindakan ini tidak bisa dibatalkan.</span>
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
          <button
            type="button"
            className={buttonClass}
            disabled={index === 0}
            onClick={() => onIndexChange(index - 1)}
          >
            ← Prev
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={index >= photos.length - 1}
            onClick={() => onIndexChange(index + 1)}
          >
            Next →
          </button>
          <span className="mx-1 hidden h-4 w-px bg-line sm:block" />
          <button type="button" className={buttonClass} onClick={() => setZoom((value) => Math.max(1, value - 0.25))}>
            − Zoom
          </button>
          <button type="button" className={buttonClass} onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className={buttonClass} onClick={() => setZoom((value) => Math.min(6, value + 0.25))}>
            + Zoom
          </button>
        </span>

        <span className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} onClick={() => setShowInfo((value) => !value)}>
            {showInfo ? 'Hide info' : 'Info'}
          </button>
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
          <span className="ml-1 hidden text-dim sm:inline">← → · +/− · 0 · Esc</span>
        </span>
      </footer>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex gap-2 border-b border-line/40 py-0.5">
      <dt className="w-24 shrink-0 text-dim">{label}</dt>
      <dd className="min-w-0 break-all text-ink">{value}</dd>
    </div>
  );
}
