import { Link, useNavigate } from 'react-router-dom';

/** Persistent bottom-left Cinema ⇄ Library switch, plus a home control. */
export function ModeSwitch({ mode, className = '' }: { mode: 'cinema' | 'library'; className?: string }) {
  const navigate = useNavigate();
  const dark = mode === 'cinema';
  return (
    <nav
      aria-label="Switch environment"
      className={`fixed bottom-4 left-4 z-30 flex items-center gap-1 rounded-full p-1 shadow-lg backdrop-blur ${
        dark
          ? 'bg-black/60 text-white ring-1 ring-white/15'
          : 'bg-[#3a2414]/90 text-amber-50 ring-1 ring-black/10'
      } ${className}`}
    >
      <Link
        to="/"
        title="Home"
        aria-label="Home"
        className="grid size-9 place-items-center rounded-full hover:bg-white/15"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" />
        </svg>
      </Link>
      {(['cinema', 'library'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => mode !== m && navigate(`/${m}`)}
          className={`rounded-full px-4 py-1.5 text-sm transition ${
            mode === m
              ? dark
                ? 'bg-white text-black'
                : 'bg-amber-50 text-[#3a2414]'
              : 'opacity-75 hover:opacity-100'
          }`}
        >
          {m === 'cinema' ? 'Cinema' : 'Library'}
        </button>
      ))}
    </nav>
  );
}
