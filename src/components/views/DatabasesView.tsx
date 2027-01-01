import { useState } from 'react';
import { ChevronLeft, ChevronRight, Database, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { DatabaseDocument } from '../../api/types';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';

const PAGE_SIZE = 20;
const TITLE_FIELDS = ['name', 'title', 'username', 'email', 'label'];

const PANEL =
  'p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline';
const MUTED = 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
const PAGE_BUTTON =
  'inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm disabled:opacity-40 disabled:cursor-not-allowed';

interface Selection {
  container: string;
  database: string;
  collection: string;
}

function documentTitle({ fields: doc }: DatabaseDocument): string {
  const field = TITLE_FIELDS.find((key) => typeof doc[key] === 'string' && doc[key] !== '');
  return field ? String(doc[field]) : String(doc._id ?? 'Document');
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'oui' : 'non';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

function Documents({ selection, onDeleted }: { selection: Selection; onDeleted: () => void }) {
  const { container, database, collection } = selection;
  const [offset, setOffset] = useState(0);
  const page = useApiData(
    () => api.getDatabaseDocuments(container, database, collection, PAGE_SIZE, offset),
    [offset]
  );
  const [pending, setPending] = useState<DatabaseDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const docs = page.data?.data ?? [];
  const total = Number(page.data?.meta?.total ?? 0);

  const remove = async (doc: DatabaseDocument) => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.deleteDatabaseDocument(container, database, collection, doc.ref);
      setFeedback({ tone: 'success', message: `« ${documentTitle(doc)} » supprimé.` });
      onDeleted();
      // Dernier document de la page : revenir à la précédente.
      if (docs.length === 1 && offset > 0) setOffset(Math.max(0, offset - PAGE_SIZE));
      else page.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${PANEL} flex flex-col gap-gutter-sm min-w-0`}>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface break-all">
          {database} / {collection}
        </h2>
        {page.data && total > 0 && (
          <div className={`flex items-center gap-gutter-sm font-body text-body-sm tabular-nums ${MUTED}`}>
            <span>
              {Math.min(offset + 1, total)}–{Math.min(offset + PAGE_SIZE, total)} sur {total}
            </span>
            <button
              type="button"
              className={PAGE_BUTTON}
              disabled={page.loading || offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              aria-label="Page précédente"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={PAGE_BUTTON}
              disabled={page.loading || offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              aria-label="Page suivante"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />
      {page.loading ? (
        <LoadingState label="Chargement des documents…" />
      ) : page.error ? (
        <ErrorState message={page.error} onRetry={page.reload} />
      ) : docs.length === 0 ? (
        <EmptyState message="Aucun document dans cette collection." />
      ) : (
        docs.map((doc) => (
          <div key={doc.ref} className="flex items-start gap-gutter-sm">
            <details
              className="flex-1 min-w-0 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant"
            >
              <summary className="p-gutter-sm cursor-pointer font-body text-body-md text-light-on-surface dark:text-dark-on-surface break-all">
                {documentTitle(doc)}
              </summary>
              <dl className="p-gutter-sm grid grid-cols-1 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-gutter-md gap-y-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                {Object.entries(doc.fields).map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className={`font-mono text-mono-md break-all ${MUTED}`}>{key}</dt>
                    <dd className="font-mono text-mono-md whitespace-pre-wrap break-all text-light-on-surface dark:text-dark-on-surface">
                      {formatValue(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPending(doc)}
              aria-label={`Supprimer ${documentTitle(doc)}`}
              className="shrink-0 inline-flex items-center gap-gutter-xs p-gutter-sm rounded border border-danger/40 text-danger font-label text-label-md hover:bg-light-error-container dark:hover:bg-dark-error-container disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Supprimer</span>
            </button>
          </div>
        ))
      )}
      <ConfirmModal
        open={pending !== null}
        icon={<Trash2 className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />}
        title="Supprimer ce document ?"
        target={pending ? `${database} / ${collection} · ${documentTitle(pending)}` : ''}
        consequence="Suppression définitive dans la base de l'application. Les données liées dans d'autres collections ne sont pas supprimées."
        confirmLabel="Supprimer"
        tone="danger"
        onConfirm={() => {
          const doc = pending;
          setPending(null);
          if (doc) void remove(doc);
        }}
        onClose={() => setPending(null)}
      />
    </section>
  );
}

export function DatabasesView() {
  const sources = useApiData(api.getDatabases, []);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const list = sources.data ?? [];

  return (
    <>
      <PageHeader
        title="Bases de données"
        description="Lecture et suppression de documents. Les mots de passe et jetons sont masqués."
        onRefresh={() => {
          sources.reload();
          setRefreshKey((n) => n + 1);
        }}
        refreshing={sources.loading}
      />
      {sources.loading && !sources.data ? (
        <LoadingState label="Chargement des bases…" />
      ) : sources.error ? (
        <ErrorState message={sources.error} onRetry={sources.reload} />
      ) : list.length === 0 ? (
        <EmptyState message="Aucune base MongoDB trouvée (variable MONGO_CONTAINERS)." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[18rem_minmax(0,1fr)] gap-gutter-md items-start">
          <nav aria-label="Collections" className={`${PANEL} flex flex-col gap-gutter-md`}>
            {list.map((source) => (
              <div key={source.container} className="flex flex-col gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                  <Database className="w-4 h-4 shrink-0 text-accent" aria-hidden="true" />
                  <span className="break-all">{source.container}</span>
                </div>
                {source.error && <ErrorState message={source.error} onRetry={sources.reload} />}
                {!source.error && source.databases.length === 0 && (
                  <span className={`font-body text-body-sm ${MUTED}`}>Aucune base.</span>
                )}
                {source.databases.map((database) => (
                  <div key={database.name} className="flex flex-col gap-gutter-xs">
                    <span className={`font-label text-label-sm ${MUTED}`}>{database.name}</span>
                    {database.collections.map((collection) => {
                      const active =
                        selected?.container === source.container &&
                        selected.database === database.name &&
                        selected.collection === collection.name;
                      return (
                        <button
                          key={collection.name}
                          type="button"
                          aria-current={active ? 'true' : undefined}
                          onClick={() =>
                            setSelected({
                              container: source.container,
                              database: database.name,
                              collection: collection.name,
                            })
                          }
                          className={`flex items-center justify-between gap-gutter-sm px-gutter-sm py-1 rounded text-left font-body text-body-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high ${
                            active ? 'bg-light-surface-container-high dark:bg-dark-surface-container-high' : ''
                          }`}
                        >
                          <span className="break-all">{collection.name}</span>
                          <span className={`tabular-nums text-body-sm ${MUTED}`}>{collection.count}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </nav>
          {selected ? (
            <Documents
              key={`${selected.container}/${selected.database}/${selected.collection}/${refreshKey}`}
              selection={selected}
              onDeleted={sources.reload}
            />
          ) : (
            <EmptyState message="Choisissez une collection pour afficher son contenu." />
          )}
        </div>
      )}
    </>
  );
}
