export const TONE_CLASS = {
  cmd: 'text-neon',
  head: 'text-neon font-medium',
  neon: 'text-neon/90',
  out: 'text-ink',
  dim: 'text-dim',
  err: 'text-alert',
  blank: 'text-transparent select-none',
};

export function toneClass(tone) {
  return TONE_CLASS[tone] || TONE_CLASS.out;
}
