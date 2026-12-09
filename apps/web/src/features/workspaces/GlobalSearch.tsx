import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { api, qs } from '@/lib/api';
import type { Project } from '@/lib/types';

/** Quick project search (⌘K / Ctrl+K). */
export function GlobalSearch({ workspaceId }: { workspaceId: string }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useQuery({
    queryKey: ['search', workspaceId, debounced],
    queryFn: () =>
      api.page<Project>(`/workspaces/${workspaceId}/projects${qs({ q: debounced, limit: 8 })}`),
    enabled: debounced.length > 0,
  });
  const items = results.data?.data ?? [];
  const go = (p: Project) => {
    navigate(`/w/${workspaceId}/projects/${p.id}`);
    setQ('');
    setOpen(false);
    ref.current?.blur();
  };

  return (
    <div className="relative w-full max-w-sm">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
      <input
        ref={ref}
        role="combobox"
        aria-expanded={open && !!debounced}
        aria-controls="search-results"
        aria-label="Search projects"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          }
          if (e.key === 'Enter' && items[active]) go(items[active]);
          if (e.key === 'Escape') {
            setQ('');
            ref.current?.blur();
          }
        }}
        placeholder="Search projects…"
        className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pr-12 pl-9 text-sm focus:border-brand-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:focus:bg-zinc-900"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-zinc-200 px-1.5 text-[10px] text-zinc-400 sm:block dark:border-zinc-700">
        ⌘K
      </kbd>
      {open && debounced && (
        <ul
          id="search-results"
          role="listbox"
          className="card absolute top-11 z-50 w-full p-1 shadow-lg"
        >
          {results.isPending ? (
            <li className="px-3 py-2 text-sm muted">Searching…</li>
          ) : !items.length ? (
            <li className="px-3 py-2 text-sm muted">No projects match “{debounced}”.</li>
          ) : (
            items.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === active}>
                <button
                  onMouseDown={() => go(p)}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${i === active ? 'bg-zinc-100 dark:bg-zinc-800' : ''}`}
                >
                  <span className="size-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="text-xs muted">{p.key}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
