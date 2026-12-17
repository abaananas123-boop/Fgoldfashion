import { MouseEvent, useEffect, useRef } from 'react';
import { Moon, Sun } from 'lucide-react';
import { animate, stagger } from 'motion';

export type ColorMode = 'day' | 'dark';

interface ThemeModeToggleProps {
  mode: ColorMode;
  isLightInk?: boolean;
  onToggle: (origin?: { x: number; y: number }) => void;
}

export function ThemeModeToggle({
  mode,
  isLightInk = false,
  onToggle,
}: ThemeModeToggleProps) {
  const isDark = mode === 'dark';
  const btnRef = useRef<HTMLButtonElement>(null);
  const orbRef = useRef<HTMLSpanElement>(null);
  const haloRef = useRef<HTMLSpanElement>(null);
  const hasInteractedRef = useRef(false);
  const prevModeRef = useRef<ColorMode>(mode);

  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !hasInteractedRef.current) return;

    if (orbRef.current) {
      animate(
        orbRef.current,
        {
          scale: [0.58, 1.18, 1],
          rotate: isDark ? [-110, 14, 0] : [110, -14, 0],
        },
        {
          duration: 0.52,
          ease: [0.22, 1, 0.36, 1],
        }
      );
    }

    if (haloRef.current) {
      animate(
        haloRef.current,
        {
          scale: [0.5, 1.55],
          opacity: [0.75, 0],
        },
        {
          duration: 0.56,
          ease: 'easeOut',
        }
      );
    }

    if (btnRef.current) {
      const stars = btnRef.current.querySelectorAll('.theme-toggle-star');
      if (stars.length > 0) {
        animate(
          stars,
          isDark
            ? { scale: [0, 1.3, 1], opacity: [0, 1, 0.9] }
            : { scale: [1, 0], opacity: [0.9, 0] },
          {
            delay: stagger(0.05),
            duration: 0.34,
            ease: 'easeOut',
          }
        );
      }
    }
  }, [isDark, mode]);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    hasInteractedRef.current = true;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    onToggle({ x, y });
  };

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to Day Mode' : 'Switch to Dark Mode'}
      title={isDark ? 'Dark Mode active — tap for Day Mode' : 'Day Mode active — tap for Dark Mode'}
      onClick={handleClick}
      className={`group relative inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:h-10 sm:w-auto sm:px-2.5 md:px-3 rounded-xl border overflow-hidden transition-all duration-300 cursor-pointer shrink-0 select-none ${
        isDark
          ? 'border-indigo-400/35 bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0B1120] text-[#FDE68A] shadow-[0_6px_18px_-6px_rgba(99,102,241,0.5),inset_0_1px_0_rgba(255,255,255,0.16)] hover:border-amber-300/60'
          : isLightInk
            ? 'border-white/35 bg-white/15 backdrop-blur-md text-amber-200 hover:bg-white/25'
            : 'border-amber-200/90 bg-gradient-to-br from-amber-50 via-white to-sky-50 text-amber-700 shadow-[0_6px_16px_-6px_rgba(245,158,11,0.28),inset_0_1px_0_rgba(255,255,255,0.92)] hover:border-amber-400'
      }`}
    >
      {/* Subtle animated celestial aura burst on click */}
      <span
        ref={haloRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-xl opacity-0 ${
          isDark
            ? 'bg-radial from-amber-300/35 via-indigo-400/15 to-transparent'
            : 'bg-radial from-amber-400/40 via-orange-200/20 to-transparent'
        }`}
      />

      {/* Twinkling star dots visible in Dark Mode */}
      <span
        aria-hidden="true"
        className={`theme-toggle-star pointer-events-none absolute top-1.5 right-2 w-1 h-1 rounded-full bg-amber-200 transition-opacity duration-300 ${
          isDark ? 'opacity-90' : 'opacity-0'
        }`}
      />
      <span
        aria-hidden="true"
        className={`theme-toggle-star pointer-events-none absolute bottom-1.5 left-2 w-0.5 h-0.5 rounded-full bg-indigo-200 transition-opacity duration-300 ${
          isDark ? 'opacity-80' : 'opacity-0'
        }`}
      />

      {/* Celestial Pill Track */}
      <span
        aria-hidden="true"
        className={`relative w-7 h-5 sm:w-9 sm:h-5 rounded-full p-0.5 transition-colors duration-300 flex items-center ${
          isDark
            ? 'bg-indigo-950/90 border border-indigo-400/30'
            : 'bg-amber-200/65 border border-amber-300/60'
        }`}
      >
        <span
          ref={orbRef}
          className={`w-4 h-4 rounded-full flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-xs ${
            isDark
              ? 'translate-x-2 sm:translate-x-4 bg-gradient-to-br from-[#FDE68A] to-[#F59E0B] text-[#0F172A]'
              : 'translate-x-0 bg-gradient-to-br from-amber-400 to-orange-500 text-white'
          }`}
        >
          {isDark ? (
            <Moon className="w-2.5 h-2.5 fill-current" strokeWidth={2.3} />
          ) : (
            <Sun
              className="w-2.5 h-2.5 transition-transform duration-500 group-hover:rotate-45"
              strokeWidth={2.5}
            />
          )}
        </span>
      </span>

      <span className="hidden md:inline text-[11px] font-bold tracking-tight">
        {isDark ? 'Dark' : 'Day'}
      </span>
    </button>
  );
}
