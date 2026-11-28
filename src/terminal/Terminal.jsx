import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { toneClass } from '../lib/tone';
import { executeCommand } from './commands';
import smileArt from '../assets/smile.webp';
import Gallery from './Gallery';
import PhotoViewer from './PhotoViewer';
import UploadBlock from './UploadBlock';
import VideoGallery from './VideoGallery';
import VideoUploadBlock from './VideoUploadBlock';
import VideoViewer from './VideoViewer';

const PROMPT = 'root@greenvault:~$';
const AUTH_PROMPT = {
  command: PROMPT,
  email: 'email:',
  password: 'password:',
  confirm: '[y/n]:',
};

export default function Terminal({ session, onSession, onExit, initialCommand }) {
  const [blocks, setBlocks] = useState([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('command');
  const [focused, setFocused] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [selected, setSelected] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [videoViewer, setVideoViewer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);

  const seq = useRef(0);
  const blocksRef = useRef([]);
  const confirmRef = useRef(null);
  const sessionRef = useRef(session);
  const selectedRef = useRef(selected);
  const pendingEmailRef = useRef('');
  const uploadsRef = useRef(new Map());
  const videoUploadsRef = useRef(new Map());
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const bootedRef = useRef(false);
  const flashTimerRef = useRef(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const triggerFlash = useCallback(() => {
    setFlash((current) => current + 1);
    window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(0), 1700);
  }, []);

  useEffect(() => () => window.clearTimeout(flashTimerRef.current), []);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [blocks, busy, viewer, videoViewer]);

  const print = useCallback((items) => {
    const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
    if (!list.length) return;
    setBlocks((previous) => {
      const next = [...previous];
      list.forEach((item, index) => {
        const base = typeof item === 'string' ? { tone: 'out', text: item } : item;
        next.push({
          kind: base.kind || 'line',
          delay: Math.min(index * 38, 220),
          ...base,
          id: ++seq.current,
        });
      });
      return next;
    });
  }, []);

  const settleConfirm = useCallback((answer) => {
    const pending = confirmRef.current;
    if (!pending) return;
    confirmRef.current = null;
    setBlocks((previous) => previous.map((block) => (block.id === pending.id ? { ...block, resolved: answer } : block)));
    setMode('command');
    pending.resolve(answer);
  }, []);

  const ctx = useMemo(
    () => ({
      get session() {
        return sessionRef.current;
      },
      get selected() {
        return selectedRef.current;
      },
      print,
      clear: () => setBlocks([]),
      setSession: (owner) => {
        sessionRef.current = owner;
        onSession(owner);
      },
      setSelected: (updater) => {
        setSelected((previous) => {
          const next = typeof updater === 'function' ? updater(previous) : updater;
          selectedRef.current = next;
          return next;
        });
      },
      startLogin: () => {
        print([
          { tone: 'head', text: '[AUTHENTICATION REQUIRED]' },
          { tone: 'dim', text: 'Enter email:' },
        ]);
        pendingEmailRef.current = '';
        setInput('');
        setMode('email');
      },
      askConfirm: (message, detail) =>
        new Promise((resolve) => {
          const id = ++seq.current;
          confirmRef.current = { id, resolve };
          setBlocks((previous) => [...previous, { id, kind: 'confirm', message, detail, resolved: null }]);
          setMode('confirm');
          setInput('');
        }),
      openGallery: (block) => print({ ...block }),
      openViewer: (photos, index) => setViewer({ photos, index }),
      openVideoGallery: (block) => print({ ...block }),
      openVideoViewer: (videos, index) => setVideoViewer({ videos, index }),
      startUpload: (multiple) => {
        const control = { blockId: ++seq.current, cancel: null };
        uploadsRef.current.set(control.blockId, control);
        setBlocks((previous) => [...previous, { id: control.blockId, kind: 'upload', multiple, control }]);
      },
      cancelUpload: () => {
        const controls = [...uploadsRef.current.values()];
        if (!controls.length) return false;
        const ids = new Set(controls.map((control) => control.blockId));
        controls.forEach((control) => control.cancel?.());
        uploadsRef.current.clear();
        setBlocks((previous) => previous.filter((block) => !ids.has(block.id)));
        return true;
      },
      startVideoUpload: (multiple) => {
        const control = { blockId: ++seq.current, cancel: null };
        videoUploadsRef.current.set(control.blockId, control);
        setBlocks((previous) => [...previous, { id: control.blockId, kind: 'video-upload', multiple, control }]);
      },
      cancelVideoUpload: () => {
        const controls = [...videoUploadsRef.current.values()];
        if (!controls.length) return false;
        const ids = new Set(controls.map((control) => control.blockId));
        controls.forEach((control) => control.cancel?.());
        videoUploadsRef.current.clear();
        setBlocks((previous) => previous.filter((block) => !ids.has(block.id)));
        return true;
      },
      closeGalleries: () => {
        const galleries = blocksRef.current.filter(
          (block) => block.kind === 'gallery' || block.kind === 'video-gallery',
        );
        setBlocks((previous) => previous.filter((block) => block.kind !== 'gallery' && block.kind !== 'video-gallery'));
        return galleries.length;
      },
      exitAfter: (delay) => window.setTimeout(onExit, delay),
    }),
    [onExit, onSession, print, settleConfirm],
  );

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    const boot = [
      { tone: 'head', text: 'GREENVAULT v1.0.0 — Your Private Digital Archive.' },
      { tone: 'dim', text: 'root shell initialized · archive mounted at /home/owner' },
    ];
    if (sessionRef.current) {
      boot.push({ tone: 'neon', text: `[AUTH] session verified · ${sessionRef.current.email}` });
      boot.push({ tone: 'dim', text: 'Type /help to list every command.' });
    } else {
      boot.push({ tone: 'dim', text: '[AUTH] no active session — type /login to authenticate' });
      boot.push({ tone: 'dim', text: 'Type /help to list every command.' });
    }
    boot.push({ tone: 'blank', text: '' });
    print(boot);

    if (initialCommand) {
      window.setTimeout(() => executeCommand(initialCommand, ctx), 260);
    }
  }, [ctx, initialCommand, print]);

  async function submitLogin(password) {
    setBusy(true);
    try {
      const result = await api.login(pendingEmailRef.current, password);
      sessionRef.current = result.owner;
      onSession(result.owner);
      print([
        { tone: 'head', text: '[ACCESS GRANTED]' },
        { tone: 'out', text: `Welcome back, ${result.owner.displayName || 'Owner'}.` },
        { tone: 'dim', text: 'secure channel established · owner session stored' },
        { tone: 'blank', text: '' },
        { tone: 'neon', text: '[VAULT] archive mounted · root privileges granted' },
        { tone: 'dim', text: 'Type /help to list commands.' },
        { tone: 'blank', text: '' },
      ]);
    } catch (error) {
      print([
        { tone: 'head', text: '[ACCESS DENIED]' },
        { tone: 'err', text: 'Invalid credentials.' },
        { tone: 'dim', text: 'Periksa email dan password Owner, lalu coba /login lagi.' },
      ]);
    } finally {
      pendingEmailRef.current = '';
      setBusy(false);
      setMode('command');
    }
  }

  function handleSubmit(event) {
    event?.preventDefault();
    const value = input;
    setInput('');
    setHistoryIndex(-1);

    if (mode === 'email') {
      const email = value.trim();
      print({ tone: 'dim', text: `email> ${email || '—'}` });
      if (!email) {
        print({ tone: 'err', text: '[ERROR] Email required.' });
        setMode('command');
        return;
      }
      pendingEmailRef.current = email;
      print({ tone: 'dim', text: 'Enter password:' });
      setMode('password');
      return;
    }

    if (mode === 'password') {
      print({ tone: 'dim', text: `password> ${'•'.repeat(Math.max(value.length, 1))}` });
      submitLogin(value);
      return;
    }

    if (mode === 'confirm') {
      print({ tone: 'dim', text: `[y/n]> ${value.trim() || '—'}` });
      settleConfirm(/^(y|yes|ya)$/i.test(value.trim()));
      return;
    }

    const command = value.trim();
    if (!command) return;
    if (history[history.length - 1] !== command) setHistory((previous) => [...previous, command]);
    print({ tone: 'cmd', text: `${PROMPT} ${command}` });
    setBusy(true);
    executeCommand(command, ctx).finally(() => setBusy(false));
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!history.length) return;
      const nextIndex = Math.min(historyIndex + 1, history.length - 1);
      setHistoryIndex(nextIndex);
      setInput(history[history.length - 1 - nextIndex]);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setInput('');
        return;
      }
      const nextIndex = historyIndex - 1;
      setHistoryIndex(nextIndex);
      setInput(history[history.length - 1 - nextIndex]);
      return;
    }
    if (event.key === 'l' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      setBlocks([]);
      return;
    }
    if (event.key === 'Escape' && (mode === 'email' || mode === 'password' || mode === 'confirm')) {
      event.preventDefault();
      if (mode === 'confirm') settleConfirm(false);
      setMode('command');
      pendingEmailRef.current = '';
      print({ tone: 'dim', text: '[AUTH] Dibatalkan.' });
    }
  }

  function handleVideoDeleted(video) {
    setVideoViewer((current) => {
      if (!current) return current;
      const remaining = current.videos.filter((item) => item.id !== video.id);
      if (!remaining.length) return null;
      return { videos: remaining, index: Math.min(current.index, remaining.length - 1) };
    });
  }

  function handleViewerDeleted(photo) {
    setViewer((current) => {
      if (!current) return current;
      const remaining = current.photos.filter((item) => item.id !== photo.id);
      if (!remaining.length) return null;
      return { photos: remaining, index: Math.min(current.index, remaining.length - 1) };
    });
    setSelected((previous) => previous.filter((id) => id !== photo.id));
  }

  function renderBlock(block) {
    if (block.kind === 'gallery') {
      return (
        <Gallery
          key={block.id}
          block={block}
          selected={selected}
          onOpen={(photos, index) => setViewer({ photos, index })}
          onClose={() => setBlocks((previous) => previous.filter((item) => item.id !== block.id))}
        />
      );
    }

    if (block.kind === 'upload') {
      return (
        <UploadBlock
          key={block.id}
          block={block}
          onLog={print}
          onFlash={triggerFlash}
        />
      );
    }

    if (block.kind === 'video-upload') {
      return <VideoUploadBlock key={block.id} block={block} onLog={print} />;
    }

    if (block.kind === 'video-gallery') {
      return (
        <VideoGallery
          key={block.id}
          block={block}
          onOpen={(videos, index) => setVideoViewer({ videos, index })}
          onClose={() => setBlocks((previous) => previous.filter((item) => item.id !== block.id))}
        />
      );
    }

    if (block.kind === 'confirm') {
      return (
        <div key={block.id} className="my-1 border-l-2 border-neon/60 bg-neon/[0.04] px-3 py-2">
          <p className="text-[12.5px] text-ink">{block.message}</p>
          {block.detail && <p className="mt-0.5 text-[10.5px] leading-relaxed text-dim">{block.detail}</p>}
          {block.resolved == null ? (
            <div className="mt-2 flex gap-2 text-[10px]">
              <button
                type="button"
                onClick={() => settleConfirm(true)}
                className="border border-neon/50 px-2.5 py-1 uppercase tracking-[0.16em] text-neon transition hover:bg-neon hover:text-void"
              >
                Yes (y)
              </button>
              <button
                type="button"
                onClick={() => settleConfirm(false)}
                className="border border-line px-2.5 py-1 uppercase tracking-[0.16em] text-dim transition hover:border-neon/50 hover:text-neon"
              >
                No (n)
              </button>
            </div>
          ) : (
            <p className={`mt-1 text-[10px] uppercase tracking-[0.2em] ${block.resolved ? 'text-neon' : 'text-dim'}`}>
              {block.resolved ? '› confirmed' : '› cancelled'}
            </p>
          )}
        </div>
      );
    }

    return (
      <div
        key={block.id}
        className={`line-in whitespace-pre-wrap break-words text-[12px] leading-relaxed sm:text-[13px] ${toneClass(block.tone)}`}
        style={{ animationDelay: `${block.delay || 0}ms` }}
      >
        {block.text === '' ? '\u00A0' : block.text}
      </div>
    );
  }

  const promptLabel = AUTH_PROMPT[mode] || PROMPT;

  return (
    <div className="terminal-surface relative flex h-[100svh] w-full flex-col overflow-hidden text-ink">
      <div className="crt-lines pointer-events-none absolute inset-0 z-30" />
      <div className="crt-vignette pointer-events-none absolute inset-0 z-20" />

      <header className="relative z-40 flex items-center justify-between gap-3 border-b border-line/70 px-4 py-2 text-[9.5px] uppercase tracking-[0.22em] sm:px-6">
        <span className="text-neon">
          GREENVAULT <span className="text-dim normal-case tracking-normal">v1.0.0</span>
        </span>
        <span className="hidden min-w-0 flex-1 truncate text-center text-dim normal-case tracking-normal sm:block">
          {session ? `${session.email} · /home/owner` : 'unauthenticated shell'}
        </span>
        <span className={session ? 'text-neon' : 'text-dim'}>{session ? '● [ ONLINE ]' : '○ [ LOCKED ]'}</span>
      </header>

      <main
        ref={scrollRef}
        onClick={() => inputRef.current?.focus()}
        className="relative z-10 flex-1 cursor-text overflow-y-auto px-4 py-4 sm:px-6"
      >
        <div className="mx-auto w-full max-w-5xl space-y-0.5">{blocks.map(renderBlock)}</div>
        {busy && <div className="mx-auto mt-1 max-w-5xl text-[11px] text-dim">▍ working...</div>}
      </main>

      <div className="relative z-40 border-t border-line/70 bg-void/70 px-4 py-3 backdrop-blur-sm sm:px-6">
        <form onSubmit={handleSubmit} className="mx-auto flex w-full max-w-5xl items-center gap-2">
          <span className={`shrink-0 text-[12.5px] sm:text-[13.5px] ${mode === 'command' ? 'text-neon' : 'text-mint'}`}>
            {promptLabel}
          </span>
          <input
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink caret-neon outline-none placeholder:text-dim/40 sm:text-[14px]"
            style={{ caretColor: '#39FF14' }}
            placeholder={mode === 'command' ? '/help' : ''}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Terminal command input"
          />
          {!input && !focused && <span className="caret-block" aria-hidden="true" />}
        </form>
        <p className="mx-auto mt-1.5 w-full max-w-5xl text-[9.5px] uppercase tracking-[0.2em] text-dim/70">
          {mode === 'command'
            ? '↑ ↓ history · Tab focus · /help for commands'
            : mode === 'confirm'
              ? 'ketik y atau n untuk melanjutkan'
              : 'tekan Esc untuk membatalkan'}
        </p>
      </div>

      {videoViewer && (
        <VideoViewer
          videos={videoViewer.videos}
          index={videoViewer.index}
          onIndexChange={(index) => setVideoViewer((current) => (current ? { ...current, index } : current))}
          onClose={() => setVideoViewer(null)}
          onDeleted={handleVideoDeleted}
          onLog={print}
        />
      )}

      {viewer && (
        <PhotoViewer
          photos={viewer.photos}
          index={viewer.index}
          onIndexChange={(index) => setViewer((current) => (current ? { ...current, index } : current))}
          onClose={() => setViewer(null)}
          onDeleted={handleViewerDeleted}
          onLog={print}
        />
      )}

      {flash > 0 && (
        <div key={flash} className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center">
          <img
            src={smileArt}
            alt=""
            aria-hidden="true"
            className="flash-veil h-full w-full object-contain"
          />
        </div>
      )}
    </div>
  );
}
