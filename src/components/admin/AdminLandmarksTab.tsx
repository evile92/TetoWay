import { CloudUpload, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LandmarkAliasEntry, Lang } from '../../types/transit';
import { normalizeSearchText } from '../../utils/stopSearch';
import { ADMIN_LABELS } from './adminTypes';

interface AdminLandmarksTabProps {
  lang: Lang;
  landmarks: LandmarkAliasEntry[];
  dirty: boolean;
  publishing: boolean;
  onChangeLandmarks: (next: LandmarkAliasEntry[]) => void;
  onPublishLandmarks: () => void;
}

export function AdminLandmarksTab({
  lang,
  landmarks,
  dirty,
  publishing,
  onChangeLandmarks,
  onPublishLandmarks,
}: AdminLandmarksTabProps) {
  const copy = ADMIN_LABELS[lang].landmarks;
  const [query, setQuery] = useState('');

  const indexedEntries = useMemo(() => {
    const q = normalizeSearchText(query);
    return landmarks
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => {
        if (!q) return true;
        return (
          normalizeSearchText(entry.pattern).includes(q) ||
          normalizeSearchText(entry.en).includes(q) ||
          normalizeSearchText(entry.ar).includes(q)
        );
      });
  }, [landmarks, query]);

  function handleAdd() {
    onChangeLandmarks([{ pattern: '', en: '', ar: '' }, ...landmarks]);
  }

  function handleUpdate(index: number, patch: Partial<LandmarkAliasEntry>) {
    onChangeLandmarks(
      landmarks.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  }

  function handleRemove(index: number) {
    onChangeLandmarks(landmarks.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#041626] dark:text-[#EFF6FA]">
            {copy.title}
          </h2>
          <p className="text-xs text-[#4A657A] dark:text-[#85A3BC] mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0155A6] hover:bg-[#01468A] dark:bg-[#01A069] dark:hover:bg-[#018A5B] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{copy.addBtn}</span>
          </button>

          {dirty && (
            <button
              type="button"
              onClick={onPublishLandmarks}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{copy.publishBtn}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative max-w-md">
        <Search
          className="w-3.5 h-3.5 text-[#526D82] dark:text-[#85A3BC] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
          strokeWidth={1.75}
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={copy.searchPlaceholder}
          className="w-full ps-8 pe-3 py-2 rounded-lg border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] text-xs"
        />
      </div>

      <div className="rounded-xl border border-[#DCE6EE] dark:border-[#183550] bg-white dark:bg-[#081828] divide-y divide-[#EEF4F8] dark:divide-[#132B42]">
        {indexedEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#526D82] dark:text-[#85A3BC]">
            {copy.emptyState}
          </div>
        ) : (
          indexedEntries.map(({ entry, index }) => (
            <div
              key={index}
              className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <label className="md:col-span-3 space-y-1">
                <span className="text-[10px] font-semibold text-[#526D82] dark:text-[#85A3BC]">
                  {copy.patternLabel}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={entry.pattern}
                  placeholder={copy.patternPlaceholder}
                  onChange={(e) =>
                    handleUpdate(index, { pattern: e.target.value.toLowerCase() })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236] font-mono"
                />
              </label>

              <label className="md:col-span-4 space-y-1">
                <span className="text-[10px] font-semibold text-[#526D82] dark:text-[#85A3BC]">
                  {copy.enLabel}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={entry.en}
                  placeholder={copy.enPlaceholder}
                  onChange={(e) => handleUpdate(index, { en: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                />
              </label>

              <label className="md:col-span-4 space-y-1">
                <span className="text-[10px] font-semibold text-[#526D82] dark:text-[#85A3BC]">
                  {copy.arLabel}
                </span>
                <input
                  type="text"
                  dir="rtl"
                  value={entry.ar}
                  placeholder={copy.arPlaceholder}
                  onChange={(e) => handleUpdate(index, { ar: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DCE6EE] dark:border-[#183550] bg-[#F4F8FB] dark:bg-[#0D2236]"
                />
              </label>

              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRemove(index)}
                  aria-label={copy.deleteBtn}
                  className="p-2 rounded-md border border-[#DCE6EE] dark:border-[#183550] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
