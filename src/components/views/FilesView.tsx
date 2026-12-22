import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Loader2,
  Lock,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { FeedbackState, FileEntry, UploadTransfer } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface FilesViewProps {
  files: FileEntry[];
  transfers: UploadTransfer[];
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onAddFiles: (fileList: FileList | null, targetDir: string) => void;
  onCancelTransfer: (transferId: string) => void;
  onResolveDuplicate: (transferId: string, action: 'replace' | 'keep-both' | 'ignore') => void;
  onDeleteFile: (file: FileEntry) => void;
}

export function FilesView({
  files,
  transfers,
  feedback,
  onClearFeedback,
  onAddFiles,
  onCancelTransfer,
  onResolveDuplicate,
  onDeleteFile,
}: FilesViewProps) {
  const [currentPath, setCurrentPath] = useState('/srv/uploads/backups-config');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<FileEntry | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const visibleFiles = useMemo(() => {
    return files.filter((entry) => {
      if (entry.path !== currentPath) return false;
      if (searchQuery.trim()) {
        return entry.name.toLowerCase().includes(searchQuery.toLowerCase());
      }
      return true;
    });
  }, [files, currentPath, searchQuery]);

  const activeTransfers = transfers.filter(
    (t) => t.status === 'uploading' || t.status === 'duplicate' || t.status === 'done'
  );
  const uploadingCount = activeTransfers.filter((t) => t.status === 'uploading').length;
  const dupCount = activeTransfers.filter((t) => t.status === 'duplicate').length;

  const segments = currentPath.replace('/srv/uploads', '').split('/').filter(Boolean);

  const handleDownload = (entry: FileEntry) => {
    const content =
      entry.contentPreview ??
      `Fichier Sentinel Ubuntu : ${entry.path}/${entry.name}\nTaille : ${entry.sizeLabel}\nDroits : ${entry.permissions}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    onAddFiles(e.dataTransfer.files, currentPath);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Fichiers
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Explorateur strictement confiné à <span className="font-mono">/srv/uploads</span>.
            Chaque envoi et suppression est inscrit au journal d&apos;audit.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Lock className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span className="sm:hidden">noexec</span>
          <span className="hidden sm:inline">Montage noexec · aucune exécution</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      {/* Zone de dépôt + File d'envoi */}
      <section aria-label="Envoi de fichiers et dossiers" className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`p-gutter-md lg:p-gutter-lg rounded border border-dashed flex flex-col lg:items-center lg:justify-center lg:text-center items-stretch text-left gap-gutter-sm lg:gap-gutter-md transition-colors duration-state-change ${
            isDragging
              ? 'bg-light-primary-container/40 dark:bg-dark-primary-container/40 border-accent'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
          }`}
        >
          <span className="lg:hidden font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {currentPath}
          </span>
          <div className="hidden lg:flex w-10 h-10 rounded bg-light-primary-container dark:bg-dark-primary-container border border-accent/40 items-center justify-center text-accent">
            <UploadCloud className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="hidden lg:flex flex-col gap-gutter-xs">
            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              Glissez des fichiers ou dossiers ici
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Destination : <span className="font-mono">{currentPath}</span> · Max 2 Go par fichier
            </span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              onAddFiles(e.target.files, currentPath);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              onAddFiles(e.target.files, currentPath);
              e.target.value = '';
            }}
          />
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center justify-center gap-gutter-sm w-full">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm lg:px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 whitespace-nowrap"
            >
              <FilePlus className="w-4 h-4" aria-hidden="true" />
              <span className="sm:hidden">Fichiers</span>
              <span className="hidden sm:inline">Sélectionner des fichiers</span>
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm lg:px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span className="sm:hidden">Dossier</span>
              <span className="hidden sm:inline">Sélectionner un dossier</span>
            </button>
          </div>
        </div>

        {/* File d'envoi */}
        <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              Transferts en cours ({activeTransfers.length})
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {uploadingCount} actif{uploadingCount > 1 ? 's' : ''} · {dupCount} doublon
              {dupCount > 1 ? 's' : ''}
            </span>
          </header>

          {activeTransfers.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-gutter-lg font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Aucun transfert actif dans la file d&apos;envoi.
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-sm max-h-56 overflow-y-auto">
              {activeTransfers.map((tr) => {
                if (tr.status === 'uploading') {
                  return (
                    <div
                      key={tr.id}
                      className="p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs"
                    >
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <div className="flex items-center gap-gutter-xs min-w-0">
                          <Loader2 className="w-3.5 h-3.5 text-accent shrink-0 animate-spin" aria-hidden="true" />
                          <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                            {tr.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-gutter-sm shrink-0">
                          <span className="font-mono text-mono-sm tabular-nums text-accent">
                            {tr.progress} % · {tr.sizeLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => onCancelTransfer(tr.id)}
                            className="px-gutter-xs py-0.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-danger font-label text-label-sm"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                        <div
                          className="h-full bg-accent rounded-full transition-all duration-300"
                          style={{ width: `${tr.progress}%` }}
                        />
                      </div>
                    </div>
                  );
                }

                if (tr.status === 'duplicate') {
                  return (
                    <div
                      key={tr.id}
                      className="p-gutter-sm rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container flex flex-col gap-gutter-xs"
                    >
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <div className="flex items-center gap-gutter-xs min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" aria-hidden="true" />
                          <span className="font-mono text-mono-sm truncate">{tr.name}</span>
                        </div>
                        <span className="font-label text-label-sm shrink-0">Doublon détecté</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <button
                          type="button"
                          onClick={() => onResolveDuplicate(tr.id, 'replace')}
                          className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
                        >
                          Remplacer
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveDuplicate(tr.id, 'keep-both')}
                          className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
                        >
                          Conserver les deux
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveDuplicate(tr.id, 'ignore')}
                          className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm"
                        >
                          Ignorer
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={tr.id}
                    className="p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex items-center gap-gutter-xs min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" aria-hidden="true" />
                      <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                        {tr.name}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-success shrink-0">
                      {tr.note ?? 'Envoyé · audité'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Explorateur */}
      <section
        aria-label="Contenu du répertoire"
        className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden"
      >
        <div className="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-md">
          <nav aria-label="Chemin courant" className="flex flex-wrap items-center gap-gutter-xs font-mono text-mono-md">
            <button
              type="button"
              onClick={() => setCurrentPath('/srv/uploads')}
              className={
                segments.length === 0
                  ? 'text-light-on-surface dark:text-dark-on-surface'
                  : 'text-accent hover:underline'
              }
            >
              /srv/uploads
            </button>
            {segments.map((seg, i) => {
              const target = `/srv/uploads/${segments.slice(0, i + 1).join('/')}`;
              const isLast = i === segments.length - 1;
              return (
                <React.Fragment key={target}>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    /
                  </span>
                  {isLast ? (
                    <span className="text-light-on-surface dark:text-dark-on-surface">{seg}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCurrentPath(target)}
                      className="text-accent hover:underline"
                    >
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

        {/* Liste mobile (390 px) */}
        <div className="md:hidden p-gutter-sm flex flex-col gap-gutter-sm">
          {visibleFiles.length === 0 ? (
            <div className="py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Aucun fichier trouvé dans ce répertoire.
            </div>
          ) : (
            visibleFiles.map((entry) => (
              <div
                key={entry.id}
                className="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-center gap-gutter-sm min-w-0">
                  {entry.isFolder ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentPath(`${currentPath}/${entry.name.replace(/\/$/, '')}`)
                      }
                      className="flex items-center gap-gutter-sm min-w-0 text-left font-mono text-mono-sm text-accent"
                    >
                      <Folder className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="flex flex-col min-w-0">
                        <span className="truncate">{entry.name}</span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Dossier
                        </span>
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      {entry.kind === 'archive' ? (
                        <FileArchive
                          className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileText
                          className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                          {entry.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {entry.sizeLabel} · {entry.permissions}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
                {!entry.isFolder && (
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownload(entry)}
                      aria-label={`Télécharger ${entry.name}`}
                      className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFileToDelete(entry)}
                      aria-label={`Supprimer ${entry.name}`}
                      className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Nom
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Taille
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Droits
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Modifié
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {visibleFiles.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Aucun fichier trouvé dans ce répertoire.
                  </td>
                </tr>
              ) : (
                visibleFiles.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
                  >
                    <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                      {entry.isFolder ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCurrentPath(`${currentPath}/${entry.name.replace(/\/$/, '')}`)
                          }
                          className="flex items-center gap-gutter-sm font-mono text-mono-sm text-accent hover:underline"
                        >
                          <Folder className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{entry.name}</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                          {entry.kind === 'archive' ? (
                            <FileArchive
                              className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileText
                              className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{entry.name}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {entry.sizeLabel}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {entry.permissions}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {entry.modified}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                      {entry.isFolder ? (
                        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          —
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-gutter-xs">
                          <button
                            type="button"
                            onClick={() => handleDownload(entry)}
                            aria-label={`Télécharger ${entry.name}`}
                            className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFileToDelete(entry)}
                            aria-label={`Supprimer ${entry.name}`}
                            className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger hover:bg-light-error-container dark:hover:bg-dark-error-container"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmModal
        open={fileToDelete !== null}
        icon={<Trash2 className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />}
        title="Supprimer ce fichier ?"
        target={fileToDelete ? `${fileToDelete.path}/${fileToDelete.name}` : ''}
        consequence={
          fileToDelete
            ? `Conséquence : suppression définitive du disque (${fileToDelete.sizeLabel} libérés). Cette action est enregistrée dans le journal d'audit.`
            : ''
        }
        confirmLabel="Supprimer définitivement"
        tone="danger"
        onConfirm={() => {
          if (fileToDelete) {
            onDeleteFile(fileToDelete);
            setFileToDelete(null);
          }
        }}
        onClose={() => setFileToDelete(null)}
      />
    </>
  );
}
