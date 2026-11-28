import { useEffect, useRef, useState } from 'react';
import { createVideoUpload } from '../lib/api';
import { formatBytes, formatDuration, progressBar } from '../lib/format';

const ACCEPTED = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/mkv', 'video/x-m4v'];
const ACCEPTED_EXT = /\.(mp4|mov|webm|mkv|m4v)$/i;
const MAX_BYTES = 100 * 1024 * 1024;

function formatLabel(file) {
  const extension = (file.name.split('.').pop() || '').toUpperCase();
  if (extension.length) return extension;
  return (file.type.split('/').pop() || 'video').toUpperCase();
}

// Ambil durasi, resolusi dan satu frame thumbnail langsung di browser.
function analyzeVideo(url) {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    let settled = false;
    let timer = null;

    const done = (value) => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      video.removeAttribute('src');
      resolve(value);
    };

    timer = window.setTimeout(() => done({ durationMs: null, width: null, height: null, thumbnail: null }), 8000);

    const snapshot = () => {
      const durationMs = Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : null;
      const width = video.videoWidth || null;
      const height = video.videoHeight || null;
      if (!width || !height) {
        done({ durationMs, width: null, height: null, thumbnail: null });
        return;
      }
      const target = 480;
      const scale = Math.min(1, target / width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      try {
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      } catch {
        done({ durationMs, width, height, thumbnail: null });
        return;
      }
      canvas.toBlob((blob) => done({ durationMs, width, height, thumbnail: blob }), 'image/jpeg', 0.72);
    };

    video.onloadeddata = () => {
      const at = Number.isFinite(video.duration) ? Math.min(1, Math.max(video.duration * 0.25, 0.1)) : 0;
      if (at > 0 && at < video.duration) {
        video.onseeked = snapshot;
        try {
          video.currentTime = at;
        } catch {
          snapshot();
        }
      } else {
        snapshot();
      }
    };
    video.onerror = () => done({ durationMs: null, width: null, height: null, thumbnail: null });
    video.src = url;
  });
}

export default function VideoUploadBlock({ block, onLog }) {
  const [items, setItems] = useState([]);
  const [stage, setStage] = useState('pick');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [focus, setFocus] = useState(0);
  const fileInputRef = useRef(null);
  const uploadRef = useRef(null);
  const urlsRef = useRef([]);

  useEffect(() => {
    if (block.control) {
      block.control.cancel = () => {
        uploadRef.current?.abort();
        setStage((current) => (current === 'done' ? current : 'cancelled'));
      };
    }
    return () => {
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      if (block.control) block.control.cancel = null;
    };
  }, [block]);

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const picked = block.multiple ? files.slice(0, 10) : files.slice(0, 1);
    const prepared = [];
    const rejected = [];

    for (const file of picked) {
      const typeOk = ACCEPTED.includes(file.type) || ACCEPTED_EXT.test(file.name);
      const tooLarge = file.size > MAX_BYTES;
      const valid = typeOk && !tooLarge;
      let reason = '';
      if (!typeOk) reason = 'Unsupported video format.';
      if (tooLarge) reason = 'Video exceeds the maximum file size.';

      const url = URL.createObjectURL(file);
      urlsRef.current.push(url);

      let info = { durationMs: null, width: null, height: null, thumbnail: null };
      if (valid) info = await analyzeVideo(url);

      let thumbUrl = null;
      if (info.thumbnail) {
        thumbUrl = URL.createObjectURL(info.thumbnail);
        urlsRef.current.push(thumbUrl);
      }

      prepared.push({ file, url, thumbUrl, ...info, valid, reason, tooLarge, typeOk });
      if (!valid) rejected.push({ file, reason, tooLarge, typeOk });
    }

    setItems(prepared);
    setFocus(0);
    setError(null);
    setStage('review');

    if (rejected.length) {
      const lines = [];
      rejected.forEach((entry) => {
        lines.push({ tone: 'err', text: '[UPLOAD FAILED]' });
        if (entry.tooLarge) {
          lines.push({ tone: 'out', text: 'Video exceeds the maximum file size.' });
          lines.push({ tone: 'dim', text: 'Maximum allowed size: 100 MB.' });
        } else {
          lines.push({ tone: 'out', text: entry.reason });
          lines.push({ tone: 'dim', text: 'Supported formats: MP4, MOV, WEBM, MKV.' });
        }
        lines.push({ tone: 'dim', text: `File: ${entry.file.name} · ${formatBytes(entry.file.size)}` });
      });
      onLog?.(lines);
    }
  }

  async function startUpload() {
    const validItems = items.filter((item) => item.valid);
    if (!validItems.length) {
      setError('Tidak ada video valid untuk diunggah.');
      return;
    }
    setStage('uploading');
    setProgress(0);
    setError(null);

    const uploader = createVideoUpload(
      validItems.map((item) => item.file),
      validItems.map((item) => item.thumbnail),
      validItems.map((item) => ({ durationMs: item.durationMs, width: item.width, height: item.height })),
      setProgress,
    );
    uploadRef.current = uploader;

    try {
      const result = await uploader.promise;
      setStage('done');
      setProgress(1);

      const lines = [];
      if (result.uploaded.length) {
        lines.push({ tone: 'head', text: '[VIDEO UPLOAD SUCCESS]' });
        result.uploaded.forEach((video) => {
          lines.push({ tone: 'blank', text: '' });
          lines.push({ tone: 'out', text: `File: ${video.filename}` });
          lines.push({ tone: 'out', text: `Size: ${formatBytes(video.sizeBytes)}` });
          lines.push({ tone: 'out', text: 'Status: Successfully uploaded.' });
          lines.push({
            tone: 'dim',
            text: `  ${video.format.toUpperCase()} · ${formatDuration(video.durationMs)} · ${video.width && video.height ? `${video.width} × ${video.height}` : 'resolusi tidak terbaca'}`,
          });
        });
        lines.push({ tone: 'dim', text: 'Stored in private bucket · play dengan /play video [filename]' });
      }
      if (result.failed?.length) {
        result.failed.forEach((entry) => {
          lines.push({ tone: 'err', text: '[UPLOAD FAILED]' });
          lines.push({ tone: 'out', text: entry.reason });
          if (entry.detail) lines.push({ tone: 'dim', text: entry.detail });
          lines.push({ tone: 'dim', text: `File: ${entry.name}` });
        });
      }
      onLog?.(lines);
    } catch (err) {
      if (err.code === 'aborted') {
        setStage('cancelled');
        onLog?.([{ tone: 'dim', text: '[VIDEO UPLOAD] Transfer dibatalkan oleh Owner.' }]);
      } else {
        setStage('review');
        setError(err.message || 'Upload failed.');
        onLog?.([
          { tone: 'err', text: '[UPLOAD FAILED]' },
          { tone: 'out', text: err.message || 'Upload failed. Please try again.' },
        ]);
      }
    } finally {
      uploadRef.current = null;
    }
  }

  const buttonClass =
    'border border-line px-3 py-1 text-[10px] uppercase tracking-[0.16em] text-dim transition hover:border-neon/60 hover:text-neon disabled:opacity-30';
  const hasValid = items.some((item) => item.valid);
  const current = items[focus] || null;

  return (
    <div className="my-3 border border-line/80 bg-panel/40">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-dim">
        <span>
          <span className="text-neon">[VIDEO UPLOAD]</span> {block.multiple ? 'multiple videos' : 'single video'} · max
          100 MB
        </span>
        <span>{stage === 'done' ? 'complete' : stage === 'cancelled' ? 'cancelled' : stage}</span>
      </div>

      {stage === 'pick' && (
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            handleFiles(event.dataTransfer.files);
          }}
          className="flex flex-col items-center gap-3 px-4 py-8 text-center"
        >
          <p className="text-[12px] text-ink">Select the video{block.multiple ? 's' : ''} you want to upload.</p>
          <p className="text-[10px] text-dim">MP4 · MOV · WEBM · MKV · maksimal 100 MB per file</p>
          <button type="button" onClick={() => fileInputRef.current?.click()} className={buttonClass}>
            Browse device
          </button>
          <p className="text-[10px] text-dim/80">atau tarik file ke area ini</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm,.mkv"
            multiple={Boolean(block.multiple)}
            className="hidden"
            onChange={(event) => {
              handleFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </div>
      )}

      {stage !== 'pick' && items.length > 0 && (
        <div className="p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item, index) => (
              <button
                key={item.url}
                type="button"
                onClick={() => setFocus(index)}
                className={`group overflow-hidden border text-left transition ${
                  index === focus ? 'border-neon/70' : item.valid ? 'border-line/70 hover:border-neon/50' : 'border-alert/50'
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-void">
                  {item.thumbUrl ? (
                    <img
                      src={item.thumbUrl}
                      alt={item.file.name}
                      className="h-full w-full object-cover opacity-80 transition group-hover:opacity-100"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] uppercase tracking-widest text-dim">
                      {item.valid ? 'preview unavailable' : 'rejected'}
                    </span>
                  )}
                  {item.valid && (
                    <span className="absolute inset-0 flex items-center justify-center text-[22px] text-neon/80">▶</span>
                  )}
                  {!item.valid && (
                    <span className="absolute inset-x-0 bottom-0 bg-void/90 px-1 py-0.5 text-[9px] uppercase tracking-wider text-alert">
                      {item.reason}
                    </span>
                  )}
                  <span className="absolute right-1 top-1 bg-void/80 px-1 text-[9px] uppercase tracking-widest text-neon/80">
                    {formatLabel(item.file)}
                  </span>
                </div>
                <div className="space-y-0.5 px-2 py-1.5">
                  <p className="truncate text-[10.5px] text-ink" title={item.file.name}>
                    {item.file.name}
                  </p>
                  <p className="text-[9px] uppercase tracking-wider text-dim">
                    {formatBytes(item.file.size)}
                    {item.valid && item.durationMs ? ` · ${formatDuration(item.durationMs)}` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {current?.valid && (
            <div className="mt-3 border border-line/70 bg-void">
              <video
                key={current.url}
                src={current.url}
                controls
                playsInline
                preload="metadata"
                className="max-h-[46svh] w-full bg-void"
              />
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 px-3 py-1.5 text-[10px] text-dim sm:grid-cols-4">
                <span className="truncate">file: <span className="text-ink">{current.file.name}</span></span>
                <span>size: <span className="text-ink">{formatBytes(current.file.size)}</span></span>
                <span>format: <span className="text-ink">{formatLabel(current.file)}</span></span>
                <span>duration: <span className="text-ink">{current.durationMs ? formatDuration(current.durationMs) : 'unknown'}</span></span>
              </div>
            </div>
          )}

          {stage === 'review' && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px]">
              <span className="text-dim">
                {items.filter((item) => item.valid).length} video siap diunggah
                {items.some((item) => !item.valid) ? ' · beberapa file ditolak' : ''}
              </span>
              <span className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={startUpload}
                  disabled={!hasValid}
                  className={`${buttonClass} border-neon/50 text-neon`}
                >
                  Confirm upload
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()} className={buttonClass}>
                  Change
                </button>
                <button type="button" onClick={() => setStage('cancelled')} className={buttonClass}>
                  Cancel
                </button>
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.mov,.webm,.mkv"
                multiple={Boolean(block.multiple)}
                className="hidden"
                onChange={(event) => {
                  handleFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>
          )}

          {(stage === 'uploading' || stage === 'done') && (
            <div className="mt-3 text-[11px]">
              <p className="whitespace-pre text-neon">{progressBar(progress)}</p>
              <p className="mt-1 text-[10px] uppercase tracking-widest text-dim">
                {stage === 'done' ? 'transfer complete' : 'streaming video to private bucket...'}
              </p>
            </div>
          )}

          {stage === 'cancelled' && (
            <p className="mt-3 text-[11px] text-dim">Upload dibatalkan. Tidak ada file yang disimpan.</p>
          )}

          {error && <p className="mt-2 text-[11px] text-alert">[ERROR] {error}</p>}
        </div>
      )}
    </div>
  );
}
