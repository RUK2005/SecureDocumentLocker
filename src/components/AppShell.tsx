import React, { useEffect, useState } from 'react';
import {
  FileText,
  LayoutDashboard,
  Lock,
  Menu,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { AppView } from '../types/locker';

interface AppShellProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: Upload },
  { id: 'documents', label: 'My Documents', icon: FileText },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({ activeView, onSelectView, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  const handleSelect = (view: AppView) => {
    onSelectView(view);
    setMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#081121] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#0D1628]/95 backdrop-blur-md border-b border-[#22314A]">
        <div className="h-16 px-4 sm:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] rounded"
          >
            <Lock className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
            <span className="font-display text-lg font-bold tracking-tight text-[#22D3EE]">
              Document Locker
            </span>
          </button>

          {/* Desktop navigation */}
          <nav
            className="hidden md:flex items-center gap-7"
            aria-label="Main navigation"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative h-16 inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#22D3EE] ${
                    isActive
                      ? 'text-[#22D3EE]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#22D3EE] rounded-t-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#22314A] bg-[#111C30] text-slate-200 hover:text-[#22D3EE] hover:border-[#22D3EE]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] shrink-0"
          >
            {menuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Mobile dropdown navigation */}
        {menuOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#22314A] bg-[#0D1628] px-4 py-3 space-y-1 shadow-xl"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[#18253C] text-[#22D3EE] border-l-2 border-[#22D3EE]'
                      : 'text-slate-300 hover:bg-[#111C30] hover:text-white border-l-2 border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1 w-full max-w-[1000px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
        {children}
      </main>
    </div>
  );
}
