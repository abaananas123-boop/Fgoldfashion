import { useEffect, useState } from 'react';
import type { DeferredBeforeInstallPromptEvent } from '../main';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<DeferredBeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' ? window.__fgoldDeferredInstallPrompt ?? null : null
    );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(isIOSDevice);

    if (window.__fgoldDeferredInstallPrompt) {
      setDeferredPrompt(window.__fgoldDeferredInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as DeferredBeforeInstallPromptEvent;
      window.__fgoldDeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleEarlyPromptReady = () => {
      if (window.__fgoldDeferredInstallPrompt) {
        setDeferredPrompt(window.__fgoldDeferredInstallPrompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__fgoldDeferredInstallPrompt = null;
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.__fgoldDeferredInstallPrompt = null;
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('fgold:installprompt-ready', handleEarlyPromptReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener(
        'fgold:installprompt-ready',
        handleEarlyPromptReady
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const [installStatusNote, setInstallStatusNote] = useState<string | null>(null);

  const install = async (): Promise<boolean> => {
    const activePrompt = deferredPrompt || window.__fgoldDeferredInstallPrompt;
    if (!activePrompt) {
      setInstallStatusNote(
        'Browser did not offer a 1-tap popup here. Use your browser menu (⋮ → Install app / Add to Home screen).'
      );
      return false;
    }
    try {
      setInstallStatusNote(null);
      await activePrompt.prompt();
      const { outcome } = await activePrompt.userChoice;
      // A BeforeInstallPromptEvent can only be prompted once per Chromium spec
      setDeferredPrompt(null);
      window.__fgoldDeferredInstallPrompt = null;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
      setInstallStatusNote(
        'Install popup was closed. You can install anytime from Chrome menu (⋮ → Install app / Add to Home screen).'
      );
      return false;
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName !== 'NotAllowedError') {
        setDeferredPrompt(null);
        window.__fgoldDeferredInstallPrompt = null;
      }
      setInstallStatusNote(
        'Tap Install again or open Chrome menu (⋮ → Add to Home screen / Install app).'
      );
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    installStatusNote,
    install,
  };
}
