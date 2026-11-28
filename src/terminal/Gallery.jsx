import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatDate } from '../lib/format';

export default function Gallery({ block, selected, onOpen, onClose }) {
  const { source } = block;
  const pageSize = source.pageSize || 8;

  const [items, setItems] = useState(block.initial?.photos || []);
  const [generalTotal, setGeneralTotal] = useState(block.initial?.total ?? block.initial?.photos?.length ?? 0);
  const [albumPool, setAlbumPool] = useState(block.initial?.photos || []);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(!block.initial);
  const [error, setError] = useState(null);

  const total = source.kind === 'album' ? albumPool.length : generalTotal;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const loadPage = useCallback(
    async (nextPage) => {
      setLoading(true);
      setError(null);
      try {
        if (source.kind === 'album') {
          const data = block.initial?.photos ? { photos: block.initial.photos } : await api.album(source.albumId);
          const all = data.photos || [];
          setAlbumPool(all);
          setItems(all.slice(nextPage * pageSize, nextPage * pageSize + pageSize));
        } else {
          const data = await api.photos({
            q: source.query,
            sort: source.sort,
            limit: pageSize,
            offset: nextPage * pageSize,
          });
          setItems(data.photos);
          setGeneralTotal(data.total);
        }
        setPage(nextPage);
      } catch (err) {
        setError(err.message || 'Gagal memuat galeri.');
      } finally {
        setLoading(false);
      }
    },
    [block.initial, pageSize, source.albumId, source.kind, source.query, source.sort],
  );

  useEffect(() => {
    if (source.kind === 'album' && block.initial?.photos) {
      setItems(block.initial.photos.slice(0, pageSize));
    }
  }, [block.initial, pageSize, source.kind]);

  const start = page * pageSize;

  return (
    <div className="my-3 border border-line/80 bg-panel/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-dim">
        <span>
          <span className="text-neon">[GALLERY]</span> {source.title}
        </span>
        <span className="flex items-center gap-3">
          <span>
            {total} foto · page {page + 1}/{pageCount}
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
        <div className="px-3 py-6 text-[12px] text-dim">loading thumbnails...</div>
      ) : items.length === 0 ? (
        <div className="px-3 py-6 text-[12px] text-dim">Tidak ada foto pada halaman ini.</div>
      ) : (
        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((photo, index) => {
            const isSelected = selected.includes(photo.id);
            return (
              <button
                key={photo.id}
                type="button"
                onClick={() => onOpen(items, index)}
                className={`group relative overflow-hidden border text-left transition ${
                  isSelected ? 'border-neon shadow-[0_0_18px_rgba(57,255,20,0.25)]' : 'border-line/70 hover:border-neon/60'
                }`}
              >
                <div className="relative aspect-4/3 w-full overflow-hidden bg-void">
                  <img
                    src={photo.fileUrl}
                    alt={photo.filename}
                    loading="lazy"
                    className="h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-105 group-hover:opacity-100"
                  />
                  <span className="pointer-events-none absolute inset-0 bg-linear-to-t from-void/90 via-transparent to-transparent" />
                  <span className="absolute right-1 top-1 bg-void/80 px-1 text-[9px] uppercase tracking-widest text-neon/80">
                    {photo.format}
                  </span>
                  {isSelected && (
                    <span className="absolute left-1 top-1 bg-neon px-1 text-[9px] font-bold text-void">SEL</span>
                  )}
                </div>
                <div className="space-y-0.5 px-2 py-1.5">
                  <p className="truncate text-[11px] text-ink" title={photo.filename}>
                    {photo.filename}
                  </p>
                  <p className="truncate text-[9px] uppercase tracking-wider text-dim">
                    {formatDate(photo.createdAt)} · {formatBytes(photo.sizeBytes)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-3 py-1.5 text-[10px] text-dim">
        <span className="hidden sm:inline">
          {total > 0 ? `${start + 1}–${Math.min(start + items.length, total)} dari ${total}` : 'kosong'} · klik thumbnail untuk
          membuka viewer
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
