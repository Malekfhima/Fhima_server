import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileArchive,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Lock,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../../api/client';
import { FileEntryDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

type PendingAction =
  | { type: 'upload'; files: File[] }
  | { type: 'mkdir'; name: string }
  | { type: 'delete'; entry: FileEntryDto }
  | null;

export function FilesView() {
  const [currentPath, setCurrentPath] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const files = useApiData(() => api.getFiles(currentPath), [currentPath]);
  const entries = files.data?.data ?? [];
  const displayPath =
    typeof files.data?.meta?.path === 'string' ? files.data.meta.path : currentPath || '/';
  const targetPath = typeof files.data?.meta?.path === 'string' ? files.data.meta.path : currentPath;

  const visible = useMemo(() => {
    if (!searchQuery.trim()) return entries;
    const q = searchQuery.toLowerCase();
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [entries, searchQuery]);

  const segments = displayPath.split('/').filter(Boolean);

  const reload = () => files.reload();

  const download = async (entry: FileEntryDto) => {
    setFeedback(null);
    try {
      const blob = await api.downloadFile(entry.full_path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    }
  };

  const execute = async (action: PendingAction) => {
    if (!action) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (action.type === 'upload') {
        const saved = await api.uploadFiles(targetPath, action.files);
        setFeedback({ tone: 'success', message: `${saved.length} fichier(s) envoyé(s).` });
      } else if (action.type === 'mkdir') {
        await api.createFolder(targetPath, action.name);
        setFeedback({ tone: 'success', message: `Dossier « ${action.name} » créé.` });
        setNewFolderName('');
      } else {
        await api.deleteFile(action.entry.full_path);
        setFeedback({ tone: 'success', message: `« ${action.entry.name} » supprimé.` });
      }
      reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const stageFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const filesArray = Array.from(list);
    setPending({ type: 'upload', files: filesArray });
  };

  const modalTitle =
    pending?.type === 'upload'
      ? 'Envoyer des fichiers ?'
      : pending?.type === 'mkdir'
        ? 'Créer un dossier ?'
        : pending?.type === 'delete'
          ? 'Supprimer cet élément ?'
          : '';
  const modalTarget =
    pending?.type === 'upload'
      ? `${targetPath || '/'} · ${pending.files.map((f) => f.name).join(', ')}`
      : pending?.type === 'mkdir'
        ? `${targetPath || '/'}/${pending.name}`
        : pending?.type === 'delete'
          ? pending.entry.full_path
          : '';
  const modalConsequence =
    pending?.type === 'upload'
      ? 'Conséquence : les fichiers sont écrits dans le dossier courant. Un nom déjà présent provoque une erreur. L’envoi est inscrit au journal d’audit.'
      : pending?.type === 'mkdir'
        ? 'Conséquence : un nouveau dossier est créé dans le dossier courant. L’action est inscrite au journal d’audit.'
        : pending?.type === 'delete'
          ? `Conséquence : suppression définitive de « ${pending.entry.name} ». L’action est inscrite au journal d’audit.`
          : '';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Fichiers
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Explorateur confiné au dossier <span className="font-mono">UPLOADS_ROOT</span>. Chaque envoi et
            suppression est inscrit au journal d&apos;audit.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Lock className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span>GET /api/v1/files</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            stageFiles(e.dataTransfer.files);
          }}
          className={`p-gutter-md lg:p-gutter-lg rounded border border-dashed flex flex-col gap-gutter-sm transition-colors duration-state-change ${
            isDragging
              ? 'bg-light-primary-container/40 dark:bg-dark-primary-container/40 border-accent'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
          }`}
        >
          <div className="flex items-center gap-gutter-sm">
            <UploadCloud className="w-5 h-5 text-accent" aria-hidden="true" />
            <span className="font-title text-title-sm">Envoyer des fichiers</span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
            Destination : <span className="font-mono">{targetPath || '/'}</span>
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              stageFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40"
            >
              <FilePlus className="w-4 h-4" aria-hidden="true" />
              <span>Sélectionner des fichiers</span>
            </button>
          </div>
        </div>

        <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <span className="font-title text-title-sm">Créer un dossier</span>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="folder-name" className="font-label text-label-sm">
              Nom du dossier (lettres, chiffres, point, tiret, underscore)
            </label>
            <input
              id="folder-name"
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              maxLength={64}
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm"
            />
          </div>
          <div>
            <button
              type="button"
              disabled={submitting || newFolderName.trim() === ''}
              onClick={() => setPending({ type: 'mkdir', name: newFolderName.trim() })}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span>Créer le dossier</span>
            </button>
          </div>
        </div>
      </section>

      <section className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-md">
          <nav aria-label="Chemin courant" className="flex flex-wrap items-center gap-gutter-xs font-mono text-mono-md">
            <button
              type="button"
              onClick={() => setCurrentPath('')}
              className={segments.length === 0 ? 'text-light-on-surface dark:text-dark-on-surface' : 'text-accent hover:underline'}
            >
              Racine
            </button>
            {segments.map((seg, i) => {
              const target = `/${segments.slice(0, i + 1).join('/')}`;
              const isLast = i === segments.length - 1;
              return (
                <React.Fragment key={target}>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">/</span>
                  {isLast ? (
                    <span className="text-light-on-surface dark:text-dark-on-surface">{seg}</span>
                  ) : (
                    <button type="button" onClick={() => setCurrentPath(target)} className="text-accent hover:underline">
                      {seg}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          <div className="relative">
            <Search
              className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer dans ce dossier..."
              className="pl-8 pr-3 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant font-body text-body-sm focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="p-gutter-sm lg:p-gutter-md">
          {files.loading ? (
            <LoadingState label="Chargement du dossier…" />
          ) : files.error ? (
            <ErrorState message={files.error} onRetry={reload} />
          ) : entries.length === 0 ? (
            <EmptyState message="Ce dossier est vide." />
          ) : visible.length === 0 ? (
            <EmptyState message="Aucun élément ne correspond au filtre." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Nom</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Taille</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Droits</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Modifié</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {visible.map((entry) => (
                    <tr key={entry.id} className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        {entry.is_folder ? (
                          <button
                            type="button"
                            onClick={() => setCurrentPath(entry.full_path)}
                            className="flex items-center gap-gutter-sm font-mono text-mono-sm text-accent hover:underline"
                          >
                            <Folder className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>
                              {entry.name}
                              {typeof entry.item_count === 'number' ? ` (${entry.item_count})` : ''}
                            </span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                            {entry.kind === 'archive' ? (
                              <FileArchive className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" aria-hidden="true" />
                            ) : (
                              <FileText className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" aria-hidden="true" />
                            )}
                            <span>{entry.name}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {entry.is_folder ? '—' : entry.size_label}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {entry.permissions}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {formatDateTimeFr(entry.modified)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-gutter-xs">
                          {!entry.is_folder && (
                            <button
                              type="button"
                              onClick={() => void download(entry)}
                              aria-label={`Télécharger ${entry.name}`}
                              className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPending({ type: 'delete', entry })}
                            aria-label={`Supprimer ${entry.name}`}
                            className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger hover:bg-light-error-container dark:hover:bg-dark-error-container"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        open={pending !== null}
        icon={<Trash2 className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />}
        title={modalTitle}
        target={modalTarget}
        consequence={modalConsequence}
        confirmLabel={submitting ? 'Traitement…' : 'Confirmer'}
        tone={pending?.type === 'delete' ? 'danger' : 'primary'}
        onConfirm={() => {
          const action = pending;
          setPending(null);
          void execute(action);
        }}
        onClose={() => setPending(null)}
      />
    </>
  );
}
