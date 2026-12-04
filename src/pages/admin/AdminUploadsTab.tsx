import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileVideo,
  RotateCcw,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MediaItem, MediaUpload } from '../../types/vagaplay';

interface AdminUploadsTabProps {
  mediaList: MediaItem[];
  maxFileSizeMb: number;
  onRefreshAll: () => void;
}

export const AdminUploadsTab: React.FC<AdminUploadsTabProps> = ({
  mediaList,
  maxFileSizeMb,
  onRefreshAll,
}) => {
  const { authFetch, getAuthToken } = useAuth();
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const [uploads, setUploads] = useState<MediaUpload[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [assetType, setAssetType] = useState<
    'video' | 'subtitle' | 'poster' | 'backdrop' | 'thumbnail'
  >('video');
  const [mediaItemId, setMediaItemId] = useState('');
  const [episodeId, setEpisodeId] = useState('');
  const [autoAttach, setAutoAttach] = useState(true);
  const [downloadable, setDownloadable] = useState(true);
  const [quality, setQuality] = useState('1080p');
  const [language, setLanguage] = useState('PT-PT');

  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<
    'idle' | 'uploading' | 'done' | 'error' | 'cancelled'
  >('idle');
  const [message, setMessage] = useState('');

  const loadUploads = async () => {
    const resp = await authFetch('/api/admin/uploads');
    if (resp.ok) {
      const data = await resp.json();
      setUploads(data.uploads || []);
    }
  };

  useEffect(() => {
    loadUploads();
  }, []);

  const selectedMedia = mediaList.find((m) => String(m.id) === mediaItemId);

  const startUpload = async () => {
    if (!selectedFile) return;

    const maxBytes = maxFileSizeMb * 1024 * 1024;
    if (selectedFile.size > maxBytes) {
      setStatus('error');
      setMessage(`O ficheiro excede o limite configurado de ${maxFileSizeMb} MB.`);
      return;
    }

    setStatus('uploading');
    setProgress(0);
    setMessage('');

    const token = await getAuthToken();
    const formData = new FormData();
    formData.append('assetType', assetType);
    if (mediaItemId) formData.append('mediaItemId', mediaItemId);
    if (episodeId) formData.append('episodeId', episodeId);
    formData.append('autoAttach', String(autoAttach));
    formData.append('downloadable', String(downloadable));
    formData.append('quality', quality);
    formData.append('language', language);
    formData.append('file', selectedFile);

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        setProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setStatus('done');
        setMessage('Upload concluído e processado com sucesso.');
        loadUploads();
        onRefreshAll();
      } else {
        let errText = 'Erro durante o upload.';
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed.error) errText = parsed.error;
        } catch {
          // ignore
        }
        setStatus('error');
        setMessage(errText);
      }
    };

    xhr.onerror = () => {
      setStatus('error');
      setMessage('Falha de rede durante o upload.');
    };

    xhr.onabort = () => {
      setStatus('cancelled');
      setMessage('Upload cancelado pelo administrador.');
    };

    xhr.open('POST', '/api/admin/uploads');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.send(formData);
  };

  const cancelUpload = () => {
    xhrRef.current?.abort();
  };

  const deleteUpload = async (id: number) => {
    await authFetch(`/api/admin/uploads/${id}`, { method: 'DELETE' });
    await loadUploads();
  };

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Upload Direto de Vídeos, Legendas & Imagens
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Suporte para MP4, WebM, MKV, legendas VTT/SRT (conversão automática SRT → WebVTT), posters, capas e thumbnails. Limite atual: {maxFileSizeMb} MB.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Tipo de Ficheiro</label>
            <select
              value={assetType}
              onChange={(e) =>
                setAssetType(
                  e.target.value as
                    | 'video'
                    | 'subtitle'
                    | 'poster'
                    | 'backdrop'
                    | 'thumbnail'
                )
              }
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
            >
              <option value="video">Vídeo (MP4, WebM, MKV)</option>
              <option value="subtitle">Legenda (VTT, SRT)</option>
              <option value="poster">Poster</option>
              <option value="backdrop">Capa / Backdrop</option>
              <option value="thumbnail">Thumbnail de Episódio</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Associar ao Conteúdo</label>
            <select
              value={mediaItemId}
              onChange={(e) => {
                setMediaItemId(e.target.value);
                setEpisodeId('');
              }}
              className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
            >
              <option value="">Apenas armazenar (sem associação)</option>
              {mediaList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          {selectedMedia && selectedMedia.mediaType !== 'movie' && (
            <div>
              <label className="block text-slate-400 mb-1">Episódio (opcional)</label>
              <select
                value={episodeId}
                onChange={(e) => setEpisodeId(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              >
                <option value="">Selecionar episódio...</option>
                {(selectedMedia.episodes || []).map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    T{ep.seasonNumber}E{ep.episodeNumber} — {ep.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {assetType === 'video' && (
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Qualidade</label>
              <input
                type="text"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Idioma</label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={downloadable}
                  onChange={(e) => setDownloadable(e.target.checked)}
                  className="accent-amber-500"
                />
                Permitir download do ficheiro
              </label>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-xl border border-dashed border-white/15 bg-[#0B0D11] p-5">
          <div className="space-y-1">
            <input
              type="file"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] || null);
                setStatus('idle');
                setProgress(0);
              }}
              className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-white/20"
            />
            {selectedFile && (
              <p className="text-xs text-slate-400 tabular-nums">
                {selectedFile.name} · {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {status === 'uploading' ? (
              <button
                type="button"
                onClick={cancelUpload}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300"
              >
                <XCircle className="h-4 w-4" />
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                disabled={!selectedFile}
                onClick={startUpload}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {status === 'error' || status === 'cancelled' ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                {status === 'error' || status === 'cancelled'
                  ? 'Tentar Novamente'
                  : 'Iniciar Upload'}
              </button>
            )}
          </div>
        </div>

        {mediaItemId && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAttach}
              onChange={(e) => setAutoAttach(e.target.checked)}
              className="accent-amber-500"
            />
            Registar automaticamente como fonte/capa no conteúdo selecionado
          </label>
        )}

        {status !== 'idle' && (
          <div className="space-y-2">
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-all duration-200 ${
                  status === 'error' || status === 'cancelled'
                    ? 'bg-rose-500'
                    : status === 'done'
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span
                className={
                  status === 'error' || status === 'cancelled'
                    ? 'text-rose-400'
                    : status === 'done'
                      ? 'text-emerald-400'
                      : 'text-slate-300'
                }
              >
                {status === 'done' && (
                  <CheckCircle2 className="h-3.5 w-3.5 inline mr-1" />
                )}
                {message || `A enviar... ${progress}%`}
              </span>
              <span className="font-mono tabular-nums text-slate-400">{progress}%</span>
            </div>
          </div>
        )}
      </section>

      {/* Uploaded Files Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08]">
          <h3 className="font-display text-base font-semibold text-white">
            Ficheiros Armazenados ({uploads.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Ficheiro</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Tamanho</th>
                <th className="px-4 py-3 font-medium">URL Público</th>
                <th className="px-4 py-3 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {uploads.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium text-white">
                    <FileVideo className="h-3.5 w-3.5 inline mr-1.5 text-amber-400" />
                    {u.fileName}
                  </td>
                  <td className="px-4 py-3 text-slate-300 uppercase">{u.assetType}</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                    {(u.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {u.publicUrl}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => deleteUpload(u.id)}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
