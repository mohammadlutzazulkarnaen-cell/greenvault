import { api, ApiError } from '../lib/api';
import { formatBytes, formatDate, formatDuration, pad, progressBar } from '../lib/format';
import { helpLines } from './help';

const head = (text) => ({ tone: 'head', text });
const out = (text) => ({ tone: 'out', text });
const dim = (text) => ({ tone: 'dim', text });
const neon = (text) => ({ tone: 'neon', text });
const err = (text) => ({ tone: 'err', text });
const blank = () => ({ tone: 'blank', text: '' });

const AUTH_REQUIRED = [
  err('[ERROR] Unauthorized access.'),
  dim('Semua fitur vault memerlukan autentikasi Owner.'),
  dim('Type /login to authenticate.'),
];

const ERROR_MESSAGES = {
  photo_not_found: ['[ERROR] Photo not found.', 'Type /show all photo untuk melihat daftar file.'],
  video_not_found: ['[ERROR] Video not found.', 'Type /show all video untuk melihat daftar video.'],
  video_missing: ['[ERROR] Video file is missing from storage.', 'Coba /storage details untuk memeriksa kondisi vault.'],
  thumbnail_not_found: ['[ERROR] Thumbnail not available.'],
  file_missing: ['[ERROR] Photo file is missing from storage.', 'Coba /storage details untuk memeriksa kondisi vault.'],
  album_not_found: ['[ERROR] Album not found.', 'Type /show all album untuk melihat daftar album.'],
  unauthorized: ['[ERROR] Unauthorized access.', 'Sesi berakhir. Type /login untuk masuk kembali.'],
  invalid_credentials: ['[ACCESS DENIED]', 'Invalid credentials.'],
  filename_taken: ['[ERROR] Nama file sudah dipakai.', 'Gunakan nama lain.'],
  album_exists: ['[ERROR] Album already exists.', 'Gunakan nama album lain.'],
  missing_filename: ['[ERROR] Missing filename.', 'Usage: /delete photo [filename]'],
  no_files: ['[ERROR] Tidak ada file yang dipilih.'],
  missing_selection: ['[ERROR] Tidak ada foto yang dipilih.', 'Jalankan /select all photo terlebih dahulu.'],
  invalid_form: ['[ERROR] Upload payload tidak valid.'],
};

function fromError(error) {
  if (error instanceof ApiError) {
    const lines = ERROR_MESSAGES[error.code] || ['[ERROR] ' + error.message];
    return lines.map((text, index) => (index === 0 ? err(text) : dim(text)));
  }
  console.error(error);
  return [err('[ERROR] Permintaan gagal diproses.'), dim('Silakan coba lagi.')];
}

async function fetchEveryPhoto(max = 300) {
  const collected = [];
  const pageSize = 60;
  let offset = 0;
  while (collected.length < max) {
    const page = await api.photos({ limit: pageSize, offset, sort: 'recent' });
    collected.push(...page.photos);
    if (page.photos.length < pageSize) break;
    offset += pageSize;
  }
  return collected;
}

async function fetchEveryVideo(max = 120) {
  const collected = [];
  const pageSize = 40;
  let offset = 0;
  while (collected.length < max) {
    const page = await api.videos({ limit: pageSize, offset, sort: 'recent' });
    collected.push(...page.videos);
    if (page.videos.length < pageSize) break;
    offset += pageSize;
  }
  return collected;
}

async function resolveVideo(name) {
  const lookup = await api.videos({ q: name, limit: 40 });
  const target = name.toLowerCase();
  return lookup.videos.find((video) => video.filename.toLowerCase() === target) || null;
}

function videoGalleryBlock(source, initial) {
  return { kind: 'video-gallery', source, initial };
}

async function showVideoGallery(ctx, source, label) {
  const first = await api.videos({ q: source.query, sort: source.sort, limit: source.pageSize, offset: 0 });
  if (!first.total) {
    ctx.print([
      head(label),
      out('Belum ada video di vault.'),
      dim('Type /upload video untuk menambahkan video pertama.'),
    ]);
    return;
  }
  ctx.print([head(label), dim(`${first.total} video ditemukan · ${source.pageSize} per halaman`) ]);
  ctx.openVideoGallery(videoGalleryBlock(source, first));
}

async function openVideoPlayer(ctx, name) {
  const all = await fetchEveryVideo(120);
  const target = name.toLowerCase();
  const index = all.findIndex((video) => video.filename.toLowerCase() === target);
  if (index >= 0) {
    ctx.openVideoViewer(all, index);
    return all[index];
  }
  const single = await resolveVideo(name);
  if (single) {
    ctx.openVideoViewer([single], 0);
    return single;
  }
  return null;
}

async function downloadVideoToDevice(video) {
  const link = document.createElement('a');
  link.href = `/api/videos/${encodeURIComponent(video.id)}/download`;
  link.rel = 'noopener';
  link.download = video.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function videoInfoLines(videoId) {
  const data = await api.video(videoId);
  const video = data.video;
  return [
    head('[VIDEO INFORMATION]'),
    blank(),
    out(`Video ID     : ${video.id}`),
    out(`File         : ${video.filename}`),
    out(`Format       : ${video.format.toUpperCase()} (${video.mimeType})`),
    out(`Size         : ${formatBytes(video.sizeBytes)} (${video.sizeBytes} bytes)`),
    out(`Duration     : ${video.durationMs ? formatDuration(video.durationMs) : 'unknown'}`),
    out(`Resolution   : ${video.width && video.height ? `${video.width} × ${video.height}` : 'unknown'}`),
    out(`Uploaded     : ${formatDate(video.createdAt)}`),
    out(`Thumbnail    : ${video.hasThumbnail ? 'stored in private bucket' : 'not available'}`),
    out(`Storage      : ${video.storageLocation}`),
    out(`Checksum     : ${video.checksum ? video.checksum.slice(0, 32) + '…' : '—'}`),
  ];
}

async function resolvePhoto(name) {
  const lookup = await api.photos({ q: name, limit: 60 });
  const target = name.toLowerCase();
  return lookup.photos.find((photo) => photo.filename.toLowerCase() === target) || null;
}

function galleryBlock(source, initial) {
  return { kind: 'gallery', source, initial };
}

async function showGallery(ctx, source, label) {
  if (source.kind === 'album') {
    const data = await api.album(source.albumId);
    if (!data.photos.length) {
      ctx.print([
        head(`[ALBUM] ${data.album.name}`),
        out('Album ini masih kosong.'),
        dim(`Tambahkan foto: /add photo [filename] to album ${data.album.name}`),
      ]);
      return;
    }
    ctx.print([
      head(`[ALBUM] ${data.album.name}`),
      dim(
        `${data.photos.length} foto · dibuat ${formatDate(data.album.createdAt)}${data.album.description ? ` · ${data.album.description}` : ''}`,
      ),
    ]);
    ctx.openGallery(galleryBlock(source, { photos: data.photos, total: data.photos.length }));
    return;
  }

  const first = await api.photos({ q: source.query, sort: source.sort, limit: source.pageSize, offset: 0 });
  if (!first.total) {
    ctx.print([head(label), out('Vault masih kosong.'), dim('Type /upload untuk menambahkan foto pertama.')]);
    return;
  }
  ctx.print([head(label), dim(`${first.total} foto ditemukan · grid menampilkan ${source.pageSize} per halaman`)]);
  ctx.openGallery(galleryBlock(source, first));
}

async function openPhotoViewer(ctx, name) {
  const all = await fetchEveryPhoto(240);
  const target = name.toLowerCase();
  const index = all.findIndex((photo) => photo.filename.toLowerCase() === target);
  if (index >= 0) {
    ctx.openViewer(all, index);
    return true;
  }
  const single = await resolvePhoto(name);
  if (single) {
    ctx.openViewer([single], 0);
    return true;
  }
  return false;
}

async function downloadToDevice(photo) {
  const link = document.createElement('a');
  link.href = `/api/photos/${encodeURIComponent(photo.id)}/download`;
  link.rel = 'noopener';
  link.download = photo.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function photoInfoLines(photoId) {
  const data = await api.photo(photoId);
  const photo = data.photo;
  const albums = data.albums.length ? data.albums.map((album) => album.name).join(', ') : '—';
  return [
    head('[PHOTO INFORMATION]'),
    blank(),
    out(`ID           : ${photo.id}`),
    out(`File         : ${photo.filename}`),
    out(`Format       : ${photo.format.toUpperCase()} (${photo.mimeType})`),
    out(`Size         : ${formatBytes(photo.sizeBytes)} (${photo.sizeBytes} bytes)`),
    out(`Dimensions   : ${photo.width && photo.height ? `${photo.width} × ${photo.height}` : 'unknown'}`),
    out(`Uploaded     : ${formatDate(photo.createdAt)}`),
    out(`Album(s)     : ${albums}`),
    out(`Storage      : ${photo.storageLocation}`),
    out(`Checksum     : ${photo.checksum ? photo.checksum.slice(0, 32) + '…' : '—'}`),
  ];
}

function storageLines(storage, detailed = false) {
  const lines = [
    head('[STORAGE INFORMATION]'),
    blank(),
    out(`Total Photos  : ${storage.totalPhotos}`),
    out(`Total Videos  : ${storage.totalVideos}`),
    out(`Total Albums  : ${storage.totalAlbums}`),
    out(`Photo Storage : ${storage.photoStorage}`),
    out(`Video Storage : ${storage.videoStorage}`),
    out(`Total Used    : ${storage.used}`),
    out(`Available     : ${storage.available}`),
    out(`Capacity     : ${storage.quota}`),
    out(`Usage        : ${progressBar(storage.percent / 100)}`),
  ];

  if (detailed) {
    lines.push(blank());
    lines.push(head('[BY FORMAT]'));
    if (storage.formats.length) {
      storage.formats.forEach((entry) => {
        lines.push(out(`  ${pad(entry.format.toUpperCase(), 6)}${pad(entry.count, 5)}file ${pad(entry.size, 12)}`));
      });
    } else {
      lines.push(dim('  Belum ada file tersimpan.'));
    }
    lines.push(blank());
    lines.push(head('[VIDEO FORMATS]'));
    if (storage.videoFormats?.length) {
      storage.videoFormats.forEach((entry) => {
        lines.push(out(`  ${pad(entry.format.toUpperCase(), 6)}${pad(entry.count, 5)}file ${pad(entry.size, 12)}`));
      });
    } else {
      lines.push(dim('  Belum ada video tersimpan.'));
    }
    lines.push(blank());
    lines.push(head('[VAULT DETAILS]'));
    lines.push(out(`Largest photo: ${storage.largest ? `${storage.largest.filename} (${storage.largest.size})` : '—'}`));
    lines.push(out(`Largest video: ${storage.largestVideo ? `${storage.largestVideo.filename} (${storage.largestVideo.size})` : '—'}`));
    lines.push(out(`Latest photo : ${storage.latest ? `${storage.latest.filename} · ${formatDate(storage.latest.createdAt)}` : '—'}`));
    lines.push(out(`Latest video : ${storage.latestVideo ? `${storage.latestVideo.filename} · ${formatDate(storage.latestVideo.createdAt)}` : '—'}`));
    lines.push(out(`Empty albums : ${storage.emptyAlbums}`));
    lines.push(out(`Database     : ${storage.backend.database}`));
    lines.push(out(`Media bucket : ${storage.backend.media}`));
    lines.push(out(`Access model : ${storage.backend.access}`));
    lines.push(out(`Checked at   : ${formatDate(storage.checkedAt)}`));
  }

  lines.push(blank());
  lines.push(neon(`[STATUS] Storage ${storage.status === 'OPERATIONAL' ? 'operational.' : storage.status.toLowerCase() + ' — periksa kapasitas.'}`));
  return lines;
}

function albumTable(albums) {
  const lines = [head(`[ALBUM REGISTRY] ${albums.length} album`), blank()];
  if (!albums.length) {
    lines.push(out('Belum ada album.'));
    lines.push(dim('Buat album pertama: /create album memories'));
    return lines;
  }
  lines.push(dim(`  ${pad('NAME', 22)}${pad('PHOTOS', 8)}${pad('CREATED', 20)}COVER`));
  albums.forEach((album) => {
    lines.push(
      out(
        `  ${pad(album.name.slice(0, 20), 22)}${pad(album.photoCount, 8)}${pad(formatDate(album.createdAt).slice(0, 18), 20)}${album.coverPhotoName || '—'}`,
      ),
    );
  });
  return lines;
}

async function resolveAlbum(name) {
  return api.album(name);
}

const RULES = [
  {
    re: /^help$/i,
    run: (match, ctx) => ctx.print(helpLines()),
  },
  {
    re: /^clear$/i,
    run: (match, ctx) => ctx.clear(),
  },
  {
    re: /^status$/i,
    run: async (match, ctx) => {
      const status = await api.status();
      const lines = [
        head('[GREENVAULT SYSTEM]'),
        blank(),
        out(`System Status  : ${status.online ? 'ONLINE' : 'OFFLINE'}`),
        out(`Authentication : ${status.authenticated ? 'VERIFIED' : 'UNVERIFIED'}`),
        out(`Access Level   : ${status.accessLevel}`),
        out(`Version        : GREENVAULT v${status.version}`),
      ];
      if (status.authenticated) {
        const { storage } = await api.storage();
        lines.push(out(`Storage Status : ${storage.status} · ${storage.percent.toFixed(1)}% dari ${storage.quota}`));
        lines.push(out(`Photos         : ${storage.totalPhotos} file dalam ${storage.totalAlbums} album`));
        lines.push(out(`Videos         : ${storage.totalVideos} file · ${storage.videoStorage}`));
      }
      lines.push(blank());
      lines.push(dim(`Checked at ${formatDate(status.checkedAt)}`));
      ctx.print(lines);
    },
  },
  {
    re: /^about$/i,
    run: (match, ctx) =>
      ctx.print([
        head('[ABOUT GREENVAULT]'),
        blank(),
        out('GREENVAULT — Your Private Digital Archive.'),
        out('Personal photo storage berbasis terminal untuk satu Owner.'),
        blank(),
        out('Seluruh akses dikendalikan melalui command interpreter.'),
        out('Tidak ada dashboard, tidak ada menu, tidak ada akses publik.'),
        blank(),
        dim('Stack : React · Vite · Tailwind · Cloudflare Workers · D1 · R2'),
        dim('Auth  : PBKDF2 owner session · HttpOnly cookie'),
        blank(),
        neon('KEEP IT DARK. KEEP IT GREEN. KEEP IT PRIVATE.'),
      ]),
  },
  {
    re: /^date$/i,
    run: (match, ctx) => {
      const now = new Date();
      ctx.print([
        out(now.toLocaleString('id-ID', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })),
        dim(`ISO 8601 : ${now.toISOString()}`),
        dim(`Timezone : ${Intl.DateTimeFormat().resolvedOptions().timeZone}`),
      ]);
    },
  },
  {
    re: /^login$/i,
    run: (match, ctx) => {
      if (ctx.session) {
        ctx.print([head('[ACCESS GRANTED]'), out('Welcome back, Owner.'), dim('Sesi Owner masih aktif.')]);
        return;
      }
      ctx.startLogin();
    },
  },
  {
    re: /^logout$/i,
    run: async (match, ctx) => {
      if (!ctx.session) throw new ApiError('Unauthorized access.', 401, 'unauthorized');
      await api.logout();
      ctx.setSession(null);
      ctx.setSelected([]);
      ctx.print([
        head('[SESSION TERMINATED]'),
        out('Sesi Owner telah diakhiri.'),
        dim('Mengalihkan ke landing page...'),
      ]);
      ctx.exitAfter(1600);
    },
  },
  {
    re: /^open\s+gallery$/i,
    auth: true,
    run: async (match, ctx) =>
      showGallery(ctx, { kind: 'photos', title: 'GALLERY', sort: 'recent', pageSize: 8 }, '[GALLERY] Membuka galeri foto...'),
  },
  {
    re: /^close\s+gallery$/i,
    auth: true,
    run: (match, ctx) => {
      const closed = ctx.closeGalleries();
      ctx.print([head('[GALLERY] Closed.'), dim(`${closed} panel galeri ditutup. Output tidak dihapus dari database.`)]);
    },
  },
  {
    re: /^upload\s+multiple\s+videos?$/i,
    auth: true,
    run: (match, ctx) => {
      ctx.print([
        head('[VIDEO UPLOAD SYSTEM]'),
        out('Select the videos you want to upload.'),
        dim('Maksimal 100 MB per file · MP4, MOV, WEBM, MKV'),
      ]);
      ctx.startVideoUpload(true);
    },
  },
  {
    re: /^upload\s+videos?$/i,
    auth: true,
    run: (match, ctx) => {
      ctx.print([
        head('[VIDEO UPLOAD SYSTEM]'),
        out('Select the video you want to upload.'),
        dim('Maksimal 100 MB per file · MP4, MOV, WEBM, MKV'),
      ]);
      ctx.startVideoUpload(false);
    },
  },
  {
    re: /^cancel\s+video\s+upload$/i,
    auth: true,
    run: (match, ctx) => {
      const cancelled = ctx.cancelVideoUpload();
      if (!cancelled) {
        ctx.print([dim('[VIDEO UPLOAD] Tidak ada proses upload video yang berjalan.')]);
        return;
      }
      ctx.print([head('[VIDEO UPLOAD] Cancelled.'), out('Tidak ada video yang disimpan.')]);
    },
  },
  {
    re: /^open\s+video\s+gallery$/i,
    auth: true,
    run: async (match, ctx) =>
      showVideoGallery(
        ctx,
        { title: 'ALL VIDEOS', sort: 'recent', pageSize: 9 },
        '[VIDEO GALLERY] Membuka galeri video...',
      ),
  },
  {
    re: /^show\s+all\s+videos?$/i,
    auth: true,
    run: async (match, ctx) =>
      showVideoGallery(ctx, { title: 'ALL VIDEOS', sort: 'recent', pageSize: 9 }, '[VIDEO GALLERY] Semua video'),
  },
  {
    re: /^show\s+recent\s+videos?$/i,
    auth: true,
    run: async (match, ctx) =>
      showVideoGallery(ctx, { title: 'RECENT VIDEOS', sort: 'recent', pageSize: 6 }, '[VIDEO GALLERY] Video terbaru'),
  },
  {
    re: /^show\s+video\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const video = await openVideoPlayer(ctx, name);
      if (!video) {
        ctx.print([
          err('[ERROR] Video not found.'),
          dim(`Tidak ada video bernama "${name}".`),
          dim('Type /show all video to list videos.'),
        ]);
        return;
      }
      ctx.print([
        head('[VIDEO] File opened.'),
        out(`File     : ${video.filename}`),
        out(`Size     : ${formatBytes(video.sizeBytes)}`),
        out(`Duration : ${video.durationMs ? formatDuration(video.durationMs) : 'unknown'}`),
        dim('Kontrol: play, volume, progress bar, fullscreen, download, delete.'),
      ]);
    },
  },
  {
    re: /^play\s+video\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const video = await openVideoPlayer(ctx, name);
      if (!video) {
        ctx.print([err('[ERROR] Video not found.'), dim(`Tidak ada video bernama "${name}".`)]);
        return;
      }
      ctx.print([
        head('[VIDEO PLAYER]'),
        out(`Playing: ${video.filename}`),
        dim('Streaming dari private bucket melalui owner session.'),
      ]);
    },
  },
  {
    re: /^search\s+video\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const keyword = match[1].trim().replace(/^["']|["']$/g, '');
      const result = await api.videos({ q: keyword, limit: 9, offset: 0, sort: 'recent' });
      if (!result.total) {
        ctx.print([
          head(`[SEARCH] "${keyword}"`),
          out('Tidak ada video yang cocok.'),
          dim('Coba kata kunci lain atau /show all video.'),
        ]);
        return;
      }
      ctx.print([head(`[SEARCH] "${keyword}"`), dim(`${result.total} video cocok dengan pencarian`)]);
      ctx.openVideoGallery(
        videoGalleryBlock(
          { title: `SEARCH · ${keyword}`, query: keyword, sort: 'recent', pageSize: 9 },
          result,
        ),
      );
    },
  },
  {
    re: /^video\s+info\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const video = await resolveVideo(name);
      if (!video) {
        ctx.print([err('[ERROR] Video not found.'), dim(`Tidak ada video bernama "${name}".`)]);
        return;
      }
      ctx.print(await videoInfoLines(video.id));
    },
  },
  {
    re: /^download\s+video\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const video = await resolveVideo(name);
      if (!video) {
        ctx.print([err('[ERROR] Video not found.'), dim(`Tidak ada video bernama "${name}".`)]);
        return;
      }
      await downloadVideoToDevice(video);
      ctx.print([
        head('[DOWNLOAD]'),
        out(`File: ${video.filename}`),
        out(`Size: ${formatBytes(video.sizeBytes)}`),
        dim('Transfer dimulai melalui signed owner session.'),
      ]);
    },
  },
  {
    re: /^delete\s+video\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const video = await resolveVideo(name);
      if (!video) {
        ctx.print([err('[ERROR] Video not found.'), dim(`Tidak ada video bernama "${name}".`)]);
        return;
      }
      const confirmed = await ctx.askConfirm(
        `Hapus video "${video.filename}" secara permanen?`,
        'File video dan thumbnail dihapus dari private storage. Tindakan ini tidak bisa dibatalkan.',
      );
      if (!confirmed) {
        ctx.print([dim('[CANCELLED] Tidak ada perubahan.')]);
        return;
      }
      await api.deleteVideo(video.id);
      ctx.print([
        head('[DELETED]'),
        out(`File: ${video.filename}`),
        out('Status: Removed from vault.'),
        dim('Jalankan /storage untuk memperbarui informasi kapasitas.'),
      ]);
    },
  },
  {
    re: /^show\s+all\s+photos?$/i,
    auth: true,
    run: async (match, ctx) =>
      showGallery(ctx, { kind: 'photos', title: 'ALL PHOTOS', sort: 'recent', pageSize: 8 }, '[GALLERY] Semua foto'),
  },
  {
    re: /^show\s+recent\s+photos?$/i,
    auth: true,
    run: async (match, ctx) =>
      showGallery(ctx, { kind: 'photos', title: 'RECENT PHOTOS', sort: 'recent', pageSize: 6 }, '[GALLERY] Foto terbaru'),
  },
  {
    re: /^show\s+photo\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const opened = await openPhotoViewer(ctx, name);
      if (!opened) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${name}".`), dim('Type /show all photo to list files.')]);
        return;
      }
      ctx.print([head('[VIEWER] Photo opened.'), dim(`File: ${name}`)]);
    },
  },
  {
    re: /^search\s+photo\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const keyword = match[1].trim().replace(/^["']|["']$/g, '');
      const result = await api.photos({ q: keyword, limit: 8, offset: 0, sort: 'recent' });
      if (!result.total) {
        ctx.print([head(`[SEARCH] "${keyword}"`), out('Tidak ada foto yang cocok.'), dim('Coba kata kunci lain atau /show all photo.')]);
        return;
      }
      ctx.print([head(`[SEARCH] "${keyword}"`), dim(`${result.total} foto cocok dengan pencarian`)]);
      ctx.openGallery(
        galleryBlock({ kind: 'photos', title: `SEARCH · ${keyword}`, query: keyword, sort: 'recent', pageSize: 8 }, result),
      );
    },
  },
  {
    re: /^upload\s+multiple$/i,
    auth: true,
    run: (match, ctx) => {
      ctx.print([head('[UPLOAD SYSTEM]'), out('Select the photos you want to upload.'), dim('Maksimal 25 MB per file · JPG, PNG, WEBP, GIF, HEIC')]);
      ctx.startUpload(true);
    },
  },
  {
    re: /^upload$/i,
    auth: true,
    run: (match, ctx) => {
      ctx.print([head('[UPLOAD SYSTEM]'), out('Select the photo you want to upload.'), dim('Maksimal 25 MB per file · JPG, PNG, WEBP, GIF, HEIC')]);
      ctx.startUpload(false);
    },
  },
  {
    re: /^cancel\s+upload$/i,
    auth: true,
    run: (match, ctx) => {
      const cancelled = ctx.cancelUpload();
      if (!cancelled) {
        ctx.print([dim('[UPLOAD] Tidak ada proses upload yang berjalan.')]);
        return;
      }
      ctx.print([head('[UPLOAD] Cancelled.'), out('Tidak ada file yang disimpan.')]);
    },
  },
  {
    re: /^delete\s+photo\s+(?!selected\b)(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const photo = await resolvePhoto(name);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${name}".`)]);
        return;
      }
      const confirmed = await ctx.askConfirm(
        `Hapus "${photo.filename}" secara permanen?`,
        'File akan dihapus dari vault dan cloud storage. Tindakan ini tidak bisa dibatalkan.',
      );
      if (!confirmed) {
        ctx.print([dim('[CANCELLED] Tidak ada perubahan.')]);
        return;
      }
      await api.deletePhoto(photo.id);
      ctx.setSelected((previous) => previous.filter((id) => id !== photo.id));
      ctx.print([
        head('[DELETED]'),
        out(`File: ${photo.filename}`),
        out('Status: Removed from vault.'),
        dim('Jalankan /storage untuk memperbarui informasi kapasitas.'),
      ]);
    },
  },
  {
    re: /^rename\s+photo\s+(.+)$/i,
    auth: true,
    run: async (match, ctx, bare) => {
      const payload = bare.replace(/^rename\s+photo\s+/i, '').trim();
      const split = payload.split(/\s+to\s+/i);
      let oldName;
      let newName;
      if (split.length === 2) {
        oldName = split[0].trim();
        newName = split[1].trim();
      } else {
        const tokens = payload.split(/\s+/);
        newName = tokens.pop();
        oldName = tokens.join(' ');
      }
      if (!oldName || !newName) {
        ctx.print([err('[ERROR] Missing filename.'), dim('Usage: /rename photo [old_filename] [new_filename]')]);
        return;
      }
      const photo = await resolvePhoto(oldName);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${oldName}".`)]);
        return;
      }
      const result = await api.renamePhoto(photo.id, newName);
      ctx.print([
        head('[RENAMED]'),
        out(`Old name: ${photo.filename}`),
        out(`New name: ${result.photo.filename}`),
        dim('Metadata diperbarui di database.'),
      ]);
    },
  },
  {
    re: /^download\s+photo\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const photo = await resolvePhoto(name);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${name}".`)]);
        return;
      }
      await downloadToDevice(photo);
      ctx.print([
        head('[DOWNLOAD]'),
        out(`File: ${photo.filename}`),
        out(`Size: ${formatBytes(photo.sizeBytes)}`),
        dim('Transfer dimulai melalui signed owner session.'),
      ]);
    },
  },
  {
    re: /^photo\s+info\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const photo = await resolvePhoto(name);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${name}".`)]);
        return;
      }
      ctx.print(await photoInfoLines(photo.id));
    },
  },
  {
    re: /^select\s+all\s+photos?$/i,
    auth: true,
    run: async (match, ctx) => {
      const photos = await fetchEveryPhoto(300);
      if (!photos.length) {
        ctx.print([out('[SELECT] Vault masih kosong.'), dim('Type /upload untuk menambahkan foto.')]);
        return;
      }
      ctx.setSelected(photos.map((photo) => photo.id));
      ctx.print([
        head('[SELECTED]'),
        out(`${photos.length} foto dipilih.`),
        dim('Hapus semuanya dengan /delete selected photo.'),
      ]);
    },
  },
  {
    re: /^delete\s+selected\s+photos?$/i,
    auth: true,
    run: async (match, ctx) => {
      if (!ctx.selected.length) {
        ctx.print([err('[ERROR] Tidak ada foto yang dipilih.'), dim('Jalankan /select all photo terlebih dahulu.')]);
        return;
      }
      const confirmed = await ctx.askConfirm(
        `Hapus ${ctx.selected.length} foto terpilih?`,
        'Seluruh file terpilih akan dihapus permanen dari vault dan cloud storage.',
      );
      if (!confirmed) {
        ctx.print([dim('[CANCELLED] Tidak ada perubahan.')]);
        return;
      }
      const result = await api.deletePhotos(ctx.selected);
      ctx.setSelected([]);
      ctx.print([
        head('[DELETED]'),
        out(`${result.removed} foto dihapus dari vault.`),
        dim('Jalankan /storage untuk memperbarui informasi kapasitas.'),
      ]);
    },
  },
  {
    re: /^create\s+album\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const result = await api.createAlbum(name);
      ctx.print([
        head('[ALBUM CREATED]'),
        out(`Name    : ${result.album.name}`),
        out(`ID      : ${result.album.id}`),
        out(`Created : ${formatDate(result.album.createdAt)}`),
        dim(`Tambahkan foto: /add photo [filename] to album ${result.album.name}`),
      ]);
    },
  },
  {
    re: /^show\s+all\s+albums?$/i,
    auth: true,
    run: async (match, ctx) => {
      const { albums } = await api.albums();
      ctx.print(albumTable(albums));
    },
  },
  {
    re: /^open\s+album\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const data = await resolveAlbum(name);
      if (!data.album) {
        ctx.print([err('[ERROR] Album not found.')]);
        return;
      }
      await showGallery(ctx, { kind: 'album', albumId: data.album.id, title: `ALBUM · ${data.album.name}`, pageSize: 8 }, '');
    },
  },
  {
    re: /^add\s+photo\s+(.+?)\s+to\s+(?:album\s+)?(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const filename = match[1].trim();
      const albumName = match[2].trim();
      const photo = await resolvePhoto(filename);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${filename}".`)]);
        return;
      }
      const data = await resolveAlbum(albumName);
      if (!data.album) {
        ctx.print([err('[ERROR] Album not found.'), dim(`Tidak ada album bernama "${albumName}".`)]);
        return;
      }
      const result = await api.addToAlbum(data.album.id, photo.id);
      ctx.print([
        head(result.added ? '[ALBUM UPDATED]' : '[ALBUM] Sudah ada di album'),
        out(`Photo : ${photo.filename}`),
        out(`Album : ${data.album.name}`),
        dim(`Total foto album: ${data.album.photoCount + (result.added ? 1 : 0)}`),
      ]);
    },
  },
  {
    re: /^remove\s+photo\s+(.+?)\s+from\s+(?:album\s+)?(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const filename = match[1].trim();
      const albumName = match[2].trim();
      const photo = await resolvePhoto(filename);
      if (!photo) {
        ctx.print([err('[ERROR] Photo not found.'), dim(`Tidak ada file bernama "${filename}".`)]);
        return;
      }
      const data = await resolveAlbum(albumName);
      if (!data.album) {
        ctx.print([err('[ERROR] Album not found.'), dim(`Tidak ada album bernama "${albumName}".`)]);
        return;
      }
      await api.removeFromAlbum(data.album.id, photo.id);
      ctx.print([
        head('[ALBUM UPDATED]'),
        out(`Photo : ${photo.filename}`),
        out(`Album : ${data.album.name}`),
        dim('File utama tidak dihapus dari vault.'),
      ]);
    },
  },
  {
    re: /^delete\s+album\s+(.+)$/i,
    auth: true,
    run: async (match, ctx) => {
      const name = match[1].trim();
      const data = await resolveAlbum(name);
      if (!data.album) {
        ctx.print([err('[ERROR] Album not found.'), dim(`Tidak ada album bernama "${name}".`)]);
        return;
      }
      const confirmed = await ctx.askConfirm(
        `Hapus album "${data.album.name}"?`,
        'Album dan relasinya dihapus. Foto tetap tersimpan di vault.',
      );
      if (!confirmed) {
        ctx.print([dim('[CANCELLED] Tidak ada perubahan.')]);
        return;
      }
      await api.deleteAlbum(data.album.id);
      ctx.print([head('[ALBUM DELETED]'), out(`Name : ${data.album.name}`), dim('Foto di dalamnya tetap aman di vault.')]);
    },
  },
  {
    re: /^rename\s+album\s+(.+)$/i,
    auth: true,
    run: async (match, ctx, bare) => {
      const payload = bare.replace(/^rename\s+album\s+/i, '').trim();
      const split = payload.split(/\s+to\s+/i);
      let oldName;
      let newName;
      if (split.length === 2) {
        oldName = split[0].trim();
        newName = split[1].trim();
      } else {
        const tokens = payload.split(/\s+/);
        newName = tokens.pop();
        oldName = tokens.join(' ');
      }
      if (!oldName || !newName) {
        ctx.print([err('[ERROR] Missing album name.'), dim('Usage: /rename album [old_name] [new_name]')]);
        return;
      }
      const data = await resolveAlbum(oldName);
      if (!data.album) {
        ctx.print([err('[ERROR] Album not found.'), dim(`Tidak ada album bernama "${oldName}".`)]);
        return;
      }
      const result = await api.renameAlbum(data.album.id, newName);
      ctx.print([
        head('[ALBUM RENAMED]'),
        out(`Old name : ${data.album.name}`),
        out(`New name : ${result.album.name}`),
        dim('Seluruh relasi foto tetap utuh.'),
      ]);
    },
  },
  {
    re: /^storage\s+refresh$/i,
    auth: true,
    run: async (match, ctx) => {
      const { storage } = await api.storage();
      ctx.print([
        head('[STORAGE] Cache refreshed.'),
        out(`Total Photos  : ${storage.totalPhotos}`),
        out(`Total Videos  : ${storage.totalVideos}`),
        out(`Total Albums  : ${storage.totalAlbums}`),
        out(`Photo Storage : ${storage.photoStorage}`),
        out(`Video Storage : ${storage.videoStorage}`),
        out(`Total Used    : ${storage.used}`),
        out(`Available     : ${storage.available}`),
        neon(`[STATUS] Storage ${storage.status.toLowerCase()}.`),
      ]);
    },
  },
  {
    re: /^storage\s+details$/i,
    auth: true,
    run: async (match, ctx) => {
      const { storage } = await api.storage(true);
      ctx.print(storageLines(storage, true));
    },
  },
  {
    re: /^storage$/i,
    auth: true,
    run: async (match, ctx) => {
      const { storage } = await api.storage();
      ctx.print(storageLines(storage, false));
    },
  },
];

const MISUSE = [
  { re: /^delete\s+photo$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /delete photo [filename]' },
  { re: /^show\s+photo$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /show photo [filename]' },
  { re: /^search\s+photo$/i, message: '[ERROR] Missing keyword.', usage: 'Usage: /search photo [keyword]' },
  { re: /^rename\s+photo$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /rename photo [old_filename] [new_filename]' },
  { re: /^download\s+photo$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /download photo [filename]' },
  { re: /^photo\s+info$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /photo info [filename]' },
  { re: /^create\s+album$/i, message: '[ERROR] Missing album name.', usage: 'Usage: /create album [album_name]' },
  { re: /^open\s+album$/i, message: '[ERROR] Missing album name.', usage: 'Usage: /open album [album_name]' },
  { re: /^delete\s+album$/i, message: '[ERROR] Missing album name.', usage: 'Usage: /delete album [album_name]' },
  { re: /^rename\s+album$/i, message: '[ERROR] Missing album name.', usage: 'Usage: /rename album [old_name] [new_name]' },
  { re: /^add\s+photo$/i, message: '[ERROR] Missing filename or album.', usage: 'Usage: /add photo [filename] to [album_name]' },
  { re: /^show\s+video$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /show video [filename]' },
  { re: /^play\s+video$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /play video [filename]' },
  { re: /^search\s+video$/i, message: '[ERROR] Missing keyword.', usage: 'Usage: /search video [keyword]' },
  { re: /^video\s+info$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /video info [filename]' },
  { re: /^download\s+video$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /download video [filename]' },
  { re: /^delete\s+video$/i, message: '[ERROR] Missing filename.', usage: 'Usage: /delete video [filename]' },
  { re: /^remove\s+photo$/i, message: '[ERROR] Missing filename or album.', usage: 'Usage: /remove photo [filename] from [album_name]' },
];

export async function executeCommand(raw, ctx) {
  const trimmed = raw.trim();
  const bare = trimmed.startsWith('/') ? trimmed.slice(1).trim() : trimmed;

  if (!bare) {
    ctx.print([err('[ERROR] Unknown command.'), dim('Type /help to see available commands.')]);
    return;
  }

  for (const rule of RULES) {
    const match = bare.match(rule.re);
    if (!match) continue;
    if (rule.auth && !ctx.session) {
      ctx.print(AUTH_REQUIRED);
      return;
    }
    try {
      await rule.run(match, ctx, bare);
    } catch (error) {
      ctx.print(fromError(error));
    }
    return;
  }

  const misuse = MISUSE.find((entry) => entry.re.test(bare));
  if (misuse) {
    ctx.print([err(misuse.message), dim(misuse.usage)]);
    return;
  }

  ctx.print([err('[ERROR] Unknown command.'), dim('Type /help to see available commands.')]);
}
