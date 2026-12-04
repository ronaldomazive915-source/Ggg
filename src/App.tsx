import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Code2,
  Database,
  Film,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  Play,
  Send,
  Shield,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RequestModal, RequestPrefill } from './components/RequestModal';
import type { AdminTab } from './pages/AdminDashboard';
import { CatalogPage, CatalogTypeFilter } from './pages/CatalogPage';
import { MediaItem } from './types/vagaplay';

const AdminDashboard = lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const EmbedDocsPage = lazy(() =>
  import('./pages/EmbedDocsPage').then((m) => ({ default: m.EmbedDocsPage }))
);
const EmbedViewPage = lazy(() =>
  import('./pages/EmbedViewPage').then((m) => ({ default: m.EmbedViewPage }))
);
const WatchPage = lazy(() =>
  import('./pages/WatchPage').then((m) => ({ default: m.WatchPage }))
);

const RouteFallback = () => (
  <div className="flex min-h-[45vh] items-center justify-center">
    <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
  </div>
);

type AppRoute =
  | { view: 'catalog' }
  | {
      view: 'watch';
      slug: string;
      sourceId?: number | null;
      episodeId?: number | null;
    }
  | { view: 'embed'; path: string }
  | { view: 'embed-docs' }
  | { view: 'admin'; tab?: AdminTab };

function parseLocation(pathname: string, search = ''): AppRoute {
  if (pathname.startsWith('/embed')) {
    return { view: 'embed', path: pathname };
  }
  if (pathname.startsWith('/admin')) {
    const params = new URLSearchParams(search);
    const tab = params.get('tab') as AdminTab | null;
    return { view: 'admin', tab: tab || undefined };
  }
  if (pathname.startsWith('/watch/')) {
    const params = new URLSearchParams(search);
    const sId = params.get('sourceId');
    const eId = params.get('episodeId');
    return {
      view: 'watch',
      slug: decodeURIComponent(pathname.replace('/watch/', '')),
      sourceId: sId ? Number(sId) : null,
      episodeId: eId ? Number(eId) : null,
    };
  }
  if (pathname === '/docs/embed') {
    return { view: 'embed-docs' };
  }
  if (pathname === '/admin') {
    return { view: 'admin' };
  }
  return { view: 'catalog' };
}

function VagaPlayShell() {
  const { isAdmin, signOut } = useAuth();
  const [route, setRoute] = useState<AppRoute>(() =>
    parseLocation(window.location.pathname, window.location.search)
  );
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [requestPrefill, setRequestPrefill] = useState<RequestPrefill | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<CatalogTypeFilter>('all');
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useEffect(() => {
    if (!confirmSignOut) return;
    const t = window.setTimeout(() => setConfirmSignOut(false), 4500);
    return () => window.clearTimeout(t);
  }, [confirmSignOut]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocation(window.location.pathname, window.location.search));
      setMenuOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string) => {
    const fullCurrent = window.location.pathname + window.location.search;
    if (fullCurrent !== path) {
      window.history.pushState({}, '', path);
    }
    const [p, qs] = path.split('?');
    setRoute(parseLocation(p, qs ? `?${qs}` : ''));
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (route.view === 'embed') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <EmbedViewPage rawPath={route.path} />
      </Suspense>
    );
  }

  const handleWatch = (item: MediaItem) => {
    navigate(`/watch/${encodeURIComponent(item.slug || String(item.id))}`);
  };

  const handleWatchMediaId = (
    mediaItemId: number,
    sourceId?: number,
    episodeId?: number | null
  ) => {
    const params = new URLSearchParams();
    if (sourceId) params.set('sourceId', String(sourceId));
    if (episodeId) params.set('episodeId', String(episodeId));
    const qs = params.toString();
    navigate(`/watch/${mediaItemId}${qs ? `?${qs}` : ''}`);
  };

  const handleOpenRequest = (prefill?: RequestPrefill) => {
    setRequestPrefill(prefill || null);
    setRequestModalOpen(true);
    setMenuOpen(false);
  };

  const handleBrowseCategory = (filter: CatalogTypeFilter) => {
    setCatalogFilter(filter);
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#090B10] text-[#F1F5F9] overflow-x-clip">
      {/* EmbedMovies-Inspired Compact Sticky Top Bar (Mobile Safe <= 56px) */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#090B10]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1360px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
          {/* Left: Hamburger Button (Mobile Only) + Brand Lockup */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
              className="flex lg:hidden h-10 w-10 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/10 bg-[#111520] text-slate-200 hover:border-blue-500/50 hover:text-white transition-colors"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                handleBrowseCategory('all');
              }}
              className="flex items-center gap-2 font-display text-base sm:text-xl font-bold tracking-tight text-white whitespace-nowrap"
            >
              <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-md shadow-blue-600/30">
                <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current ml-0.5" />
              </span>
              <span>VagaPlay</span>
            </a>
          </div>

          {/* Center Desktop Links (Matching EmbedMovies Top Bar - No desktop hamburger) */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium">
            <button
              type="button"
              onClick={() => handleBrowseCategory('all')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'catalog' && catalogFilter === 'all'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-blue-400" />
              Início
            </button>
            <button
              type="button"
              onClick={() => handleBrowseCategory('movie')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'catalog' && catalogFilter === 'movie'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Film className="h-4 w-4 text-blue-400" />
              Filmes
            </button>
            <button
              type="button"
              onClick={() => handleBrowseCategory('series')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'catalog' && catalogFilter === 'series'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Tv className="h-4 w-4 text-blue-400" />
              Séries
            </button>
            <button
              type="button"
              onClick={() => handleBrowseCategory('anime')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'catalog' && catalogFilter === 'anime'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="h-4 w-4 text-blue-400" />
              Animes
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin?tab=sources-library')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'admin'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Database className="h-4 w-4 text-emerald-400" />
              Biblioteca de Fontes
            </button>
            <button
              type="button"
              onClick={() => navigate('/docs/embed')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'embed-docs'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="h-4 w-4 text-purple-400" />
              Documentação
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                route.view === 'admin'
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shield className="h-4 w-4 text-amber-400" />
              Painel Admin
            </button>
          </nav>

          {/* Right: Admin shortcut (always visible for all users) */}
          <div className="flex items-center gap-2 shrink-0">
            {route.view !== 'admin' && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-colors"
              >
                <Shield className="h-3.5 w-3.5" />
                {isAdmin ? 'Área Admin' : 'Entrar Admin'}
              </button>
            )}
            {isAdmin && (
              <>
                {confirmSignOut ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmSignOut(false);
                        void signOut();
                      }}
                      className="rounded-xl bg-rose-600 px-2.5 sm:px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
                    >
                      Confirmar Sair
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSignOut(false)}
                      className="rounded-xl border border-white/10 bg-[#111520] px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 transition-colors whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSignOut(true)}
                    className="rounded-xl border border-white/10 bg-[#111520] px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
                  >
                    Sair
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Animated Hamburger Navigation Drawer (Desktop & Mobile) */}
      <AnimatePresence>
        {menuOpen && (
          <div className="fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between border-r border-white/10 bg-[#0D1017] p-4 sm:p-5 shadow-2xl overflow-y-auto"
            >
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                      <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                    </span>
                    <span className="font-display text-lg font-bold text-white">
                      VagaPlay
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    aria-label="Fechar menu"
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Section 1: Catálogo */}
                <div className="space-y-1">
                  <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Catálogo
                  </p>
                  <button
                    type="button"
                    onClick={() => handleBrowseCategory('all')}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      route.view === 'catalog' && catalogFilter === 'all'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Home className="h-4 w-4 shrink-0" />
                    Início / Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBrowseCategory('movie')}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      route.view === 'catalog' && catalogFilter === 'movie'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Film className="h-4 w-4 shrink-0" />
                    Filmes
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBrowseCategory('series')}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      route.view === 'catalog' && catalogFilter === 'series'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Tv className="h-4 w-4 shrink-0" />
                    Séries
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBrowseCategory('anime')}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      route.view === 'catalog' && catalogFilter === 'anime'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-4 w-4 shrink-0" />
                    Animes
                  </button>
                </div>

                {/* Section 2: Comunidade & API */}
                <div className="space-y-1">
                  <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Utilizador & Integração
                  </p>
                  <button
                    type="button"
                    onClick={() => handleOpenRequest()}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/[0.05] hover:text-white transition-colors"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    Solicitar Conteúdo
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/docs/embed')}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      route.view === 'embed-docs'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <Code2 className="h-4 w-4 shrink-0" />
                    API Embed
                  </button>
                </div>

                {/* Section 3: Admin shortcut when already authenticated */}
                {isAdmin && (
                  <div className="space-y-1 border-t border-white/[0.08] pt-4">
                    <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-blue-400">
                      Administração
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/admin')}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        route.view === 'admin' && (!route.tab || route.tab === 'overview')
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'text-slate-200 hover:bg-white/[0.05]'
                      }`}
                    >
                      <Shield className="h-4 w-4 shrink-0" />
                      Painel Administrativo
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/admin?tab=sources-library')}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        route.view === 'admin' && route.tab === 'sources-library'
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'text-slate-200 hover:bg-white/[0.05]'
                      }`}
                    >
                      <Database className="h-4 w-4 text-blue-400 shrink-0" />
                      Biblioteca de Fontes
                    </button>
                    {confirmSignOut ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmSignOut(false);
                            setMenuOpen(false);
                            void signOut();
                          }}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 transition-colors"
                        >
                          <LogOut className="h-4 w-4 shrink-0" />
                          Confirmar Sair
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSignOut(false)}
                          className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 transition-colors"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSignOut(true)}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-300 hover:bg-rose-500/10 transition-colors"
                      >
                        <LogOut className="h-4 w-4 shrink-0" />
                        Sair da Administração
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.08] pt-4 text-[11px] text-slate-500">
                VagaPlay · Player Inteligente Independente
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Viewport */}
      <main className="mx-auto w-full min-w-0 max-w-[1360px] flex-1 px-3 sm:px-6 lg:px-8 pt-4 sm:pt-8">
        <Suspense fallback={<RouteFallback />}>
          {route.view === 'catalog' && (
            <CatalogPage
              onWatch={handleWatch}
              onOpenRequest={handleOpenRequest}
              onOpenEmbedDocs={() => navigate('/docs/embed')}
              typeFilter={catalogFilter}
              onTypeFilterChange={setCatalogFilter}
              onAdminSecretCode={() => navigate('/admin')}
            />
          )}
          {route.view === 'watch' && (
            <WatchPage
              mediaIdOrSlug={route.slug}
              initialSourceId={route.sourceId}
              initialEpisodeId={route.episodeId}
              onBack={() => navigate('/')}
              onOpenEmbedDocs={() => navigate('/docs/embed')}
              onOpenRequest={handleOpenRequest}
            />
          )}
          {route.view === 'embed-docs' && (
            <EmbedDocsPage
              onWatchMedia={(slug) => navigate(`/watch/${encodeURIComponent(slug)}`)}
            />
          )}
          {route.view === 'admin' && (
            <AdminDashboard
              initialTab={route.tab}
              onViewSite={(filter) => handleBrowseCategory(filter || 'all')}
              onWatchMedia={handleWatchMediaId}
            />
          )}
        </Suspense>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.06] py-5 px-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1360px] flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <span>VagaPlay — Plataforma Independente de Reprodução Multimédia</span>
          <div className="flex items-center gap-5">
            <a
              href="/docs/embed"
              onClick={(e) => {
                e.preventDefault();
                navigate('/docs/embed');
              }}
              className="hover:text-slate-300 transition-colors"
            >
              Documentação API
            </a>
            <button
              type="button"
              onClick={() => handleOpenRequest()}
              className="hover:text-slate-300 transition-colors"
            >
              Solicitar Conteúdo
            </button>
          </div>
        </div>
      </footer>

      <RequestModal
        isOpen={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
        prefill={requestPrefill}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <VagaPlayShell />
    </AuthProvider>
  );
}
