import { useState, type FormEvent } from 'react';
import { X, Download, Loader2, Check, KeyRound, Library, Globe, Palette } from 'lucide-react';
import { authApi, booksApi } from '../api';
import { LanguageToggle, useI18n } from '../i18n';
import { ThemeSelector } from '../theme';
import type { User } from '../types';

interface SettingsModalProps {
  user: User;
  onClose: () => void;
  onUserUpdated: (user: User) => void;
}

export function SettingsModal({ user, onClose, onUserUpdated }: SettingsModalProps) {
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [libraryName, setLibraryName] = useState(user.libraryName);
  const [libraryDescription, setLibraryDescription] = useState(user.libraryDescription);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setProfileSaving(true);
    try {
      const { user: updated } = await authApi.updateProfile({
        displayName,
        libraryName,
        libraryDescription,
      });
      onUserUpdated(updated);
      setProfileMsg(t('Biblioteksuppgifterna sparades.', 'Library details saved.'));
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t('Kunde inte spara.', 'Could not save.'));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    setPwSaving(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg(
        t(
          'Lösenordet uppdaterades. Övriga sessioner loggades ut.',
          'Password updated. Other sessions have been signed out.'
        )
      );
    } catch (err) {
      setPwErr(
        err instanceof Error ? err.message : t('Kunde inte byta lösenord.', 'Could not change password.')
      );
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-bg)] backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[var(--bg-canvas)] shadow-2xl border border-[var(--border-stone)] overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[var(--bg-surface)] border-b border-[var(--border-stone)]">
          <h2 className="font-serif-display text-xl font-semibold text-[var(--ink-primary)]">
            {t('Inställningar', 'Settings')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Stäng', 'Close')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] text-[var(--ink-secondary)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {/* Theme preference */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Palette className="h-4 w-4 text-[var(--accent)]" />
              {t('Färgtema', 'Color theme')}
            </div>
            <ThemeSelector />
          </div>

          {/* Language preference */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Globe className="h-4 w-4 text-[var(--accent)]" />
              {t('Gränssnittsspråk', 'Interface language')}
            </div>
            <LanguageToggle variant="muted" />
          </div>

          {/* Library settings */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Library className="h-4 w-4 text-[var(--accent)]" />
              {t('Ditt bibliotek', 'Your library')}
            </div>

            {profileMsg && (
              <div className="flex items-center gap-1.5 rounded-lg bg-[var(--sage-soft)] text-[var(--sage-soft-ink)] border border-[var(--sage-soft-border)] px-3 py-2 text-xs">
                <Check className="h-3.5 w-3.5" />
                {profileMsg}
              </div>
            )}
            {profileErr && (
              <div className="rounded-lg bg-[var(--danger-soft)] text-[var(--danger-ink)] border border-[var(--danger-soft-border)] px-3 py-2 text-xs">
                {profileErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Användarnamn', 'Username')}
              </label>
              <input
                type="text"
                value={user.username}
                disabled
                className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-muted)] px-3 py-2 text-sm text-[var(--ink-muted)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Visningsnamn', 'Display name')}
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-stone)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Bibliotekets namn', 'Library name')}
              </label>
              <input
                type="text"
                required
                value={libraryName}
                onChange={(e) => setLibraryName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-stone)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Beskrivning (valfri)', 'Description (optional)')}
              </label>
              <textarea
                rows={2}
                value={libraryDescription}
                onChange={(e) => setLibraryDescription(e.target.value)}
                placeholder={t(
                  't.ex. Sci-fi, nordiska klassiker och signerade upplagor',
                  'e.g. Sci-fi, Nordic classics, and signed editions'
                )}
                className="w-full rounded-lg border border-[var(--border-stone)] px-3 py-2 text-sm resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={profileSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              {profileSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('Spara ändringar', 'Save changes')}
            </button>
          </form>

          {/* Export */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <Download className="h-4 w-4 text-[var(--accent)]" />
              {t('Exportera ditt bibliotek', 'Export your library')}
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              {t(
                'Ladda ner en säkerhetskopia av alla dina böcker och upplagor som JSON eller Excel-vänlig CSV.',
                'Download a backup of all your books and editions as JSON or Excel-friendly CSV.'
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={booksApi.exportUrl('json')}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)]"
              >
                <Download className="h-3.5 w-3.5" />
                {t('Exportera JSON', 'Export JSON')}
              </a>
              <a
                href={booksApi.exportUrl('csv')}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)]"
              >
                <Download className="h-3.5 w-3.5" />
                {t('Exportera CSV', 'Export CSV')}
              </a>
            </div>
          </div>

          {/* Password */}
          <form
            onSubmit={handleChangePassword}
            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <KeyRound className="h-4 w-4 text-[var(--accent)]" />
              {t('Byt lösenord', 'Change password')}
            </div>

            {pwMsg && (
              <div className="flex items-center gap-1.5 rounded-lg bg-[var(--sage-soft)] text-[var(--sage-soft-ink)] border border-[var(--sage-soft-border)] px-3 py-2 text-xs">
                <Check className="h-3.5 w-3.5" />
                {pwMsg}
              </div>
            )}
            {pwErr && (
              <div className="rounded-lg bg-[var(--danger-soft)] text-[var(--danger-ink)] border border-[var(--danger-soft-border)] px-3 py-2 text-xs">{pwErr}</div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Nuvarande lösenord', 'Current password')}
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-stone)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                {t('Nytt lösenord (minst 8 tecken)', 'New password (at least 8 characters)')}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-stone)] px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] cursor-pointer disabled:opacity-60"
            >
              {pwSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('Uppdatera lösenord', 'Update password')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
