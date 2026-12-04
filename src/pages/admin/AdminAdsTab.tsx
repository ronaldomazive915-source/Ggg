import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Power,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Advertisement, SystemSettingsState } from '../../types/vagaplay';

const AD_TYPE_LABELS: Record<string, string> = {
  pop_under: 'Pop Under',
  direct_link: 'Link direto',
};

interface AdminAdsTabProps {
  settings?: SystemSettingsState | null;
  onRefreshAll?: () => void;
}

export const AdminAdsTab: React.FC<AdminAdsTabProps> = ({
  settings,
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [editingAdId, setEditingAdId] = useState<number | null>(null);
  const [internalName, setInternalName] = useState('');
  const [adType, setAdType] = useState<'pop_under' | 'direct_link'>('direct_link');
  const [codeOrUrl, setCodeOrUrl] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<string>(
    String(settings?.ads?.playerAdCooldownSeconds || 30)
  );
  const [cooldownSaved, setCooldownSaved] = useState(false);

  useEffect(() => {
    if (settings?.ads?.playerAdCooldownSeconds) {
      setCooldownSeconds(String(settings.ads.playerAdCooldownSeconds));
    }
  }, [settings?.ads?.playerAdCooldownSeconds]);

  const loadAds = async () => {
    try {
      const resp = await authFetch('/api/admin/ads');
      if (resp.ok) {
        const data = await resp.json();
        setAds(data.ads || []);
      }
    } catch {
      // Ignore transient network errors when listing ads
    }
  };

  useEffect(() => {
    void loadAds();
  }, []);

  const resetForm = () => {
    setEditingAdId(null);
    setInternalName('');
    setAdType('direct_link');
    setCodeOrUrl('');
    setIsActiveInput(true);
    setErrorMsg(null);
  };

  const startEdit = (ad: Advertisement) => {
    setEditingAdId(ad.id);
    setInternalName(ad.internalName || '');
    setAdType(ad.adType === 'pop_under' ? 'pop_under' : 'direct_link');
    setCodeOrUrl((ad.targetUrl || ad.htmlCode || '').trim());
    setIsActiveInput(ad.isActive !== false);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveCooldown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCooldownSaved(false);
    const secs = Math.max(1, Math.min(3600, Number(cooldownSeconds) || 30));
    try {
      const resp = await authFetch('/api/admin/settings/ads', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerAdCooldownSeconds: secs }),
      });
      if (resp.ok) {
        setCooldownSeconds(String(secs));
        setCooldownSaved(true);
        onRefreshAll?.();
        setTimeout(() => setCooldownSaved(false), 2500);
      }
    } catch {
      setErrorMsg('Erro de ligação ao guardar o tempo.');
    }
  };

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const trimmed = codeOrUrl.trim();
    if (!trimmed) {
      setErrorMsg('Insira um código de anúncio ou URL direta.');
      return;
    }

    try {
      if (editingAdId !== null) {
        const resp = await authFetch(`/api/admin/ads/${editingAdId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            internalName: internalName.trim(),
            adType,
            placement: 'watch_only',
            codeOrUrl: trimmed,
            isActive: isActiveInput,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setErrorMsg(data.error || 'Erro ao atualizar anúncio.');
        } else {
          resetForm();
          setSuccessMsg('Anúncio atualizado com sucesso.');
          await loadAds();
          onRefreshAll?.();
        }
        return;
      }

      const resp = await authFetch('/api/admin/ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          internalName: internalName.trim(),
          adType,
          placement: 'watch_only',
          codeOrUrl: trimmed,
          isActive: isActiveInput,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorMsg(data.error || 'Erro ao criar anúncio.');
      } else {
        resetForm();
        setSuccessMsg('Anúncio guardado com sucesso.');
        await loadAds();
        onRefreshAll?.();
      }
    } catch {
      setErrorMsg('Erro de ligação ao guardar anúncio.');
    }
  };

  const toggleAd = async (ad: Advertisement) => {
    try {
      await authFetch(`/api/admin/ads/${ad.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !ad.isActive }),
      });
      if (editingAdId === ad.id) {
        setIsActiveInput(!ad.isActive);
      }
      await loadAds();
      onRefreshAll?.();
    } catch {
      setErrorMsg('Erro de ligação ao atualizar estado.');
    }
  };

  const deleteAd = async (id: number) => {
    try {
      await authFetch(`/api/admin/ads/${id}`, { method: 'DELETE' });
      if (editingAdId === id) {
        resetForm();
      }
      await loadAds();
      onRefreshAll?.();
    } catch {
      setErrorMsg('Erro de ligação ao eliminar anúncio.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-300">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>
          Os anúncios ativos cobrem toda a área do player (todos os lados) e abrem ao clicar em qualquer ponto dentro do player, reativando-se após o tempo configurado em segundos.
        </span>
      </div>

      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-400" />
          <h2 className="font-display text-base font-semibold text-white">
            Tempo de Reabertura no Player (Segundos)
          </h2>
        </div>
        <form onSubmit={handleSaveCooldown} className="flex flex-wrap items-end gap-3 text-xs">
          <div className="w-56">
            <label className="block text-slate-400 mb-1">
              Intervalo entre cliques no player (seg)
            </label>
            <input
              type="number"
              min={1}
              max={3600}
              value={cooldownSeconds}
              onChange={(e) => setCooldownSeconds(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Save className="h-3.5 w-3.5" />
            Guardar Tempo
          </button>
          {cooldownSaved && (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Atualizado para {cooldownSeconds}s
            </span>
          )}
        </form>
      </section>

      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-white">
            {editingAdId !== null ? 'Editar Anúncio' : 'Configurar Anúncio'}
          </h2>
          {editingAdId !== null && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              Cancelar Edição
            </button>
          )}
        </div>

        <form onSubmit={handleSubmitAd} className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Nome interno *</label>
            <input
              type="text"
              required
              value={internalName}
              onChange={(e) => setInternalName(e.target.value)}
              placeholder="Ex: Pop Under Principal"
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Tipo de propaganda</label>
            <select
              value={adType}
              onChange={(e) =>
                setAdType(e.target.value as 'pop_under' | 'direct_link')
              }
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
            >
              <option value="direct_link">Link direto</option>
              <option value="pop_under">Pop Under</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Estado do anúncio</label>
            <button
              type="button"
              onClick={() => setIsActiveInput((v) => !v)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 font-semibold transition-colors ${
                isActiveInput
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-[#0B0D11] text-slate-400'
              }`}
            >
              <span>{isActiveInput ? 'Ativo no Player' : 'Desativado'}</span>
              <Power className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-slate-400 mb-1">
              Código ou URL do anúncio *
            </label>
            <textarea
              rows={4}
              required
              value={codeOrUrl}
              onChange={(e) => setCodeOrUrl(e.target.value)}
              placeholder={'Cole aqui o código (<script>...</script>, HTML/iframe) ou a URL direta (https://...)'}
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2.5 font-mono text-white resize-y"
            />
          </div>

          {errorMsg && (
            <p className="sm:col-span-3 text-rose-400">{errorMsg}</p>
          )}
          {successMsg && (
            <p className="sm:col-span-3 text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {successMsg}
            </p>
          )}

          <div className="sm:col-span-3 flex justify-end gap-2">
            {editingAdId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0D11] px-4 py-2 font-medium text-slate-300 hover:text-white"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              {editingAdId !== null ? (
                <>
                  <Save className="h-4 w-4" />
                  Guardar Alterações
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Guardar Anúncio
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08]">
          <h3 className="font-display text-base font-semibold text-white">
            Anúncios Registados ({ads.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Nome Interno</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Código / URL</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {ads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Nenhum anúncio configurado. Adicione acima um link direto ou código.
                  </td>
                </tr>
              ) : (
                ads.map((ad) => {
                  const isEditingThis = editingAdId === ad.id;
                  return (
                    <tr
                      key={ad.id}
                      className={
                        isEditingThis ? 'bg-amber-500/[0.06]' : 'hover:bg-white/[0.02]'
                      }
                    >
                      <td className="px-4 py-3 font-medium text-white">
                        {ad.internalName}
                      </td>
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {AD_TYPE_LABELS[ad.adType] || 'Link direto'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 max-w-xs truncate">
                        {ad.targetUrl || ad.htmlCode || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleAd(ad)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                            ad.isActive
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              : 'border-white/10 bg-[#0B0D11] text-slate-400 hover:text-white'
                          }`}
                        >
                          <Power className="h-3 w-3" />
                          {ad.isActive ? 'Ativo' : 'Desativado'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(ad)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors"
                          >
                            <Pencil className="h-3 w-3" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAd(ad.id)}
                            aria-label="Eliminar anúncio"
                            className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0B0D11] p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
