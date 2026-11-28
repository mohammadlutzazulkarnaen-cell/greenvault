import { useEffect, useState } from 'react';
import Landing from './landing/Landing.jsx';
import Terminal from './terminal/Terminal.jsx';
import { api } from './lib/api';

export default function App() {
  const [session, setSession] = useState(null);
  const [view, setView] = useState('landing');
  const [initialCommand, setInitialCommand] = useState(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let alive = true;
    api
      .session()
      .then((result) => {
        if (alive && result.authenticated) setSession(result.owner);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setBooting(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (booting) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-void">
        <p className="text-[10px] uppercase tracking-[0.3em] text-dim">
          initializing vault<span className="caret-block ml-2" />
        </p>
      </div>
    );
  }

  if (view === 'terminal') {
    return (
      <Terminal
        session={session}
        onSession={setSession}
        initialCommand={initialCommand}
        onExit={() => {
          setView('landing');
          setInitialCommand(null);
        }}
      />
    );
  }

  return (
    <Landing
      session={session}
      onEnter={(command) => {
        setInitialCommand(command || null);
        setView('terminal');
      }}
    />
  );
}
