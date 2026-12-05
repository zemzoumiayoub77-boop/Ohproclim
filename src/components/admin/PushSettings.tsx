/**
 * "Notifications sur cet appareil" panel of /admin/notifications:
 * enable / disable push on this phone or computer, send a test, see the
 * registered devices and choose which events are pushed.
 * Permission is asked ONLY when the director clicks "Activer".
 */
import { useEffect, useState } from 'react';
import { BellOff, BellRing, CircleCheck, Laptop, Send, Smartphone, Trash2 } from 'lucide-react';
import { api } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';
import { currentSubscription, disablePush, enablePush, getPushConfig, isStandalone, platform, pushSupported, type PushConfig } from './pwa';

interface Device {
  id: number;
  label: string;
  service: string;
  createdAt: string;
  lastUsedAt: string | null;
  lastStatus: number | null;
  active: boolean;
  current: boolean;
}
type Settings = Record<'quote' | 'review' | 'contact' | 'system', boolean>;
interface TestReport {
  status: string;
  sent: number;
  failed: number;
  deactivated: number;
}

type State =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'ios-install' }
  | { kind: 'not-configured' }
  | { kind: 'denied' }
  | { kind: 'off' }
  | { kind: 'on'; sub: PushSubscription };

const SETTING_LABELS: { key: keyof Settings; label: string; hint: string }[] = [
  { key: 'quote', label: 'Nouvelle demande de devis', hint: 'Dès qu’un client envoie le formulaire de devis.' },
  { key: 'review', label: 'Nouvel avis client', hint: 'Dès qu’un client publie un avis.' },
  { key: 'system', label: 'Problème technique important', hint: 'Par exemple une sauvegarde automatique qui a échoué.' },
];

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'medium', timeStyle: 'short' }) : 'jamais');

export default function PushSettings() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [cfg, setCfg] = useState<PushConfig | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Device | null>(null);

  async function loadDevices(sub: PushSubscription | null) {
    const r = sub ? await api<{ devices: Device[] }>('POST', '/api/admin/push/devices', { current: sub.endpoint }) : await api<{ devices: Device[] }>('GET', '/api/admin/push/devices');
    setDevices(r.devices);
  }

  useEffect(() => {
    void (async () => {
      try {
        const [c, s] = await Promise.all([getPushConfig(), api<{ settings: Settings }>('GET', '/api/admin/notifications/settings')]);
        setCfg(c);
        setSettings(s.settings);
        if (!pushSupported()) {
          await loadDevices(null);
          // iPhone/iPad: Web Push exists only in the app added to the home screen (iOS 16.4+).
          setState(platform() === 'ios' && !isStandalone() ? { kind: 'ios-install' } : { kind: 'unsupported' });
          return;
        }
        if (!c.configured) {
          await loadDevices(null);
          setState({ kind: 'not-configured' });
          return;
        }
        const sub = await currentSubscription(c).catch(() => null);
        await loadDevices(sub);
        if (Notification.permission === 'denied') setState({ kind: 'denied' });
        else setState(sub && Notification.permission === 'granted' ? { kind: 'on', sub } : { kind: 'off' });
      } catch (err) {
        setNotice({ kind: 'error', text: (err as Error).message });
        setState({ kind: 'off' });
      }
    })();
  }, []);

  async function enable() {
    if (!cfg) return;
    setBusy(true);
    setNotice(null);
    const r = await enablePush(cfg);
    if (r.ok) {
      setState({ kind: 'on', sub: r.sub });
      await loadDevices(r.sub).catch(() => undefined);
      setNotice({ kind: 'success', text: 'Notifications activées sur cet appareil. Envoyez une notification de test pour vérifier.' });
    } else if (r.reason === 'denied') {
      setState({ kind: 'denied' });
    } else if (r.reason === 'dismissed') {
      setNotice({ kind: 'info', text: 'Vous n’avez pas encore autorisé les notifications. Cliquez de nouveau sur « Activer » quand vous voulez.' });
    } else if (r.reason === 'not-configured') {
      setState({ kind: 'not-configured' });
    } else if (r.reason === 'unsupported') {
      setState({ kind: 'unsupported' });
    } else {
      setNotice({ kind: 'error', text: `L’activation n’a pas abouti : ${r.message ?? 'erreur inconnue'}. Réessayez dans un instant.` });
    }
    setBusy(false);
  }

  async function disable() {
    if (state.kind !== 'on') return;
    setBusy(true);
    try {
      await disablePush(state.sub);
      setState({ kind: 'off' });
      await loadDevices(null);
      setNotice({ kind: 'success', text: 'Notifications désactivées sur cet appareil. Vous pouvez les réactiver à tout moment.' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (state.kind !== 'on') return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ ok: boolean; report: TestReport }>('POST', '/api/admin/push/test', { endpoint: state.sub.endpoint });
      if (r.ok)
        setNotice({ kind: 'success', text: 'Notification de test acceptée par le service de notifications du navigateur. Elle doit apparaître dans quelques secondes ; si rien n’apparaît, vérifiez que les notifications de ce navigateur sont autorisées dans les réglages du téléphone ou de l’ordinateur.' });
      else if (r.report.deactivated)
        setNotice({ kind: 'error', text: 'Le service de notifications ne reconnaît plus cet appareil. Cliquez sur « Activer » pour l’inscrire de nouveau.' });
      else setNotice({ kind: 'error', text: 'La notification de test n’a pas pu être envoyée (le service de notifications a refusé ou n’a pas répondu). Réessayez dans quelques minutes.' });
      await loadDevices(state.sub).catch(() => undefined);
      if (r.report.deactivated) setState({ kind: 'off' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function removeDevice(d: Device) {
    setBusy(true);
    try {
      await api('DELETE', `/api/admin/push/devices/${d.id}`);
      if (d.current && state.kind === 'on') {
        await state.sub.unsubscribe().catch(() => undefined);
        setState({ kind: 'off' });
      }
      setRemoving(null);
      await loadDevices(state.kind === 'on' && !d.current ? state.sub : null);
      setNotice({ kind: 'success', text: `« ${d.label || 'Appareil'} » ne recevra plus de notifications.` });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(key: keyof Settings, value: boolean) {
    if (!settings) return;
    const prev = settings;
    setSettings({ ...settings, [key]: value });
    try {
      const r = await api<{ settings: Settings }>('PUT', '/api/admin/notifications/settings', { [key]: value });
      setSettings(r.settings);
    } catch (err) {
      setSettings(prev);
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  }

  const card = 'rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6';

  return (
    <div className="grid gap-6">
      <section aria-labelledby="push-title" className={card} data-push-state={state.kind}>
        <div className="flex items-start gap-4">
          <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ring-1 ${state.kind === 'on' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-mist-100 text-mist-600 ring-mist-200'}`}>
            {state.kind === 'on' ? <BellRing className="size-6" aria-hidden="true" /> : <BellOff className="size-6" aria-hidden="true" />}
          </span>
          <div className="min-w-0 grow">
            <h2 id="push-title" className="text-lg font-bold">
              Notifications sur cet appareil
            </h2>
            <p className="mt-1 text-sm font-semibold" data-testid="push-status">
              {state.kind === 'loading' && <span className="text-mist-500">Vérification…</span>}
              {state.kind === 'on' && <span className="text-emerald-700">Activées : cet appareil reçoit les alertes.</span>}
              {state.kind === 'off' && <span className="text-mist-600">Désactivées sur cet appareil.</span>}
              {state.kind === 'denied' && <span className="text-red-700">Bloquées par le navigateur.</span>}
              {state.kind === 'unsupported' && <span className="text-mist-600">Non disponibles dans ce navigateur.</span>}
              {state.kind === 'ios-install' && <span className="text-amber-800">Installez d’abord l’application (iPhone / iPad).</span>}
              {state.kind === 'not-configured' && <span className="text-amber-800">Pas encore configurées sur le serveur.</span>}
            </p>
          </div>
        </div>

        <div className="mt-4 text-[0.9375rem] leading-relaxed text-mist-700">
          {state.kind === 'off' && <p>Recevez une alerte sur ce téléphone ou cet ordinateur à chaque nouvelle demande de devis ou nouvel avis, même quand le site est fermé. Le navigateur vous demandera votre accord.</p>}
          {state.kind === 'on' && <p>Les alertes ne contiennent jamais les coordonnées des clients : touchez la notification pour ouvrir la demande dans l’administration.</p>}
          {state.kind === 'denied' && (
            <div className="space-y-2">
              <p>Les notifications ont été refusées pour ce site. Le site ne peut pas vous redemander l’autorisation : il faut la rétablir vous-même.</p>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                <li><strong>Android (Chrome)</strong> : touchez le cadenas à gauche de l’adresse → Autorisations → Notifications → Autoriser. Dans l’application installée : Paramètres du téléphone → Applications → O&amp;H Admin → Notifications.</li>
                <li><strong>iPhone</strong> : Réglages → Notifications → O&amp;H Admin → Autoriser les notifications.</li>
                <li><strong>Ordinateur (Chrome / Edge)</strong> : cliquez sur l’icône à gauche de l’adresse → Paramètres du site → Notifications → Autoriser.</li>
              </ul>
              <p className="text-sm">Puis rechargez cette page.</p>
            </div>
          )}
          {state.kind === 'ios-install' && (
            <p>
              Sur iPhone et iPad, Apple n’autorise les notifications que pour une application ajoutée à l’écran d’accueil (iOS 16.4 ou plus récent). Suivez les étapes de la page{' '}
              <a href="/admin/app" className="font-semibold text-brand-700 underline">Installer l’application</a>, ouvrez « O&amp;H Admin » depuis l’écran d’accueil, puis revenez ici.
            </p>
          )}
          {state.kind === 'unsupported' && <p>Ce navigateur ne gère pas les notifications web. Utilisez Chrome, Edge, Firefox ou Samsung Internet (Android, ordinateur), ou l’application installée sur iPhone (iOS 16.4+).</p>}
          {state.kind === 'not-configured' && <p>La clé de notifications (VAPID) n’est pas encore installée sur le serveur. Elle est créée automatiquement au prochain déploiement du site. L’historique ci-dessous fonctionne déjà.</p>}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {state.kind === 'off' && (
            <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => void enable()} disabled={busy}>
              <BellRing className="size-4" aria-hidden="true" />
              {busy ? 'Activation…' : 'Activer les notifications'}
            </button>
          )}
          {state.kind === 'on' && (
            <>
              <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => void test()} disabled={busy}>
                <Send className="size-4" aria-hidden="true" />
                {busy ? 'Envoi…' : 'Envoyer une notification de test'}
              </button>
              <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => void disable()} disabled={busy}>
                <BellOff className="size-4" aria-hidden="true" />
                Désactiver sur cet appareil
              </button>
            </>
          )}
        </div>
        <div className="mt-4">
          <Notice notice={notice} onClose={() => setNotice(null)} />
        </div>
      </section>

      <section aria-labelledby="types-title" className={card}>
        <h2 id="types-title" className="text-lg font-bold">
          Quelles alertes recevoir ?
        </h2>
        <p className="mt-1 text-sm text-mist-600">S’applique à tous vos appareils. L’historique garde tout, même ce qui n’est pas envoyé.</p>
        <ul className="mt-4 divide-y divide-mist-100">
          {SETTING_LABELS.map(({ key, label, hint }) => (
            <li key={key} className="flex items-center gap-4 py-3">
              <div className="grow">
                <p id={`set-${key}`} className="font-semibold">
                  {label}
                </p>
                <p className="text-sm text-mist-600">{hint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings?.[key] ?? false}
                aria-labelledby={`set-${key}`}
                disabled={!settings}
                onClick={() => settings && void toggle(key, !settings[key])}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${settings?.[key] ? 'bg-emerald-600' : 'bg-mist-300'}`}
              >
                <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[inset-inline-start] ${settings?.[key] ? 'start-6' : 'start-1'}`} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="devices-title" className={card}>
        <h2 id="devices-title" className="text-lg font-bold">
          Appareils inscrits
        </h2>
        {devices.length === 0 ? (
          <p className="mt-2 text-sm text-mist-600">Aucun appareil ne reçoit de notifications pour le moment.</p>
        ) : (
          <ul className="mt-3 divide-y divide-mist-100" data-testid="device-list">
            {devices.map((d) => {
              const Icon = /iPhone|iPad|Android/.test(d.label) ? Smartphone : Laptop;
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Icon className="size-5 shrink-0 text-mist-500" aria-hidden="true" />
                  <div className="min-w-0 grow">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {d.label || 'Appareil'}
                      {d.current && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
                          <CircleCheck className="size-3" aria-hidden="true" />
                          Cet appareil
                        </span>
                      )}
                      {!d.active && <span className="rounded-full bg-mist-100 px-2 py-0.5 text-xs font-semibold text-mist-600 ring-1 ring-mist-200">Inactif</span>}
                    </p>
                    <p className="text-xs text-mist-500">
                      {d.service} · inscrit le {date(d.createdAt)} · dernier envoi : {date(d.lastUsedAt)}
                    </p>
                  </div>
                  <button type="button" className={`${btn.base} ${btn.dangerGhost} !px-3 !py-2`} onClick={() => setRemoving(d)} disabled={busy}>
                    <Trash2 className="size-4" aria-hidden="true" />
                    Retirer
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog open={!!removing} title="Retirer cet appareil ?" confirmLabel="Retirer" busy={busy} onConfirm={() => removing && void removeDevice(removing)} onCancel={() => setRemoving(null)}>
        « {removing?.label || 'Appareil'} » ne recevra plus de notifications. Vous pourrez les réactiver depuis cet appareil.
      </ConfirmDialog>
    </div>
  );
}
