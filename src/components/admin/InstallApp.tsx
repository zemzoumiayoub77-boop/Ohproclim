/**
 * "Installer l'application" (/admin/app): one-click install where the
 * browser offers it (Chrome, Edge, Samsung Internet: beforeinstallprompt),
 * step-by-step instructions everywhere else (iPhone/iPad Safari, Firefox…).
 * Hidden button when the app is already installed / opened as the app.
 */
import { useEffect, useState } from 'react';
import { CircleCheck, Download, Laptop, MonitorSmartphone, Smartphone } from 'lucide-react';
import { btn } from './ui';
import { isStandalone, platform, type Platform } from './pwa';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __ohpInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const STEPS: Record<Platform, { title: string; icon: typeof Smartphone; steps: string[]; note?: string }> = {
  android: {
    title: 'Android (Chrome, Samsung Internet)',
    icon: Smartphone,
    steps: [
      'Ouvrez cette page dans Chrome (ou Samsung Internet) et connectez-vous.',
      'Touchez « Installer l’application » ci-dessus. Si le bouton n’apparaît pas : menu ⋮ en haut à droite → « Installer l’application » (ou « Ajouter à l’écran d’accueil »).',
      'Confirmez. L’icône « O&H Admin » apparaît sur l’écran d’accueil.',
      'Ouvrez l’application, puis activez les notifications dans « Notifications ».',
    ],
  },
  ios: {
    title: 'iPhone et iPad (Safari)',
    icon: Smartphone,
    steps: [
      'Ouvrez cette page dans Safari (pas dans une autre application) et connectez-vous.',
      'Touchez le bouton Partager (carré avec une flèche vers le haut) en bas de l’écran.',
      'Faites défiler et touchez « Sur l’écran d’accueil », puis « Ajouter ».',
      'Ouvrez « O&H Admin » depuis l’écran d’accueil, allez dans « Notifications » et touchez « Activer les notifications ».',
    ],
    note: 'Les notifications sur iPhone/iPad demandent iOS ou iPadOS 16.4 ou plus récent, et fonctionnent uniquement dans l’application ajoutée à l’écran d’accueil (pas dans un onglet Safari). Apple peut arrêter les notifications d’une application web rarement ouverte : ouvrez-la de temps en temps.',
  },
  desktop: {
    title: 'Ordinateur (Chrome, Edge)',
    icon: Laptop,
    steps: [
      'Ouvrez cette page dans Chrome ou Edge et connectez-vous.',
      'Cliquez sur « Installer l’application » ci-dessus, ou sur l’icône d’installation (écran avec une flèche) à droite de la barre d’adresse.',
      'L’administration s’ouvre dans sa propre fenêtre et apparaît dans le menu Démarrer / le Dock.',
    ],
    note: 'Firefox et Safari sur ordinateur n’installent pas les applications web de la même façon, mais les notifications fonctionnent aussi dans un onglet ouvert (Firefox) ou via « Fichier → Ajouter au Dock » (Safari 17+ sur Mac).',
  },
};

export default function InstallApp() {
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [current, setCurrent] = useState<Platform>('desktop');
  const [result, setResult] = useState<string>('');

  useEffect(() => {
    setInstalled(isStandalone());
    setCurrent(platform());
    // The event may have fired before this component loaded (AdminLayout keeps it).
    if (window.__ohpInstallPrompt) setPrompt(window.__ohpInstallPrompt);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__ohpInstallPrompt = e as BeforeInstallPromptEvent;
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      window.__ohpInstallPrompt = null;
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__ohpInstallPrompt = null;
    setPrompt(null);
    setResult(outcome === 'accepted' ? 'Installation lancée : l’icône « O&H Admin » va apparaître.' : 'Installation annulée. Vous pourrez la relancer depuis le menu du navigateur.');
  }

  const order: Platform[] = [current, ...(['android', 'ios', 'desktop'] as Platform[]).filter((p) => p !== current)];
  const card = 'rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6';

  return (
    <div className="grid gap-6">
      <section className={`${card} overflow-hidden bg-gradient-to-br from-navy-900 to-navy-700 !text-white ring-navy-800`} aria-labelledby="install-title" data-install-state={installed ? 'installed' : prompt ? 'prompt' : 'manual'}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <img src="/pwa/icon-192.png" alt="" width={80} height={80} className="size-20 rounded-[1.4rem] shadow-lg ring-1 ring-white/20" />
          <div className="grow">
            <h2 id="install-title" className="text-xl font-bold">
              O&amp;H Admin sur votre téléphone
            </h2>
            <p className="mt-1 text-[0.9375rem] text-white/80">Une icône sur l’écran d’accueil, une fenêtre sans barre d’adresse, et les alertes de nouvelles demandes. La connexion reste protégée par Cloudflare Access ; aucune donnée client n’est gardée sur l’appareil.</p>
          </div>
        </div>
        <div className="mt-5">
          {installed ? (
            <p className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-2.5 font-semibold text-emerald-100 ring-1 ring-emerald-300/30" data-testid="installed">
              <CircleCheck className="size-5" aria-hidden="true" />
              L’application est installée et ouverte.
            </p>
          ) : prompt ? (
            <button type="button" onClick={() => void install()} className={`${btn.base} bg-white !px-5 !py-3 text-navy-900 hover:bg-mist-100`}>
              <Download className="size-5" aria-hidden="true" />
              Installer l’application
            </button>
          ) : (
            <p className="inline-flex items-center gap-2 text-sm text-white/80">
              <MonitorSmartphone className="size-5" aria-hidden="true" />
              Suivez les étapes ci-dessous pour votre appareil.
            </p>
          )}
          {result && (
            <p role="status" className="mt-3 text-sm text-white/90">
              {result}
            </p>
          )}
        </div>
      </section>

      {order.map((p) => {
        const s = STEPS[p];
        const Icon = s.icon;
        return (
          <section key={p} className={card} aria-labelledby={`steps-${p}`} data-platform={p}>
            <h2 id={`steps-${p}`} className="flex items-center gap-3 text-lg font-bold">
              <Icon className="size-5 text-brand-600" aria-hidden="true" />
              {s.title}
              {p === current && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">Votre appareil</span>}
            </h2>
            <ol className="mt-4 space-y-3">
              {s.steps.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-bold text-white">{i + 1}</span>
                  <span className="pt-0.5 text-[0.9375rem] leading-relaxed text-mist-700">{t}</span>
                </li>
              ))}
            </ol>
            {s.note && <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">{s.note}</p>}
          </section>
        );
      })}
    </div>
  );
}
