export const COMMAND_GROUPS = [
  {
    title: 'GENERAL',
    commands: [
      { usage: '/help', desc: 'Tampilkan seluruh command beserta deskripsinya.', params: '—', example: '/help' },
      { usage: '/clear', desc: 'Membersihkan layar terminal. Foto dan database tidak dihapus.', params: '—', example: '/clear' },
      { usage: '/status', desc: 'Menampilkan status sistem, autentikasi dan storage.', params: '—', example: '/status' },
      { usage: '/about', desc: 'Informasi singkat mengenai GREENVAULT.', params: '—', example: '/about' },
      { usage: '/date', desc: 'Menampilkan tanggal dan waktu saat ini.', params: '—', example: '/date' },
      { usage: '/login', desc: 'Memulai autentikasi Owner.', params: '—', example: '/login' },
      { usage: '/logout', desc: 'Mengakhiri sesi Owner.', params: '—', example: '/logout' },
    ],
  },
  {
    title: 'GALLERY',
    commands: [
      { usage: '/open gallery', desc: 'Membuka galeri foto dengan grid thumbnail.', params: '—', example: '/open gallery' },
      { usage: '/show all photo', desc: 'Menampilkan seluruh foto yang tersimpan.', params: '—', example: '/show all photo' },
      { usage: '/show recent photo', desc: 'Menampilkan foto terbaru.', params: '—', example: '/show recent photo' },
      {
        usage: '/show photo [filename]',
        desc: 'Membuka satu foto di image viewer.',
        params: '[filename] — nama file, wajib',
        example: '/show photo sunset.jpg',
      },
      {
        usage: '/search photo [keyword]',
        desc: 'Mencari foto berdasarkan nama file atau format.',
        params: '[keyword] — kata kunci, wajib',
        example: '/search photo campus',
      },
      { usage: '/close gallery', desc: 'Menutup seluruh panel galeri di terminal.', params: '—', example: '/close gallery' },
    ],
  },
  {
    title: 'UPLOAD',
    commands: [
      { usage: '/upload', desc: 'Mengunggah satu foto dari perangkat.', params: '—', example: '/upload' },
      { usage: '/upload multiple', desc: 'Mengunggah beberapa foto sekaligus.', params: '—', example: '/upload multiple' },
      { usage: '/cancel upload', desc: 'Membatalkan proses upload yang sedang berjalan.', params: '—', example: '/cancel upload' },
    ],
  },
  {
    title: 'VIDEO COMMANDS',
    commands: [
      { usage: '/upload video', desc: 'Mengunggah satu video ke private storage.', params: '— (maks 100 MB)', example: '/upload video' },
      {
        usage: '/upload multiple video',
        desc: 'Mengunggah beberapa video sekaligus, maksimal 100 MB per file.',
        params: '— (maks 100 MB per file)',
        example: '/upload multiple video',
      },
      { usage: '/show all video', desc: 'Menampilkan seluruh video yang tersimpan.', params: '—', example: '/show all video' },
      { usage: '/show recent video', desc: 'Menampilkan video terbaru.', params: '—', example: '/show recent video' },
      {
        usage: '/show video [filename]',
        desc: 'Menampilkan dan membuka video tertentu.',
        params: '[filename] — nama file, wajib',
        example: '/show video clip.mp4',
      },
      {
        usage: '/play video [filename]',
        desc: 'Memutar video dengan video player.',
        params: '[filename] — nama file, wajib',
        example: '/play video clip.mp4',
      },
      {
        usage: '/search video [keyword]',
        desc: 'Mencari video berdasarkan nama file atau format.',
        params: '[keyword] — kata kunci, wajib',
        example: '/search video campus',
      },
      { usage: '/open video gallery', desc: 'Membuka galeri video dengan grid thumbnail.', params: '—', example: '/open video gallery' },
      {
        usage: '/video info [filename]',
        desc: 'Menampilkan metadata lengkap video.',
        params: '[filename] — nama file, wajib',
        example: '/video info clip.mp4',
      },
      {
        usage: '/download video [filename]',
        desc: 'Mengunduh video ke perangkat.',
        params: '[filename] — nama file, wajib',
        example: '/download video clip.mp4',
      },
      {
        usage: '/delete video [filename]',
        desc: 'Menghapus video permanen setelah konfirmasi.',
        params: '[filename] — nama file, wajib',
        example: '/delete video clip.mp4',
      },
      { usage: '/cancel video upload', desc: 'Membatalkan proses upload video yang berjalan.', params: '—', example: '/cancel video upload' },
    ],
  },
  {
    title: 'PHOTO MANAGEMENT',
    commands: [
      {
        usage: '/delete photo [filename]',
        desc: 'Menghapus foto permanen setelah konfirmasi.',
        params: '[filename] — wajib',
        example: '/delete photo sunset.jpg',
      },
      {
        usage: '/rename photo [old_filename] [new_filename]',
        desc: 'Mengganti nama file foto.',
        params: '[old_filename] [new_filename] — wajib',
        example: '/rename photo IMG_0001.jpg sunset.jpg',
      },
      {
        usage: '/download photo [filename]',
        desc: 'Mengunduh foto ke perangkat.',
        params: '[filename] — wajib',
        example: '/download photo sunset.jpg',
      },
      {
        usage: '/photo info [filename]',
        desc: 'Menampilkan metadata lengkap foto.',
        params: '[filename] — wajib',
        example: '/photo info sunset.jpg',
      },
      { usage: '/select all photo', desc: 'Memilih seluruh foto untuk operasi massal.', params: '—', example: '/select all photo' },
      {
        usage: '/delete selected photo',
        desc: 'Menghapus seluruh foto terpilih setelah konfirmasi.',
        params: '—',
        example: '/delete selected photo',
      },
    ],
  },
  {
    title: 'ALBUM',
    commands: [
      {
        usage: '/create album [album_name]',
        desc: 'Membuat album baru.',
        params: '[album_name] — wajib',
        example: '/create album memories',
      },
      { usage: '/show all album', desc: 'Menampilkan seluruh album.', params: '—', example: '/show all album' },
      {
        usage: '/open album [album_name]',
        desc: 'Membuka album dan menampilkan isinya.',
        params: '[album_name] — wajib',
        example: '/open album memories',
      },
      {
        usage: '/add photo [filename] to [album_name]',
        desc: 'Menambahkan foto ke album.',
        params: '[filename] [album_name] — wajib',
        example: '/add photo sunset.jpg to memories',
      },
      {
        usage: '/remove photo [filename] from [album_name]',
        desc: 'Mengeluarkan foto dari album tanpa menghapus file utama.',
        params: '[filename] [album_name] — wajib',
        example: '/remove photo sunset.jpg from memories',
      },
      {
        usage: '/delete album [album_name]',
        desc: 'Menghapus album setelah konfirmasi. Foto tetap aman.',
        params: '[album_name] — wajib',
        example: '/delete album memories',
      },
      {
        usage: '/rename album [old_name] [new_name]',
        desc: 'Mengubah nama album.',
        params: '[old_name] [new_name] — wajib',
        example: '/rename album memories archive',
      },
    ],
  },
  {
    title: 'STORAGE',
    commands: [
      { usage: '/storage', desc: 'Ringkasan foto, video dan total penggunaan storage.', params: '—', example: '/storage' },
      {
        usage: '/storage details',
        desc: 'Informasi storage lengkap per format foto dan video.',
        params: '—',
        example: '/storage details',
      },
      { usage: '/storage refresh', desc: 'Memperbarui informasi storage dari server.', params: '—', example: '/storage refresh' },
    ],
  },
];

export function helpLines({ compact = false } = {}) {
  const lines = [
    { tone: 'head', text: '[GREENVAULT COMMAND INTERPRETER]' },
    { tone: 'dim', text: 'Semua command diawali garis miring (/). Tekan Enter untuk menjalankan.' },
    { tone: 'blank', text: '' },
  ];

  for (const group of COMMAND_GROUPS) {
    lines.push({ tone: 'head', text: `[${group.title}]` });
    for (const command of group.commands) {
      lines.push({ tone: 'neon', text: `  ${command.usage}` });
      if (compact) {
        lines.push({ tone: 'dim', text: `    ${command.desc}` });
      } else {
        lines.push({ tone: 'out', text: `    ${command.desc}` });
        lines.push({ tone: 'dim', text: `    params : ${command.params}` });
        lines.push({ tone: 'dim', text: `    usage  : ${command.example}` });
      }
    }
    lines.push({ tone: 'blank', text: '' });
  }

  lines.push({ tone: 'dim', text: 'KEEP IT DARK. KEEP IT GREEN. KEEP IT PRIVATE.' });
  return lines;
}
