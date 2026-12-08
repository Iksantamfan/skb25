import { useMemo } from 'react';
import { motion } from 'framer-motion';

export interface OrgNode {
  id: string;
  nama: string;
  jabatan: string;
  parent_id: string | null;
  deskripsi: string | null;
  urutan: number;
}

interface OrgChartProps {
  items: OrgNode[];
  selectedId: string | null;
  onSelect: (node: OrgNode) => void;
}

function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  if (kata.length === 0) return '?';
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase();
  return (kata[0][0] + kata[1][0]).toUpperCase();
}

interface NodeViewProps {
  node: OrgNode;
  childrenMap: Map<string, OrgNode[]>;
  selectedId: string | null;
  onSelect: (node: OrgNode) => void;
  depth: number;
}

function NodeView({ node, childrenMap, selectedId, onSelect, depth }: NodeViewProps) {
  const anak = childrenMap.get(node.id) ?? [];
  const terpilih = selectedId === node.id;
  const isAtas = depth === 0;
  return (
    <div className="flex flex-col items-center">
      <motion.button
        type="button"
        onClick={() => onSelect(node)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(node);
          }
        }}
        aria-pressed={terpilih}
        aria-label={`${node.nama}, ${node.jabatan}`}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0, scale: terpilih ? 1.06 : 1 }}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.97 }}
        transition={{ duration: 0.2 }}
        className={`flex min-h-[44px] w-44 flex-col items-center rounded-[20px] border px-3 py-3 text-center shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500 sm:w-48 ${
          terpilih
            ? 'border-sky-500 bg-emerald-50 ring-2 ring-sky-500 '
            : isAtas
              ? 'border-sky-300 bg-sky-600 text-white '
              : 'border-white/70 bg-white/60 backdrop-blur '
        }`}
      >
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${
            isAtas
              ? 'bg-white/25 text-white'
              : terpilih
                ? 'bg-sky-600 text-white'
                : 'bg-emerald-100 text-sky-700 '
          }`}
        >
          {inisial(node.nama)}
        </span>
        <span
          className={`mt-2 text-sm font-bold leading-tight ${
            isAtas ? 'text-white' : 'text-[var(--text)] '
          }`}
        >
          {node.nama}
        </span>
        <span
          className={`mt-0.5 text-xs ${isAtas ? 'text-white/85' : 'text-[var(--text-muted)] '}`}
        >
          {node.jabatan}
        </span>
      </motion.button>
      {anak.length > 0 ? (
        <div className="flex flex-col items-center">
          <span className="h-5 w-px bg-[var(--divider)] " aria-hidden="true" />
          <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-6">
            {anak.map((child) => (
              <div key={child.id} className="flex flex-col items-center">
                <span className="-mt-0 h-0 w-px" aria-hidden="true" />
                <NodeView
                  node={child}
                  childrenMap={childrenMap}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  depth={depth + 1}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function OrgChart({ items, selectedId, onSelect }: OrgChartProps) {
  const { roots, childrenMap } = useMemo(() => {
    const byParent = new Map<string, OrgNode[]>();
    const akar: OrgNode[] = [];
    const urut = [...items].sort((a, b) => a.urutan - b.urutan);
    for (const item of urut) {
      if (item.parent_id && items.some((x) => x.id === item.parent_id)) {
        const list = byParent.get(item.parent_id) ?? [];
        list.push(item);
        byParent.set(item.parent_id, list);
      } else {
        akar.push(item);
      }
    }
    return { roots: akar, childrenMap: byParent };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="overflow-x-auto py-2">
      <div className="flex min-w-max flex-col items-center gap-0 px-2">
        {roots.map((root) => (
          <NodeView
            key={root.id}
            node={root}
            childrenMap={childrenMap}
            selectedId={selectedId}
            onSelect={onSelect}
            depth={0}
          />
        ))}
      </div>
      <p className="mt-4 text-center text-sm text-[var(--text-muted)] ">
        Ketuk salah satu kartu untuk melihat detailnya.
      </p>
    </div>
  );
}

export default OrgChart;
