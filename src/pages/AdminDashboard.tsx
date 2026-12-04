import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Bell,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Inbox,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  LogIn,
  Megaphone,
  MonitorPlay,
  Settings,
  ShieldAlert,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MediaItem, SystemSettingsState } from '../types/vagaplay';
import { CatalogTypeFilter } from './CatalogPage';
import { AdminAdsTab } from './admin/AdminAdsTab';
import { AdminCatalogTab } from './admin/AdminCatalogTab';
import { AdminPlayersTab } from './admin/AdminPlayersTab';
import { AdminRequestsTab } from './admin/AdminRequestsTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { AdminSourcesLibraryTab } from './admin/AdminSourcesLibraryTab';
import { AdminSourcesTab } from './admin/AdminSourcesTab';
import { AdminTmdbNotificationsTab } from './admin/AdminTmdbNotificationsTab';
import { AdminUploadsTab } from './admin/AdminUploadsTab';
import { AdminBackupTab } from './admin/AdminBackupTab';

interface AdminDashboardProps {
  initialTab?: AdminTab;
  onViewSite?: (filter?: CatalogTypeFilter) => void;
  onWatchMedia?: (
    mediaItemId: number,
    sourceId?: number,
    episodeId?: number | null
  ) => void;
}

export type AdminTab =
  | 'overview'
  | 'sources'
  | 'sources-library'
  | 'tmdb-notifications'
  | 'catalog'
  | 'uploads'
  | 'requests'
  | 'ads'
  | 'players'
  | 'backup'
  | 'settings'
  | 'analytics';

interface AdminOverviewStats {
  mediaCount: number;
  moviesCount: number;
  seriesCount: number;
  animeCount: number;
  seasonsCount: number;
  episodesCount: number;
  sourcesCount: number;
  activeSourcesCount: number;
  uploadsCount: number;
  requestsCount: number;
  pendingRequestsCount: number;
  adsCount: number;
  activeAdsCount: number;
  downloadsGlobalEnabled: boolean;
}

const TAB_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Visão Geral', icon: LayoutGrid },
  { id: 'analytics', label: 'Análise Profissional', icon: TrendingUp },
  { id: 'sources', label: 'Adicionar Fontes', icon: Link2 },
  { id: 'sources-library', label: 'Biblioteca de Fontes', icon: Database },
  { id: 'tmdb-notifications', label: 'Novidades TMDB', icon: Bell },
  { id: 'catalog', label: 'Catálogo & Séries', icon: Film },
  { id: 'uploads', label: 'Uploads', icon: UploadCloud },
  { id: 'requests', label: 'Solicitações', icon: Inbox },
  { id: 'ads', label: 'Anúncios', icon: Megaphone },
  { id: 'players', label: 'Players', icon: MonitorPlay },
  { id: 'backup', label: 'Backup (.zip)', icon: Archive },
  { id: 'settings', label: 'Downloads & API', icon: Settings },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  initialTab,
  onViewSite,
  onWatchMedia,
}) => {
  const {
    firebaseUser,
    dbUser,
    isAdmin,
    loading,
    authError,
    signInWithGoogle,
    loginWithAdminPassword,
    claimAdminPassword,
    authFetch,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'overview');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<SystemSettingsState | null>(null);
  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [tmdbUpdatesCount, setTmdbUpdatesCount] = useState<number>(0);
  const [dataLoading, setDataLoading] = useState(false);

  // Admin credential login / first-run claim state
  const [adminStatus, setAdminStatus] = useState<{
    claimed: boolean;
    envConfigured: boolean;
    adminEmailHint: string;
  } | null>(null);
  const [emailInput, setEmailInput] = useState('estefaniojoao6@gmail.com');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) {
      fetch('/api/auth/admin-status')
        .then((r) => r.json())
        .then((data) => {
          setAdminStatus(data);
          if (data.adminEmailHint && !emailInput) {
            setEmailInput(data.adminEmailHint);
          }
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setDataLoading(true);
    try {
      const [mediaResult, settingsResult, overviewResult] =
        await Promise.allSettled([
          authFetch('/api/admin/media'),
          authFetch('/api/admin/settings'),
          authFetch('/api/admin/overview'),
        ]);
      if (mediaResult.status === 'fulfilled' && mediaResult.value.ok) {
        const mData = await mediaResult.value.json();
        setMediaList(mData.items || []);
      }
      if (settingsResult.status === 'fulfilled' && settingsResult.value.ok) {
        const sData = await settingsResult.value.json();
        setSettings(sData);
      }
      if (overviewResult.status === 'fulfilled' && overviewResult.value.ok) {
        const oData = await overviewResult.value.json();
        setOverview(oData);
      }
      authFetch('/api/admin/tmdb-notifications')
        .then((r) => (r.ok ? r.json() : null))
        .then((tData) => {
          if (tData && Array.isArray(tData.updates)) {
            setTmdbUpdatesCount(tData.updates.length);
          }
        })
        .catch(() => {});
    } catch (err) {
      console.error('Failed to load admin dashboard data:', err);
    } finally {
      setDataLoading(false);
    }
  }, [isAdmin, authFetch]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSubmitting(true);
    setFormError(null);
    const isFirstRun =
      adminStatus && !adminStatus.claimed && !adminStatus.envConfigured;

    const result = isFirstRun
      ? await claimAdminPassword(emailInput, passwordInput)
      : await loginWithAdminPassword(emailInput, passwordInput);

    if (!result.ok) {
      setFormError(result.error || 'Erro ao autenticar.');
    } else {
      setPasswordInput('');
    }
    setFormSubmitting(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
      </div>
    );
  }

  if (!dbUser && !firebaseUser) {
    const isFirstRun =
      adminStatus && !adminStatus.claimed && !adminStatus.envConfigured;

    return (
      <div className="mx-auto my-6 sm:my-10 max-w-md rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 sm:p-8 space-y-5 sm:space-y-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Administração VagaPlay
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {isFirstRun
              ? 'Primeiro acesso: defina a palavra-passe da conta de administrador autorizada para aceder a todas as ferramentas.'
              : 'Entre com o e-mail e palavra-passe de administrador para aceder ao painel completo.'}
          </p>
        </div>

        <form onSubmit={handleCredentialSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 font-medium mb-1.5">
              E-mail do Administrador
            </label>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="estefaniojoao6@gmail.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0D11] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-slate-300 font-medium">
                {isFirstRun ? 'Definir Palavra-passe' : 'Palavra-passe'}
              </label>
              {!isFirstRun && (
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((v) => !v)}
                  className="text-[11px] text-amber-400 hover:text-amber-300"
                >
                  Esqueci a palavra-passe
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={isFirstRun ? 6 : undefined}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-[#0B0D11] pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label="Mostrar ou ocultar palavra-passe"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {showForgotHelp && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200 leading-relaxed space-y-1.5">
              <p>
                Para recuperar ou definir uma nova palavra-passe, clique em{' '}
                <strong>Entrar com Google</strong> abaixo com a conta{' '}
                <strong>{adminStatus?.adminEmailHint || 'estefaniojoao6@gmail.com'}</strong>{' '}
                e defina a nova palavra-passe no separador{' '}
                <strong>Downloads & API</strong>.
              </p>
              <p className="text-amber-200/80">
                Em alternativa, confirme ou atualize a variável secreta{' '}
                <code className="font-mono">ADMIN_PASSCODE</code> nos Secrets do projeto.
              </p>
            </div>
          )}

          {(formError || authError) && (
            <p className="text-xs text-rose-400">{formError || authError}</p>
          )}

          <button
            type="submit"
            disabled={formSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors"
          >
            {formSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isFirstRun ? 'Guardar Passe e Entrar' : 'Entrar no Painel'}
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/[0.08]" />
          <span className="mx-3 text-[11px] text-slate-500">ou</span>
          <div className="flex-grow border-t border-white/[0.08]" />
        </div>

        <button
          type="button"
          onClick={signInWithGoogle}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0B0D11] px-5 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors"
        >
          <LogIn className="h-4 w-4" />
          Entrar com Google
        </button>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-rose-500/30 bg-[#12151C] p-8 text-center space-y-3">
        <ShieldAlert className="h-10 w-10 text-rose-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">
          Acesso restrito
        </h2>
        <p className="text-sm text-slate-400">
          A conta <span className="text-white">{dbUser?.email || firebaseUser?.email}</span> não possui permissões de administrador.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 lg:gap-8 pb-12 sm:pb-16">
      {/* Sidebar */}
      <aside className="min-w-0 space-y-2 lg:border-r lg:border-white/[0.08] lg:pr-6">
        <div className="px-2 sm:px-3 pb-3 border-b border-white/[0.06] mb-2 sm:mb-3">
          <p className="text-xs font-medium text-slate-400">Painel de Controlo</p>
          <p className="text-sm font-semibold text-white truncate mt-0.5">
            {dbUser?.email}
          </p>
        </div>

        <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0">
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const pendingCount =
              tab.id === 'requests'
                ? overview?.pendingRequestsCount ?? 0
                : tab.id === 'tmdb-notifications'
                  ? tmdbUpdatesCount
                  : 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 sm:px-3.5 py-2 sm:py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 bg-[#12151C] lg:bg-transparent hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="relative inline-flex shrink-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    {tab.id === 'tmdb-notifications' && tmdbUpdatesCount > 0 && (
                      <span
                        className={`-top-1.5 -right-2 absolute min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold tabular-nums flex items-center justify-center shadow ${
                          active
                            ? 'bg-slate-950 text-amber-400'
                            : 'bg-rose-500 text-white'
                        }`}
                      >
                        {tmdbUpdatesCount > 99 ? '99+' : tmdbUpdatesCount}
                      </span>
                    )}
                  </span>
                  {tab.label}
                </span>
                {pendingCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-slate-950 text-amber-400'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {onViewSite && (
          <div className="pt-2 lg:pt-4 lg:border-t lg:border-white/[0.08] space-y-2">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Visualizar Site
            </p>
            <button
              type="button"
              onClick={() => onViewSite('all')}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors"
            >
              <span>Ver Tudo no Site</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3 sm:pb-4">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
            {TAB_ITEMS.find((t) => t.id === activeTab)?.label}
          </h1>
          <div className="flex items-center gap-2.5 shrink-0">
            {dataLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-amber-400 shrink-0" />
            )}
            {onViewSite && (
              <button
                type="button"
                onClick={() => onViewSite('all')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Visualizar Site
              </button>
            )}
          </div>
        </div>

        {activeTab === 'analytics' && (
          <div className="space-y-6 sm:space-y-8">
            <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Análise Profissional do Sistema VagaPlay
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Métricas detalhadas e inventário em tempo real da biblioteca de streaming.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-2">
                  <p className="text-xs text-slate-400">Total de Filmes</p>
                  <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {overview?.moviesCount ?? mediaList.filter((m) => m.mediaType === 'movie').length}
                  </p>
                  <p className="text-[11px] text-emerald-400">Longas-metragens ativas</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-2">
                  <p className="text-xs text-slate-400">Total de Séries</p>
                  <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {overview?.seriesCount ?? mediaList.filter((m) => m.mediaType === 'series').length}
                  </p>
                  <p className="text-[11px] text-blue-400">Com temporadas e episódios</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-2">
                  <p className="text-xs text-slate-400">Total de Animes</p>
                  <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {overview?.animeCount ?? mediaList.filter((m) => m.mediaType === 'anime').length}
                  </p>
                  <p className="text-[11px] text-purple-400">Séries nipónicas e animadas</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-2">
                  <p className="text-xs text-slate-400">Fontes de Vídeo Ativas</p>
                  <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {overview?.activeSourcesCount ?? overview?.sourcesCount ?? 0}
                  </p>
                  <p className="text-[11px] text-amber-400">Streams testados e operacionais</p>
                </div>
              </div>

              <div className="border-t border-white/10 pt-6 space-y-4">
                <h3 className="font-display text-base font-semibold text-white">
                  Distribuição e Saúde da Base de Dados
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-1">
                    <p className="text-slate-400">Episódios Registados</p>
                    <p className="text-lg font-bold text-white tabular-nums">{overview?.episodesCount ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-1">
                    <p className="text-slate-400">Solicitações de Utilizadores</p>
                    <p className="text-lg font-bold text-white tabular-nums">{overview?.requestsCount ?? 0} ({overview?.pendingRequestsCount ?? 0} pendentes)</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-1">
                    <p className="text-slate-400">Uploads e Ficheiros</p>
                    <p className="text-lg font-bold text-white tabular-nums">{overview?.uploadsCount ?? 0} ficheiros</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="space-y-6 sm:space-y-8">
            {(overview?.pendingRequestsCount ?? 0) > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <Inbox className="h-5 w-5 text-amber-400 shrink-0" />
                  <p className="text-amber-100 leading-relaxed">
                    Recebeu{' '}
                    <strong className="text-white tabular-nums">
                      {overview?.pendingRequestsCount}
                    </strong>{' '}
                    solicitação(ões) de utilizadores a aguardar análise.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Abrir Solicitações
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  tab: 'sources' as AdminTab,
                  title: 'Motor de Fontes',
                  value: `${overview?.activeSourcesCount ?? 0} / ${overview?.sourcesCount ?? 0}`,
                  detail: 'Fontes ativas · Analisador inteligente & extrator de episódios',
                },
                {
                  tab: 'catalog' as AdminTab,
                  title: 'Catálogo, Séries & Animes',
                  value: `${overview?.mediaCount ?? mediaList.length}`,
                  detail: `${overview?.moviesCount ?? 0} filmes · ${overview?.seriesCount ?? 0} séries · ${overview?.animeCount ?? 0} animes · ${overview?.episodesCount ?? 0} episódios`,
                },
                {
                  tab: 'uploads' as AdminTab,
                  title: 'Uploads Multimédia',
                  value: `${overview?.uploadsCount ?? 0}`,
                  detail: 'Vídeos, legendas SRT/VTT, posters e capas armazenadas',
                },
                {
                  tab: 'requests' as AdminTab,
                  title: 'Solicitações de Utilizadores',
                  value: `${overview?.pendingRequestsCount ?? 0} pendentes`,
                  detail: `${overview?.requestsCount ?? 0} pedidos totais · Aprovação e conversão direta`,
                },
                {
                  tab: 'ads' as AdminTab,
                  title: 'Gestor de Anúncios',
                  value: `${overview?.activeAdsCount ?? 0} ativos`,
                  detail: `${overview?.adsCount ?? 0} configurados · Banners, Pop Under e Link direto`,
                },
                {
                  tab: 'settings' as AdminTab,
                  title: 'Downloads & API Embed',
                  value: overview?.downloadsGlobalEnabled ? 'Downloads ON' : 'Downloads OFF',
                  detail: 'Controlo global de downloads, domínio Embed e limites',
                },
              ].map((card) => (
                <button
                  key={card.tab}
                  type="button"
                  onClick={() => setActiveTab(card.tab)}
                  className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 text-left hover:border-amber-500/40 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-400">
                        {card.title}
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
                    </div>
                    <p className="font-display text-2xl font-bold text-white tabular-nums">
                      {card.value}
                    </p>
                  </div>
                  <p className="mt-4 text-xs text-slate-400 leading-relaxed">
                    {card.detail}
                  </p>
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Atalhos Rápidos da Administração
              </h2>
              <div className="flex flex-wrap gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('sources')}
                  className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Analisar Nova Fonte
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-white hover:border-white/25"
                >
                  Adicionar Filme / Série / Anime
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('uploads')}
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-white hover:border-white/25"
                >
                  Carregar Vídeo ou Legenda
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-white hover:border-white/25"
                >
                  Rever Solicitações
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ads')}
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-white hover:border-white/25"
                >
                  Gerir Anúncios
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-white hover:border-white/25"
                >
                  Configurar Downloads & Embed
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sources' && (
          <AdminSourcesTab
            mediaList={mediaList}
            onRefreshAll={loadAdminData}
            onWatchInSite={onWatchMedia}
          />
        )}
        {activeTab === 'sources-library' && (
          <AdminSourcesLibraryTab onRefreshAll={loadAdminData} />
        )}
        {activeTab === 'tmdb-notifications' && (
          <AdminTmdbNotificationsTab
            onRefreshAll={loadAdminData}
            onUpdatesCountChange={setTmdbUpdatesCount}
            onSelectTitleForSource={() => {
              setActiveTab('sources');
            }}
          />
        )}
        {activeTab === 'catalog' && (
          <AdminCatalogTab
            mediaList={mediaList}
            tmdbConfigured={Boolean(settings?.tmdbConfigured)}
            onRefreshAll={loadAdminData}
            onWatchMedia={
              onWatchMedia ? (id) => onWatchMedia(id) : undefined
            }
          />
        )}
        {activeTab === 'uploads' && (
          <AdminUploadsTab
            mediaList={mediaList}
            maxFileSizeMb={settings?.uploads?.maxFileSizeMb || 500}
            onRefreshAll={loadAdminData}
          />
        )}
        {activeTab === 'requests' && (
          <AdminRequestsTab mediaList={mediaList} onRefreshAll={loadAdminData} />
        )}
        {activeTab === 'ads' && (
          <AdminAdsTab settings={settings} onRefreshAll={loadAdminData} />
        )}
        {activeTab === 'players' && (
          <AdminPlayersTab
            settings={settings}
            mediaList={mediaList}
            onRefreshAll={loadAdminData}
          />
        )}
        {activeTab === 'backup' && (
          <AdminBackupTab onRefreshAll={loadAdminData} />
        )}
        {activeTab === 'settings' && (
          <AdminSettingsTab settings={settings} onRefreshAll={loadAdminData} />
        )}
      </div>
    </div>
  );
};
