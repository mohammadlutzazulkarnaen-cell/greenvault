import { useEffect, useRef, useState } from 'react';
import hero from '../assets/hero.webp';
import { toneClass } from '../lib/tone';
import { helpLines } from '../terminal/help';

const PROMPT = 'root@greenvault:~$';

const VAULT_COMMANDS = [
  'upload',
  'open gallery',
  'show all photo',
  'show recent photo',
  'show photo',
  'search photo',
  'close gallery',
  'create album',
  'show all album',
  'open album',
  'delete',
  'rename',
  'download',
  'photo info',
  'select',
  'storage',
  'logout',
  'add photo',
  'remove photo',
  'cancel upload',
];

export default function Landing({ session, onEnter }) {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState([]);
  const [focused, setFocused] = useState(false);
  const logRef = useRef(null);

  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [output]);

  function push(lines) {
    setOutput((previous) => [
      ...previous,
      ...lines.map((line, index) => ({ ...line, id: `${Date.now()}-${previous.length + index}` })),
    ]);
  }

  function submit(event) {
    event.preventDefault();
    const raw = input.trim();
    if (!raw) return;
    setInput('');
    push([{ tone: 'cmd', text: `${PROMPT} ${raw}` }]);

    const command = raw.toLowerCase().replace(/\s+/g, ' ');
    const bare = command.startsWith('/') ? command.slice(1) : command;

    if (bare === 'login') {
      push([
        { tone: 'dim', text: '[SYSTEM] Membuka secure channel...' },
        { tone: 'dim', text: '[SYSTEM] Mengalihkan ke terminal utama.' },
      ]);
      window.setTimeout(() => onEnter('/login'), 620);
      return;
    }

    if (bare === 'help') {
      push(helpLines({ compact: true }));
      return;
    }

    if (bare === 'status') {
      push([
        { tone: 'head', text: '[GREENVAULT SYSTEM]' },
        { tone: 'blank', text: '' },
        { tone: 'out', text: 'System Status  : ONLINE' },
        { tone: 'out', text: `Authentication : ${session ? 'VERIFIED' : 'UNVERIFIED'}` },
        { tone: 'out', text: `Access Level   : ${session ? 'OWNER' : 'GUEST'}` },
        { tone: 'out', text: 'Vault Status   : SEALED — /login required' },
      ]);
      return;
    }

    if (bare === 'about') {
      push([
        { tone: 'head', text: '[ABOUT GREENVAULT]' },
        { tone: 'out', text: 'Your Private Digital Archive.' },
        { tone: 'dim', text: 'Foto pada private bucket, metadata pada database.' },
        { tone: 'dim', text: 'Satu Owner. Nol akses publik. Semua lewat terminal.' },
      ]);
      return;
    }

    if (bare === 'date') {
      push([{ tone: 'out', text: new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'medium' }) }]);
      return;
    }

    if (bare === 'clear') {
      setOutput([]);
      return;
    }

    if (VAULT_COMMANDS.some((known) => bare.startsWith(known))) {
      push([
        { tone: 'err', text: '[ERROR] Unauthorized access.' },
        { tone: 'dim', text: 'Semua perintah vault memerlukan sesi Owner.' },
        { tone: 'dim', text: 'Type /login to authenticate.' },
      ]);
      return;
    }

    push([
      { tone: 'err', text: '[ERROR] Unknown command.' },
      { tone: 'dim', text: 'Landing shell menerima /help, /status, /about, /date, /clear, /login.' },
      { tone: 'dim', text: 'Type /help to get started...' },
    ]);
  }

  return (
    <div className="relative flex min-h-[100svh] w-full flex-col overflow-hidden bg-void sm:block">
      {/* artwork — occupies its own panel on phones, full bleed on larger screens */}
      <div className="relative h-[50svh] w-full shrink-0 overflow-hidden sm:absolute sm:inset-0 sm:h-full">
        <img
          src={hero}
          alt="Green ASCII illustration: a light-haired figure with a white bird crossing their face"
          className="h-full w-full object-cover object-[50%_40%] sm:object-[50%_26%]"
        />
        <div className="absolute inset-0 bg-neon/[0.05] mix-blend-color" />
        <div className="absolute inset-0 bg-[radial-gradient(85%_65%_at_52%_38%,transparent_0%,rgba(8,11,8,0.28)_62%,rgba(8,11,8,0.85)_100%)]" />
        <div className="crt-lines pointer-events-none absolute inset-0 opacity-30" />
        <div className="absolute inset-x-0 top-0 h-1/3 bg-[linear-gradient(to_bottom,#080B08_0%,rgba(8,11,8,0.88)_34%,transparent_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[38%] bg-[linear-gradient(to_top,#080B08_0%,rgba(8,11,8,0.6)_45%,transparent_100%)] sm:h-2/5 sm:bg-[linear-gradient(to_top,#080B08_0%,rgba(8,11,8,0.72)_45%,transparent_100%)]" />
        <div className="scan-beam pointer-events-none absolute inset-x-0 top-0 h-48 bg-[linear-gradient(to_bottom,transparent,rgba(57,255,20,0.05),transparent)]" />
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-3/5 bg-[linear-gradient(to_top,#080B08_0%,rgba(8,11,8,0.97)_32%,rgba(8,11,8,0.72)_62%,transparent_100%)] sm:block" />
      <div className="crt-vignette pointer-events-none absolute inset-0 hidden sm:block" />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-5 pt-4 sm:min-h-[100svh] sm:flex-none sm:px-8 sm:py-6 lg:px-12">
        <header className="flex items-center justify-between gap-4 text-[8.5px] uppercase tracking-[0.26em] text-dim sm:text-[9.5px]">
          <span className="truncate">│ personal photo vault — root access only</span>
          <span className={`shrink-0 ${session ? 'text-neon' : 'text-dim'}`}>
            {session ? '● session active' : '○ not authenticated'}
          </span>
        </header>

        <main className="fade-up mt-auto w-full max-w-[600px] pt-5 sm:pb-6 sm:pt-14">
          <h1
            className="glitch neon-glow text-[clamp(2.1rem,8.5vw,4.4rem)] font-bold leading-[0.95] tracking-[0.1em] text-neon"
            data-text="GREENVAULT"
          >
            GREENVAULT
          </h1>

          <p className="mt-3 text-[10px] tracking-[0.06em] text-neon/50 sm:mt-4 sm:text-[11px]">
            Sudah saatnya kamu melakukan ini.
          </p>

          <p className="mt-2.5 text-[13px] text-ink/90 sm:mt-3 sm:text-[15px]">Your Private Digital Archive.</p>
          <p className="mt-1 max-w-[52ch] text-[10px] leading-relaxed text-dim sm:text-[11px]">
            Satu owner. Nol akses publik. Seluruh foto dikelola lewat command interpreter — tanpa dashboard, tanpa menu.
          </p>

          <div className="mt-5 border border-line/80 bg-void/90 backdrop-blur-[2px] sm:mt-7">
            <div className="flex items-center justify-between gap-3 border-b border-line/60 px-3 py-1.5 text-[9px] uppercase tracking-[0.18em] text-dim">
              <span className="truncate">root@greenvault:/home/owner</span>
              <span className={`shrink-0 ${session ? 'text-neon' : 'text-dim'}`}>
                {session ? '● verified' : '○ awaiting credentials'}
              </span>
            </div>

            {output.length > 0 && (
              <div
                ref={logRef}
                className="max-h-[26svh] overflow-y-auto px-3 py-2 text-[10.5px] leading-relaxed sm:text-[11.5px]"
              >
                {output.map((line) => (
                  <div key={line.id} className={`line-in whitespace-pre-wrap break-words ${toneClass(line.tone)}`}>
                    {line.text === '' ? '\u00A0' : line.text}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={submit} className="flex items-center gap-2 px-3 py-2.5">
              <label htmlFor="landing-command" className="shrink-0 text-[11.5px] text-neon sm:text-[13px]">
                {PROMPT}
              </label>
              <input
                id="landing-command"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-dim/40 sm:text-[13.5px]"
                style={{ caretColor: '#39FF14' }}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              {!input && !focused && <span className="caret-block" aria-hidden="true" />}
            </form>

            <div className="border-t border-line/60 px-3 py-1.5 text-[9px] tracking-[0.12em] text-dim/80">
              Type /help to get started...
            </div>
          </div>
        </main>

        <footer className="flex flex-wrap items-end justify-between gap-2 border-t border-line/40 pt-3 text-[8.5px] uppercase tracking-[0.2em] text-dim/70 sm:text-[9px]">
          <span>keep it dark · keep it green · keep it private</span>
          <span className="hidden sm:inline">greenvault v1.0.0 — single owner vault</span>
        </footer>
      </div>
    </div>
  );
}
