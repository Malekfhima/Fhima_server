import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileArchive,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  FolderUp,
  Pencil,
  Save,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { FileEntryDto, FileTextDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

const MAX_EDIT_BYTES = 1024 * 1024;

type PendingAction =
  | { type: 'upload'; files: File[]; paths: string[]; folder: boolean }
  | { type: 'mkdir'; name: string }
  | { type: 'delete'; entry: FileEntryDto }
  | null;

interface EditState {
  entry: FileEntryDto;
  content: string;
  sha256: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
  conflict: boolean;
}

interface TreeNodeState {
  entries?: FileEntryDto[];
  loading?: boolean;
  error?: string;
}

function canEdit(entry: FileEntryDto): boolean {
  return !entry.is_folder && entry.kind === 'text' && entry.size_bytes < MAX_EDIT_BYTES;
}

function FolderTree({
  currentPath,
  onSelect,
  reloadKey,
}: {
  currentPath: string;
  onSelect: (path: string) => void;
  reloadKey: number;
}) {
  const [nodes, setNodes] = useState<Record<string, TreeNodeState>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async (path: string) => {
    setNodes((prev) => ({ ...prev, [path]: { ...prev[path], loading: true, error: undefined } }));
    try {
      const listing = await api.getFiles(path);
      setNodes((prev) => ({ ...prev, [path]: { entries: listing.data, loading: false } }));
    } catch (err: unknown) {
      setNodes((prev) => ({
        ...prev,
        [path]: { ...prev[path], loading: false, error: errorMessage(err) },
      }));
    }
  }, []);

  useEffect(() => {
    setNodes({});
    setOpen({});
    void load('');
  }, [load, reloadKey]);

  const toggle = (path: string) => {
    const nextOpen = !open[path];
    setOpen((prev) => ({ ...prev, [path]: nextOpen }));
    if (nextOpen && nodes[path]?.entries === undefined && !nodes[path]?.loading) {
      void load(path);
    }
  };

  const renderChildren = (path: string, depth: number): React.ReactNode => {
    const state = nodes[path];
    if (!state) return null;
    if (state.loading && !state.entries) {
      return (
        <div className="pl-4 py-1 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Chargement…
        </div>
      );
    }
    if (state.error) {
      return (
        <button
          type="button"
          onClick={() => void load(path)}
          className="pl-4 py-1 text-left font-body text-body-sm text-danger hover:underline"
        >
          Erreur · réessayer
        </button>
      );
    }
    const folders = (state.entries ?? []).filter((entry) => entry.is_folder);
    if (folders.length === 0) return null;
    return folders.map((folder) => (
      <div key={folder.full_path}>
        <div
          className="flex items-center gap-gutter-xs rounded hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
          style={{ paddingLeft: `${depth * 12}px` }}
        >
          <button
            type="button"
            onClick={() => toggle(folder.full_path)}
            aria-label={open[folder.full_path] ? `Replier ${folder.name}` : `Déplier ${folder.name}`}
            className="p-1 text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            {open[folder.full_path] ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelect(folder.full_path)}
            className={`flex-1 text-left py-1 font-mono text-mono-sm truncate ${
              currentPath === folder.full_path
                ? 'text-accent font-semibold'
                : 'text-light-on-surface dark:text-dark-on-surface'
            }`}
          >
            {folder.name}
          </button>
        </div>
        {open[folder.full_path] && renderChildren(folder.full_path, depth + 1)}
      </div>
    ));
  };

  return (
    <aside
      aria-label="Arborescence des dossiers"
      className="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs max-h-96 overflow-y-auto"
    >
      <button
        type="button"
        onClick={() => onSelect('')}
        className={`text-left px-gutter-xs py-1 rounded font-mono text-mono-sm ${
          currentPath === ''
            ? 'text-accent font-semibold'
            : 'text-light-on-surface dark:text-dark-on-surface'
        }`}
      >
        Racine
      </button>
      {renderChildren('', 1)}
    </aside>
  );
}

export function FilesView() {
  const [currentPath, setCurrentPath] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FileEntryDto[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [listing, setListing] = useState<FileEntryDto[]>([]);
  const [listingLoading, setListingLoading] = useState(true);
  const [listingError, setListingError] = useState<string | null>(null);
  const [listingPath, setListingPath] = useState('');
  const [listingRoot, setListingRoot] = useState('');
  const [listingRelative, setListingRelative] = useState('');
  const [treeVersion, setTreeVersion] = useState(0);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileEntryDto | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  // Seule la dernière demande compte : une réponse lente ne remplace pas le dossier courant.
  const listingRequest = useRef(0);
  const loadListing = useCallback(async (path: string) => {
    const request = ++listingRequest.current;
    setListingLoading(true);
    setListingError(null);
    try {
      const response = await api.getFiles(path);
      if (request !== listingRequest.current) return;
      setListing(response.data);
      setListingPath(typeof response.meta?.path === 'string' ? response.meta.path : path);
      setListingRoot(typeof response.meta?.root === 'string' ? response.meta.root : '');
      setListingRelative(
        typeof response.meta?.relative_path === 'string' ? response.meta.relative_path : ''
      );
    } catch (err: unknown) {
      if (request === listingRequest.current) setListingError(errorMessage(err));
    } finally {
      if (request === listingRequest.current) setListingLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadListing(currentPath);
  }, [currentPath, loadListing]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults(null);
      setSearchError(null);
      setSearchLoading(false);
      return undefined;
    }
    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      api.searchFiles('', query)
        .then((results) => {
          if (!cancelled) setSearchResults(results);
        })
        .catch((err: unknown) => {
          if (!cancelled) setSearchError(errorMessage(err));
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const reload = () => {
    void loadListing(currentPath);
    setTreeVersion((v) => v + 1);
    if (searchQuery.trim()) {
      api.searchFiles('', searchQuery.trim())
        .then(setSearchResults)
        .catch((err: unknown) => setSearchError(errorMessage(err)));
    }
  };

  const targetPath = listingPath || currentPath;
  const relativeSegments = useMemo(
    () => listingRelative.split('/').filter(Boolean),
    [listingRelative]
  );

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

  const openEditor = async (entry: FileEntryDto) => {
    setFeedback(null);
    setEditState({
      entry,
      content: '',
      sha256: '',
      loading: true,
      saving: false,
      error: null,
      conflict: false,
    });
    try {
      const data: FileTextDto = await api.getFileContent(entry.full_path);
      setEditState({
        entry,
        content: data.content,
        sha256: data.sha256,
        loading: false,
        saving: false,
        error: null,
        conflict: false,
      });
    } catch (err: unknown) {
      setEditState(null);
      setFeedback({ tone: 'error', message: errorMessage(err) });
    }
  };

  const saveEditor = async () => {
    if (!editState) return;
    setEditState({ ...editState, saving: true, error: null, conflict: false });
    try {
      await api.saveFileContent(
        editState.entry.full_path,
        editState.content,
        editState.sha256
      );
      setEditState(null);
      setFeedback({ tone: 'success', message: `« ${editState.entry.name} » enregistré.` });
      reload();
    } catch (err: unknown) {
      const conflict = err instanceof ApiError && err.status === 409;
      setEditState((prev) =>
        prev
          ? {
              ...prev,
              saving: false,
              conflict,
              error: errorMessage(err),
            }
          : prev
      );
    }
  };

  const execute = async (action: PendingAction) => {
    if (!action) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (action.type === 'upload') {
        const saved = await api.uploadFiles(targetPath, action.files, action.paths);
        setFeedback({
          tone: 'success',
          message: `${saved.length} ${saved.length > 1 ? 'fichiers envoyés' : 'fichier envoyé'}${action.folder ? ' (dossier)' : ''}.`,
        });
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

  const submitRename = async () => {
    if (!renameTarget) return;
    const newName = renameValue.trim();
    if (!newName) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const updated = await api.renameFile(renameTarget.full_path, newName);
      if (currentPath === renameTarget.full_path) {
        setCurrentPath(updated.full_path);
      }
      setFeedback({ tone: 'success', message: `« ${renameTarget.name} » renommé en « ${updated.name} ».` });
      setRenameTarget(null);
      setRenameValue('');
      reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const stageFiles = (list: FileList | null, isFolder: boolean) => {
    if (!list || list.length === 0) return;
    const filesArray = Array.from(list);
    const paths = filesArray.map((file) => {
      if (!isFolder) return file.name;
      const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      return relative || file.name;
    });
    setPending({ type: 'upload', files: filesArray, paths, folder: isFolder });
  };

  const modalTitle =
    pending?.type === 'upload'
      ? pending.folder
        ? 'Envoyer un dossier ?'
        : 'Envoyer des fichiers ?'
      : pending?.type === 'mkdir'
        ? 'Créer un dossier ?'
        : pending?.type === 'delete'
          ? 'Supprimer cet élément ?'
          : '';
  const modalTarget =
    pending?.type === 'upload'
      ? `${targetPath || '/'} · ${pending.paths.join(', ')}`
      : pending?.type === 'mkdir'
        ? `${targetPath || '/'}/${pending.name}`
        : pending?.type === 'delete'
          ? pending.entry.full_path
          : '';
  const modalConsequence =
    pending?.type === 'upload'
      ? 'Conséquence : les fichiers (et les sous-dossiers éventuels) sont écrits dans le dossier courant. Un nom déjà présent provoque une erreur. Tout élément caché (commençant par « . ») est refusé. L’envoi est inscrit au journal d’audit.'
      : pending?.type === 'mkdir'
        ? 'Conséquence : un nouveau dossier est créé dans le dossier courant. L’action est inscrite au journal d’audit.'
        : pending?.type === 'delete'
          ? `Conséquence : suppression définitive de « ${pending.entry.name} ». L’action est inscrite au journal d’audit.`
          : '';

  const renderActions = (entry: FileEntryDto) => (
    <div className="inline-flex items-center gap-gutter-xs">
      {!entry.is_folder && (
        <button
          type="button"
          onClick={() => void download(entry)}
          aria-label={`Télécharger ${entry.name}`}
          title="Télécharger"
          className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
      {canEdit(entry) && (
        <button
          type="button"
          onClick={() => void openEditor(entry)}
          aria-label={`Ouvrir ${entry.name}`}
          title="Aperçu / modifier"
          className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-accent hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setRenameTarget(entry);
          setRenameValue(entry.name);
        }}
        aria-label={`Renommer ${entry.name}`}
        title="Renommer"
        className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
      >
        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => setPending({ type: 'delete', entry })}
        aria-label={`Supprimer ${entry.name}`}
        title="Supprimer"
        className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger hover:bg-light-error-container dark:hover:bg-dark-error-container"
      >
        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Fichiers"
        description={
          <>
            Explorateur confiné au dossier <span className="font-mono">UPLOADS_ROOT</span> (administrateurs uniquement). Les éléments commençant par « . » sont masqués et refusés.
          </>
        }
        onRefresh={reload}
        refreshing={listingLoading}
      />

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
            stageFiles(e.dataTransfer.files, false);
          }}
          className={`p-gutter-md lg:p-gutter-lg rounded border border-dashed flex flex-col gap-gutter-sm transition-colors duration-state-change ${
            isDragging
              ? 'bg-light-primary-container/40 dark:bg-dark-primary-container/40 border-accent'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
          }`}
        >
          <div className="flex items-center gap-gutter-sm">
            <UploadCloud className="w-5 h-5 text-accent" aria-hidden="true" />
            <span className="font-title text-title-sm">Envoyer des fichiers ou un dossier</span>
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
              stageFiles(e.target.files, false);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              stageFiles(e.target.files, true);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-gutter-sm">
            <button
              type="button"
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40"
            >
              <FilePlus className="w-4 h-4" aria-hidden="true" />
              <span>Sélectionner des fichiers</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40"
            >
              <FolderUp className="w-4 h-4" aria-hidden="true" />
              <span>Sélectionner un dossier</span>
            </button>
          </div>
        </div>

        <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <span className="font-title text-title-sm">Créer un dossier</span>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="folder-name" className="font-label text-label-sm">
              Nom du dossier (lettres, chiffres, point, tiret, underscore ; pas de point initial)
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
              className={currentPath === '' ? 'text-light-on-surface dark:text-dark-on-surface' : 'text-accent hover:underline'}
            >
              Racine
            </button>
            {relativeSegments.map((seg, i) => {
              const prefix = relativeSegments.slice(0, i + 1).join('/');
              const target = listingRoot ? `${listingRoot}/${prefix}` : `/${prefix}`;
              const isLast = i === relativeSegments.length - 1;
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

          <div className="relative w-full sm:w-auto">
            <Search
              className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher dans l'arborescence..."
              aria-label="Rechercher dans les fichiers"
              className="w-full sm:w-72 pl-8 pr-3 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant font-body text-body-sm focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-gutter-md p-gutter-sm lg:p-gutter-md">
          <FolderTree currentPath={currentPath} onSelect={setCurrentPath} reloadKey={treeVersion} />

          <div className="min-w-0">
            {searchQuery.trim() !== '' ? (
              searchLoading ? (
                <LoadingState label="Recherche en cours…" />
              ) : searchError ? (
                <ErrorState message={searchError} onRetry={reload} />
              ) : searchResults && searchResults.length === 0 ? (
                <EmptyState message="Aucun élément ne correspond à la recherche." />
              ) : !searchResults ? (
                <EmptyState message="Saisissez un nom pour rechercher." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="rtable rtable-flush w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Nom</th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Dossier</th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Taille</th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Modifié</th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {searchResults.map((entry) => (
                        <tr key={entry.id}>
                          <td data-label="Nom" className="px-gutter-md py-gutter-sm whitespace-nowrap font-mono text-mono-sm">
                            {entry.is_folder ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setCurrentPath(entry.full_path);
                                }}
                                className="flex items-center gap-gutter-sm text-accent hover:underline"
                              >
                                <Folder className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{entry.name}</span>
                              </button>
                            ) : (
                              <span className="flex items-center gap-gutter-sm">
                                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{entry.name}</span>
                              </span>
                            )}
                          </td>
                          <td data-label="Dossier" className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                            {entry.path}
                          </td>
                          <td data-label="Taille" className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap">
                            {entry.is_folder ? '—' : entry.size_label}
                          </td>
                          <td data-label="Modifié" className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap">
                            {formatDateTimeFr(entry.modified)}
                          </td>
                          <td data-label="Actions" className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                            {renderActions(entry)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : listingLoading ? (
              <LoadingState label="Chargement du dossier…" />
            ) : listingError ? (
              <ErrorState message={listingError} onRetry={reload} />
            ) : listing.length === 0 ? (
              <EmptyState message="Ce dossier est vide." />
            ) : (
              <div className="overflow-x-auto">
                <table className="rtable rtable-flush w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Nom</th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Taille</th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Droits</th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm">Modifié</th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {listing.map((entry) => (
                      <tr key={entry.id} className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
                        <td data-label="Nom" className="px-gutter-md py-gutter-sm whitespace-nowrap">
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
                        <td data-label="Taille" className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                          {entry.is_folder ? '—' : entry.size_label}
                        </td>
                        <td data-label="Droits" className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                          {entry.permissions}
                        </td>
                        <td data-label="Modifié" className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                          {formatDateTimeFr(entry.modified)}
                        </td>
                        <td data-label="Actions" className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                          {renderActions(entry)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      <ConfirmModal
        open={pending !== null}
        icon={
          pending?.type === 'upload' ? (
            <UploadCloud className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          ) : pending?.type === 'mkdir' ? (
            <FolderPlus className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          ) : (
            <Trash2 className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />
          )
        }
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

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-dark-background/70">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Renommer un élément"
            className="w-full max-w-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline p-gutter-md flex flex-col gap-gutter-sm"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-sm">Renommer « {renameTarget.name} »</h2>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                aria-label="Fermer"
                className="p-1 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              maxLength={64}
              aria-label="Nouveau nom"
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm"
            />
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={submitting || renameValue.trim() === ''}
                onClick={() => void submitRename()}
                className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-40"
              >
                Renommer
              </button>
            </div>
          </div>
        </div>
      )}

      {editState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-dark-background/70">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Aperçu et édition du fichier"
            className="w-full max-w-3xl max-h-[90vh] rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline p-gutter-md flex flex-col gap-gutter-sm"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-sm font-mono truncate">
                {editState.entry.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditState(null)}
                aria-label="Fermer l'aperçu"
                className="p-1 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {editState.entry.full_path}
            </span>
            {editState.error && (
              <div
                role="alert"
                className="p-gutter-sm rounded bg-light-error-container dark:bg-dark-error-container border border-danger/40 text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <span>{editState.error}</span>
                {editState.conflict && (
                  <button
                    type="button"
                    onClick={() => void openEditor(editState.entry)}
                    className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded border border-danger/50 font-label text-label-sm"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Recharger le fichier</span>
                  </button>
                )}
              </div>
            )}
            {editState.loading ? (
              <LoadingState label="Chargement du fichier…" />
            ) : (
              <>
                <textarea
                  value={editState.content}
                  onChange={(e) =>
                    setEditState((prev) => (prev ? { ...prev, content: e.target.value } : prev))
                  }
                  spellCheck={false}
                  aria-label="Contenu du fichier"
                  className="flex-1 min-h-[300px] p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm resize-y"
                />
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {new Blob([editState.content]).size.toLocaleString('fr-FR')} octets · 1 Mo maximum
                  </span>
                  <div className="flex gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => setEditState(null)}
                      className="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={editState.saving}
                      onClick={() => void saveEditor()}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-40"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{editState.saving ? 'Enregistrement…' : 'Enregistrer'}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
