import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SystemSettingsState } from '../../types/vagaplay';

interface AdminSettingsTabProps {
  settings: SystemSettingsState | null;
  onRefreshAll: () => void;
}

export const AdminSettingsTab: React.FC<AdminSettingsTabProps> = ({
  settings,
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();
  const [globalDownloads, setGlobalDownloads] = useState(true);
  const [tokenTtl, setTokenTtl] = useState('15');
  const [embedDomain, setEmbedDomain] = useState('');
  const [allowAllOrigins, setAllowAllOrigins] = useState(true);
  const [autoplayDefault, setAutoplayDefault] = useState(false);
  const [maxUploadMb, setMaxUploadMb] = useState('500');
  const [playerAdCooldownSeconds, setPlayerAdCooldownSeconds] = useState('30');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [passSaving, setPassSaving] = useState(false);
  const [passNotice, setPassNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setGlobalDownloads(settings.downloads.globalEnabled);
      setTokenTtl(String(settings.downloads.tokenTtlMinutes));
      setEmbedDomain(settings.embed.domain || '');
      setAllowAllOrigins(settings.embed.allowAllOrigins);
      setAutoplayDefault(settings.embed.autoplayDefault);
      setMaxUploadMb(String(settings.uploads.maxFileSizeMb));
      setPlayerAdCooldownSeconds(
        String(settings.ads?.playerAdCooldownSeconds || 30)
      );
    }
  }, [settings]);

  const saveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);

    try {
      await Promise.all([
        authFetch('/api/admin/settings/downloads', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            globalEnabled: globalDownloads,
            tokenTtlMinutes: Math.max(1, Number(tokenTtl) || 15),
          }),
        }),
        authFetch('/api/admin/settings/embed', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            domain: embedDomain.trim(),
            allowAllOrigins,
            autoplayDefault,
          }),
        }),
        authFetch('/api/admin/settings/uploads', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            maxFileSizeMb: Math.max(10, Number(maxUploadMb) || 500),
            allowedFormats: ['mp4', 'webm', 'mkv', 'vtt', 'srt', 'jpg', 'png', 'webp'],
          }),
        }),
        authFetch('/api/admin/settings/ads', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerAdCooldownSeconds: Math.max(
              1,
              Math.min(3600, Number(playerAdCooldownSeconds) || 30)
            ),
          }),
        }),
      ]);

      setSavedNotice('Configurações do sistema guardadas.');
      onRefreshAll();
    } catch {
      setSavedNotice('Erro de ligação ao guardar configurações.');
    }
  };

  return (
    <>
    <form onSubmit={saveAll} className="space-y-6 max-w-3xl">
      {/* Global Download Control */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Controlo Global de Downloads
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Se desativado, o botão de download desaparece imediatamente de toda a interface pública, respeitando a hierarquia global sobre configurações individuais.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold">
            <input
              type="checkbox"
              checked={globalDownloads}
              onChange={(e) => setGlobalDownloads(e.target.checked)}
              className="accent-amber-500 h-4 w-4"
            />
            <span className={globalDownloads ? 'text-emerald-400' : 'text-slate-400'}>
              {globalDownloads ? 'Ativo' : 'Desativado'}
            </span>
          </label>
        </div>

        <div className="max-w-xs text-xs">
          <label className="block text-slate-400 mb-1">
            Validade dos links temporários seguros (minutos)
          </label>
          <input
            type="number"
            min={1}
            max={1440}
            value={tokenTtl}
            onChange={(e) => setTokenTtl(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white tabular-nums"
          />
        </div>
      </section>

      {/* Embed API Domain */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Servidor e Domínio da API de Embed (VagaPlay)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Configure o endereço de servidor oficial apresentado na documentação pública e nos snippets iframe incorporados (ex.: https://vagaplay.stream).
          </p>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Domínio oficial do servidor VagaPlay</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={embedDomain}
                onChange={(e) => setEmbedDomain(e.target.value)}
                placeholder="https://vagaplay.stream"
                className="flex-1 rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[11px] text-slate-400 mr-1">Sugestões:</span>
              {['https://vagaplay.stream', 'https://vagaplay.site', 'https://vagaplay.app', 'https://vagaplay.tv'].map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEmbedDomain(preset)}
                    className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 hover:bg-white/15 text-[11px] font-mono text-blue-400 transition-colors"
                  >
                    {preset}
                  </button>
                )
              )}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoplayDefault}
              onChange={(e) => setAutoplayDefault(e.target.checked)}
              className="accent-amber-500"
            />
            Permitir autoplay por defeito nos embeds externos
          </label>
        </div>
      </section>

      {/* Uploads & Integrations */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          Armazenamento & Integrações
        </h2>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">
              Limite máximo por upload (MB)
            </label>
            <input
              type="number"
              min={10}
              max={2048}
              value={maxUploadMb}
              onChange={(e) => setMaxUploadMb(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">
              Motor de Metadados TMDB (Servidor)
            </label>
            <div className="rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-slate-300">
              {settings?.tmdbConfigured
                ? 'TMDB_API_KEY ativa no backend'
                : 'Defina TMDB_API_KEY nos Secrets do ambiente'}
            </div>
          </div>
        </div>
      </section>

      {/* Player Ads Timing */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Tempo de Anúncio Dentro do Player
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Quando existir um anúncio ativo, clicar em qualquer lado dentro do player abre o anúncio e reativa-se automaticamente após este intervalo em segundos (padrão: 30s).
          </p>
        </div>

        <div className="max-w-xs text-xs">
          <label className="block text-slate-400 mb-1">
            Intervalo para reabrir anúncio no player (segundos)
          </label>
          <input
            type="number"
            min={1}
            max={3600}
            value={playerAdCooldownSeconds}
            onChange={(e) => setPlayerAdCooldownSeconds(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white tabular-nums"
          />
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        {savedNotice ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {savedNotice}
          </span>
        ) : (
          <span />
        )}
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
        >
          <Save className="h-4 w-4" />
          Guardar Configurações
        </button>
      </div>
    </form>

    <section className="mt-6 max-w-3xl rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
      <div className="flex items-center gap-2.5">
        <KeyRound className="h-5 w-5 text-amber-400" />
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Palavra-passe da Área Administrativa
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Defina ou altere aqui a sua palavra-passe pessoal de administrador (mínimo 6 caracteres). Funciona imediatamente no ecrã de entrada com o e-mail autorizado.
          </p>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-slate-400 mb-1">Nova palavra-passe</label>
          <input
            type="password"
            value={newAdminPass}
            onChange={(e) => setNewAdminPass(e.target.value)}
            placeholder="Mínimo 6 caracteres"
            className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
          />
        </div>
        <div>
          <label className="block text-slate-400 mb-1">Confirmar palavra-passe</label>
          <input
            type="password"
            value={confirmAdminPass}
            onChange={(e) => setConfirmAdminPass(e.target.value)}
            placeholder="Repita a nova palavra-passe"
            className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {passNotice ? (
          <span
            className={`text-xs ${
              passNotice.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {passNotice.text}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={passSaving}
          onClick={async () => {
            setPassNotice(null);
            if (newAdminPass.trim().length < 6) {
              setPassNotice({
                type: 'err',
                text: 'A palavra-passe deve ter pelo menos 6 caracteres.',
              });
              return;
            }
            if (newAdminPass.trim() !== confirmAdminPass.trim()) {
              setPassNotice({
                type: 'err',
                text: 'As palavras-passe não coincidem.',
              });
              return;
            }
            setPassSaving(true);
            try {
              const resp = await authFetch('/api/admin/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: newAdminPass.trim() }),
              });
              const data = await resp.json().catch(() => ({}));
              if (!resp.ok) {
                setPassNotice({
                  type: 'err',
                  text: data.error || 'Não foi possível atualizar a palavra-passe.',
                });
              } else {
                setNewAdminPass('');
                setConfirmAdminPass('');
                setPassNotice({
                  type: 'ok',
                  text: 'Palavra-passe atualizada com sucesso. Já pode usá-la no login.',
                });
              }
            } catch {
              setPassNotice({
                type: 'err',
                text: 'Erro de rede ao guardar palavra-passe.',
              });
            } finally {
              setPassSaving(false);
            }
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
        >
          {passSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Atualizar Palavra-passe
        </button>
      </div>
    </section>
    </>
  );
};
