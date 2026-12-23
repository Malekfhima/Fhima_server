import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ScrollText, Search, XCircle } from 'lucide-react';
import { api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

export function AuditView() {
  const audit = useApiData(() => api.getAudit(100), []);
  const [category, setCategory] = useState<string>('Toutes');
  const [query, setQuery] = useState('');
  const entries = audit.data?.data ?? [];
  const total = typeof audit.data?.meta?.total === 'number' ? audit.data.meta.total : entries.length;

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(entries.map((e) => e.category)));
    return ['Toutes', ...uniq];
  }, [entries]);

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (category !== 'Toutes' && entry.category !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          entry.action.toLowerCase().includes(q) ||
          (entry.target ?? '').toLowerCase().includes(q) ||
          entry.actor.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [entries, category, query]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Journal d&apos;audit
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Traçabilité chronologique des actions d&apos;administration. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ScrollText className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>{audit.data ? `${total} entrée(s) · lecture seule` : 'GET /api/v1/audit'}</span>
        </span>
      </div>

      {audit.loading && !audit.data ? (
        <LoadingState label="Chargement du journal d’audit…" />
      ) : audit.error ? (
        <ErrorState message={audit.error} onRetry={audit.reload} />
      ) : entries.length === 0 ? (
        <EmptyState message="Aucune entrée dans le journal d’audit." />
      ) : (
        <section className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden">
          <div className="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                    category === cat
                      ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher une action ou cible..."
                className="pl-8 pr-3 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant font-body text-body-sm focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  <th className="px-gutter-md py-gutter-sm">Horodatage</th>
                  <th className="px-gutter-md py-gutter-sm">Acteur</th>
                  <th className="px-gutter-md py-gutter-sm">Catégorie</th>
                  <th className="px-gutter-md py-gutter-sm">Action &amp; cible</th>
                  <th className="px-gutter-md py-gutter-sm">Résultat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      Aucune entrée d&apos;audit ne correspond à ce filtre.
                    </td>
                  </tr>
                ) : (
                  filtered.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {formatDateTimeFr(entry.ts)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {entry.actor}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-label text-label-sm whitespace-nowrap">
                        {entry.category}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <div className="flex flex-col">
                          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                            {entry.action}
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                            {entry.target || '—'}
                            {entry.ip ? ` · ${entry.ip}` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        {entry.result === 'success' ? (
                          <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{entry.result_label}</span>
                          </span>
                        ) : entry.result === 'warning' ? (
                          <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{entry.result_label}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{entry.result_label}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
