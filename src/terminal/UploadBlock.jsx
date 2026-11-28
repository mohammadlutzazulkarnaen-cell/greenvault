import { useEffect, useRef, useState } from 'react';
import { createUpload } from '../lib/api';
import { formatBytes, progressBar } from '../lib/format';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const ACCEPTED_EXT = /\.(jpe?g|png|webp|gif|heic|heif)$/i;
const MAX_BYTES = 25 * 1024 * 1024;

export default function UploadBlock({ block, onLog, onFlash }) {
  const [items, setItems] = useState([]);
  const [stage, setStage] = useState('pick');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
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
    const picked = block.multiple ? files.slice(0, 12) : files.slice(0, 1);
    const prepared = [];

    for (const file of picked) {
      let valid = ACCEPTED.includes(file.type) || ACCEPTED_EXT.test(file.name);
      let reason = valid ? '' : 'Format tidak didukung';
      if (file.size > MAX_BYTES) {
        valid = false;
        reason = 'Melebihi batas 25 MB';
      }
      let width = null;
      let height = null;
      if (valid) {
        try {
          const bitmap = await createImageBitmap(file);
          width = bitmap.width;
          height = bitmap.height;
          bitmap.close?.();
        } catch {
          width = null;
          height = null;
        }
      }
      const url = URL.createObjectURL(file);
      urlsRef.current.push(url);
      prepared.push({ file, url, width, height, valid, reason });
    }

    setItems(prepared);
    setError(null);
    setStage('review');
  }

  async function startUpload() {
    const validItems = items.filter((item) => item.valid);
    if (!validItems.length) {
      setError('Tidak ada file valid untuk diunggah.');
      return;
    }
    setStage('uploading');
    setProgress(0);
    setError(null);

    const uploader = createUpload(
      validItems.map((item) => item.file),
      validItems.map((item) => ({ width: item.width, height: item.height })),
      setProgress,
    );
    uploadRef.current = uploader;

    try {
      const result = await uploader.promise;
      setStage('done');
      setProgress(1);

      const lines = [];
      if (result.uploaded.length) {
        onFlash?.();
        lines.push({ tone: 'head', text: '[UPLOAD SUCCESS]' });
        result.uploaded.forEach((photo) => {
          lines.push({ tone: 'out', text: `File: ${photo.filename}` });
          lines.push({ tone: 'dim', text: `  ${photo.format.toUpperCase()} · ${formatBytes(photo.sizeBytes)} · ${photo.width || '?'}×${photo.height || '?'}` });
        });
        lines.push({ tone: 'out', text: 'Status: Successfully uploaded.' });
        lines.push({ tone: 'out', text: 'Storage: Updated.' });
      }
      if (result.failed?.length) {
        lines.push({ tone: 'err', text: '[ERROR] Sebagian file gagal diunggah.' });
        result.failed.forEach((entry) => lines.push({ tone: 'dim', text: `  ${entry.name} — ${entry.reason}` }));
      }
      onLog?.(lines);
    } catch (err) {
      if (err.code === 'aborted') {
        setStage('cancelled');
        onLog?.([{ tone: 'dim', text: '[UPLOAD] Transfer dibatalkan oleh Owner.' }]);
      } else {
        setStage('review');
        setError(err.message || 'Upload failed.');
        onLog?.([
          { tone: 'err', text: '[ERROR] Upload failed.' },
          { tone: 'dim', text: 'Please try again.' },
        ]);
      }
    } finally {
      uploadRef.current = null;
    }
  }

  const buttonClass =
    'border border-line px-3 py-1 text-[10px] uppercase tracking-[0.16em] text-dim transition hover:border-neon/60 hover:text-neon disabled:opacity-30';

  return (
    <div className="my-3 border border-line/80 bg-panel/40">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-dim">
        <span>
          <span className="text-neon">[UPLOAD]</span> {block.multiple ? 'multiple files' : 'single file'} · max 25 MB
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
          <p className="text-[12px] text-ink">Select the photo{block.multiple ? 's' : ''} you want to upload.</p>
          <p className="text-[10px] text-dim">JPG · JPEG · PNG · WEBP · GIF · HEIC</p>
          <button type="button" onClick={() => fileInputRef.current?.click()} className={buttonClass}>
            Browse device
          </button>
          <p className="text-[10px] text-dim/80">atau tarik file ke area ini</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple={Boolean(block.multiple)}
            className="hidden"
            onChange={(event) => {
              handleFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </div>
      )}

      {(stage === 'review' || stage === 'uploading' || stage === 'done' || stage === 'cancelled') && items.length > 0 && (
        <div className="p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {items.map((item) => (
              <div key={item.url} className={`border ${item.valid ? 'border-line/70' : 'border-alert/50'} bg-void`}>
                <div className="relative aspect-4/3 overflow-hidden">
                  <img src={item.url} alt={item.file.name} className="h-full w-full object-cover opacity-85" />
                  {!item.valid && (
                    <span className="absolute inset-x-0 bottom-0 bg-void/90 px-1 py-0.5 text-[9px] uppercase tracking-wider text-alert">
                      {item.reason}
                    </span>
                  )}
                </div>
                <div className="px-2 py-1">
                  <p className="truncate text-[10.5px] text-ink" title={item.file.name}>
                    {item.file.name}
                  </p>
                  <p className="text-[9px] uppercase tracking-wider text-dim">
                    {formatBytes(item.file.size)}
                    {item.width ? ` · ${item.width}×${item.height}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {stage === 'review' && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px]">
              <span className="text-dim">
                {items.filter((item) => item.valid).length} file siap diunggah{items.some((item) => !item.valid) ? ' · beberapa file ditolak' : ''}
              </span>
              <span className="ml-auto flex gap-2">
                <button type="button" onClick={startUpload} className={`${buttonClass} border-neon/50 text-neon`}>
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
                accept="image/*,.heic,.heif"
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
                {stage === 'done' ? 'transfer complete' : 'encrypting & transferring to private bucket...'}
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
