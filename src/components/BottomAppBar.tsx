import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Home,
  LayoutGrid,
  MessageCircle,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, isInAppSocialBrowser } from '../utils/social';
import { WhatsAppIcon } from './SocialIcons';
import type { ColorMode } from './ThemeModeToggle';

interface BottomAppBarProps {
  cartCount: number;
  whatsappNumber: string;
  whatsappMessage: string;
  activePage?: 'home' | 'account';
  isCartOpen?: boolean;
  colorMode?: ColorMode;
  customerPhotoUrl?: string | null;
  categories?: string[];
  activeCategory?: string;
  onScrollHome: () => void;
  onSelectDepartment?: (category: string) => void;
  onOpenCart: () => void;
  onOpenAccount: () => void;
  onScrollToNewsletter: () => void;
}

export function BottomAppBar({
  cartCount,
  whatsappNumber,
  whatsappMessage,
  activePage = 'home',
  isCartOpen = false,
  colorMode = 'day',
  customerPhotoUrl,
  categories = [],
  activeCategory = 'All',
  onScrollHome,
  onSelectDepartment,
  onOpenCart,
  onOpenAccount,
  onScrollToNewsletter,
}: BottomAppBarProps) {
  const isDark = colorMode === 'dark';
  const whatsappUrl = buildWhatsAppUrl(whatsappNumber, whatsappMessage);
  const [isDeptMenuOpen, setIsDeptMenuOpen] = useState(false);
  const deptWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDeptMenuOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        deptWrapRef.current &&
        !deptWrapRef.current.contains(event.target as Node)
      ) {
        setIsDeptMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDeptMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isDeptMenuOpen]);

  const handleMessagesClick = () => {
    setIsDeptMenuOpen(false);
    if (whatsappUrl) {
      if (isInAppSocialBrowser()) {
        window.location.href = whatsappUrl;
      } else {
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    onScrollToNewsletter();
  };

  const handleChooseDepartment = (category: string) => {
    setIsDeptMenuOpen(false);
    onSelectDepartment?.(category);
  };

  return (
    <div ref={deptWrapRef}>
      {isDeptMenuOpen && (
        <div
          role="region"
          aria-label="Store departments"
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,340px)] rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden ${
            isDark
              ? 'bg-[#0F172A]/95 border-white/15 text-white'
              : 'bg-white/95 border-slate-200 text-[#141413]'
          }`}
        >
          <div
            className={`px-4 py-2.5 border-b flex items-center justify-between ${
              isDark ? 'border-white/10 bg-white/5' : 'border-slate-200/80 bg-slate-50/80'
            }`}
          >
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Store Departments
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsDeptMenuOpen(false)}
              aria-label="Close departments menu"
              className={`p-1 rounded-lg cursor-pointer ${
                isDark
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto p-2 space-y-1">
            {['All', ...categories].map((cat) => {
              const isSelected = activeCategory === cat;
              const label = cat === 'All' ? 'All Departments' : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleChooseDepartment(cat)}
                  className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white font-semibold'
                      : isDark
                        ? 'text-slate-200 hover:bg-white/10'
                        : 'text-[#141413] hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <nav
        aria-label="Store quick navigation bar"
        className={`fixed bottom-0 inset-x-0 z-40 h-14 backdrop-blur-xl border-t transition-colors duration-300 ${
          isDark
            ? 'bg-[#0F172A]/88 border-white/10 shadow-[0_-6px_28px_rgba(0,0,0,0.55)]'
            : 'bg-white/75 border-white/80 shadow-[0_-6px_26px_rgba(15,23,42,0.09)]'
        }`}
      >
        <div className="max-w-3xl mx-auto h-full px-1 grid grid-cols-5 items-stretch">
          {/* 1. Home */}
          <button
            type="button"
            onClick={() => {
              setIsDeptMenuOpen(false);
              onScrollHome();
            }}
            aria-current={!isCartOpen && activePage === 'home' ? 'page' : undefined}
            className={`group flex flex-col items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer h-full ${
              isDark ? 'hover:bg-white/10' : 'hover:bg-white/60'
            } ${
              !isCartOpen && activePage === 'home'
                ? 'text-[var(--accent)]'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-[#5A5A56] hover:text-[#141413]'
            }`}
          >
            <Home
              className={`w-5 h-5 transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5 ${
                !isCartOpen && activePage === 'home' ? 'animate-btn-pop' : ''
              }`}
              strokeWidth={!isCartOpen && activePage === 'home' ? 2.2 : 1.75}
            />
            <span
              className={`text-[10px] leading-none ${
                !isCartOpen && activePage === 'home' ? 'font-bold' : 'font-medium'
              }`}
            >
              Home
            </span>
          </button>

          {/* 2. Support / WhatsApp */}
          <button
            type="button"
            onClick={handleMessagesClick}
            className={`group relative flex flex-col items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer h-full ${
              isDark
                ? 'text-slate-300 hover:text-white hover:bg-white/10'
                : 'text-[#5A5A56] hover:text-[#141413] hover:bg-white/60'
            }`}
          >
            <div className="relative transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5">
              {whatsappUrl ? (
                <WhatsAppIcon className="w-5 h-5 text-[#128C7E]" />
              ) : (
                <MessageCircle className="w-5 h-5" strokeWidth={1.75} />
              )}
            </div>
            <span className="text-[10px] font-medium leading-none">Support</span>
          </button>

          {/* 3. Departments (Center) */}
          <button
            type="button"
            onClick={() => {
              if (categories.length > 0) {
                setIsDeptMenuOpen((prev) => !prev);
              } else {
                onSelectDepartment?.('All');
              }
            }}
            aria-expanded={isDeptMenuOpen}
            aria-haspopup="true"
            aria-label="Browse store departments"
            className={`group flex flex-col items-center justify-center gap-1 cursor-pointer h-full active:scale-95 transition-all ${
              isDeptMenuOpen
                ? isDark
                  ? 'text-rose-300 bg-rose-950/55'
                  : 'text-[var(--accent)] bg-rose-50/70'
                : isDark
                  ? 'text-slate-200 hover:bg-white/10'
                  : 'text-slate-900 hover:bg-white/60'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5 ${
                isDeptMenuOpen
                  ? 'glass-btn-primary animate-btn-pop'
                  : 'glass-btn-contrary-teal'
              }`}
            >
              <LayoutGrid
                className={`w-4 h-4 ${
                  isDeptMenuOpen ? 'text-white' : 'text-[#FDE68A]'
                }`}
                strokeWidth={2}
              />
            </span>
            <span
              className={`text-[10px] leading-none ${
                isDeptMenuOpen ? 'font-bold' : 'font-semibold'
              }`}
            >
              Departments
            </span>
          </button>

          {/* 4. Bag */}
          <button
            type="button"
            onClick={() => {
              setIsDeptMenuOpen(false);
              onOpenCart();
            }}
            aria-current={isCartOpen ? 'page' : undefined}
            aria-label={`Open shopping bag, ${cartCount} items`}
            className={`group relative flex flex-col items-center justify-center gap-1 cursor-pointer h-full active:scale-95 transition-all ${
              isDark ? 'hover:bg-white/10' : 'hover:bg-white/60'
            } ${
              isCartOpen
                ? isDark
                  ? 'text-rose-300'
                  : 'text-[var(--accent)]'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-[#5A5A56] hover:text-[#141413]'
            }`}
          >
            <div className="relative transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5">
              <ShoppingCart
                className={`w-5 h-5 ${isCartOpen ? 'animate-btn-pop' : ''}`}
                strokeWidth={isCartOpen ? 2.2 : 1.75}
              />
              {cartCount > 0 && (
                <span
                  key={cartCount}
                  className="animate-btn-pop absolute -top-1.5 -right-2.5 px-1 min-w-[17px] h-[17px] rounded-full bg-[var(--accent)] text-white text-[10px] font-bold tabular-nums flex items-center justify-center"
                >
                  {cartCount}
                </span>
              )}
            </div>
            <span
              className={`text-[10px] leading-none ${
                isCartOpen ? 'font-bold' : 'font-medium'
              }`}
            >
              Bag
            </span>
          </button>

          {/* 5. Account */}
          <button
            type="button"
            onClick={() => {
              setIsDeptMenuOpen(false);
              onOpenAccount();
            }}
            aria-current={!isCartOpen && activePage === 'account' ? 'page' : undefined}
            className={`group flex flex-col items-center justify-center gap-1 cursor-pointer h-full active:scale-95 transition-all ${
              isDark ? 'hover:bg-white/10' : 'hover:bg-white/60'
            } ${
              !isCartOpen && activePage === 'account'
                ? isDark
                  ? 'text-rose-300'
                  : 'text-[var(--accent)]'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-[#5A5A56] hover:text-[#141413]'
            }`}
          >
            {customerPhotoUrl ? (
              <img
                src={customerPhotoUrl}
                alt=""
                className={`w-5 h-5 rounded-full object-cover border transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5 ${
                  !isCartOpen && activePage === 'account'
                    ? 'border-[var(--accent)] animate-btn-pop'
                    : 'border-[#D4D4CE]'
                }`}
              />
            ) : (
              <User
                className={`w-5 h-5 transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5 ${
                  !isCartOpen && activePage === 'account' ? 'animate-btn-pop' : ''
                }`}
                strokeWidth={!isCartOpen && activePage === 'account' ? 2.2 : 1.75}
              />
            )}
            <span
              className={`text-[10px] leading-none ${
                !isCartOpen && activePage === 'account' ? 'font-bold' : 'font-medium'
              }`}
            >
              Account
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
