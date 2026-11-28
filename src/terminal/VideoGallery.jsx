import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatDate, formatDuration } from '../lib/format';

export default function VideoGallery({ block, onOpen, onClose }) {
  const { source } = block;
  const pageSize = source.pageSize || 9;

  const [items, setItems] = useState(block.initial?.videos || []);
  const [total, setTotal] = useState(block.initial?.total ?? block.initial?.videos?.length ?? 0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(!block.initial);
  const [error, setError] = useState(null);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const loadPage = useCallback(
    async (nextPage) => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.videos({
          q: source.query,
          sort: source.sort,
          limit: pageSize,
          offset: nextPage * pageSize,
        });
        setItems(data.videos);
        setTotal(data.total);
        setPage(nextPage);
      } catch (err) {
        setError(err.message || 'Gagal memuat galeri video.');
      } finally {
        setLoading(false);
      }
    },
    [pageSize, source.query, source.sort],
  );

  useEffect(() => {
    setItems(block.initial?.videos || []);
    setTotal(block.initial?.total ?? 0);
    setPage(0);
  }, [block.initial]);

  const start = page * pageSize;

  return (
    <div className="my-3 border border-line/80 bg-panel/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-dim">
        <span>
          <span className="text-neon">[VIDEO GALLERY]</span> {source.title}
        </span>
        <span className="flex items-center gap-3">
          <span>
            {total} video · page {page + 1}/{pageCount}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="border border-line px-2 py-0.5 text-[10px] text-dim transition hover:border-neon/60 hover:text-neon"
          >
            CLOSE
          </button>
        </span>
      </div>

      {error ? (
        <div className="px-3 py-4 text-[12px] text-alert">[ERROR] {error}</div>
      ) : loading ? (
        <div className="px-3 py-6 text-[12px] text-dim">loading video thumbnails...</div>
      ) : items.length === 0 ? (
        <div className="px-3 py-6 text-[12px] text-dim">
          Tidak ada video pada halaman ini. Unggah dengan /upload video.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((video, index) => (
            <button
              key={video.id}
              type="button"
              onClick={() => onOpen(items, index)}
              className="group overflow-hidden border border-line/70 text-left transition hover:border-neon/60"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-void">
                {video.thumbnailUrl ? (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.filename}
                    loading="lazy"
                    className="h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-105 group-hover:opacity-100"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[10px] uppercase tracking-widest text-dim">
                    no thumbnail
                  </span>
                )}
                <span className="pointer-events-none absolute inset-0 bg-linear-to-t from-void/90 via-transparent to-transparent" />
                <span className="absolute inset-0 flex items-center justify-center text-[26px] text-neon/85 drop-shadow-[0_0_10px_rgba(57,255,20,0.45)]">
                  ▶
                </span>
                <span className="absolute right-1 top-1 bg-void/80 px-1 text-[9px] uppercase tracking-widest text-neon/80">
                  {video.format}
                </span>
                <span className="absolute bottom-1 right-1 bg-void/85 px-1 text-[9px] tabular-nums text-ink/90">
                  {video.durationMs ? formatDuration(video.durationMs) : '--:--'}
                </span>
              </div>
              <div className="space-y-0.5 px-2 py-1.5">
                <p className="truncate text-[11px] text-ink" title={video.filename}>
                  {video.filename}
                </p>
                <p className="truncate text-[9px] uppercase tracking-wider text-dim">
                  {formatDuration(video.durationMs)} · {formatBytes(video.sizeBytes)} · {formatDate(video.createdAt)}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-3 py-1.5 text-[10px] text-dim">
        <span className="hidden sm:inline">
          {total > 0 ? `${start + 1}–${Math.min(start + items.length, total)} dari ${total}` : 'kosong'} · klik thumbnail
          untuk membuka player
        </span>
        <span className="flex items-center gap-2">
          <button
            type="button"
            disabled={page === 0 || loading}
            onClick={() => loadPage(page - 1)}
            className="border border-line px-2 py-0.5 transition enabled:hover:border-neon/60 enabled:hover:text-neon disabled:opacity-30"
          >
            ← PREV
          </button>
          <span className="tabular-nums">
            {page + 1}/{pageCount}
          </span>
          <button
            type="button"
            disabled={page + 1 >= pageCount || loading}
            onClick={() => loadPage(page + 1)}
            className="border border-line px-2 py-0.5 transition enabled:hover:border-neon/60 enabled:hover:text-neon disabled:opacity-30"
          >
            NEXT →
          </button>
        </span>
      </div>
    </div>
  );
}
