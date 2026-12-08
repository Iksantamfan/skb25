import { motion } from 'framer-motion';
import { Clock, Eye, Megaphone, Pencil, Pin, Trash2 } from 'lucide-react';
import { pesanPengumuman } from '../lib/bagikanWA';
import { Badge, Button, Card } from './ui';
import { TombolBagikanWA } from './TombolBagikanWA';

export interface Pengumuman {
  id: string;
  judul: string;
  isi: string;
  pinned: boolean;
  created_at: string;
  created_by?: string | null;
}

export function isBaru(createdAt: string): boolean {
  const umurMs = Date.now() - new Date(createdAt).getTime();
  return umurMs >= 0 && umurMs < 48 * 60 * 60 * 1000;
}

export function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

interface PengumumanCardProps {
  item: Pengumuman;
  canEdit: boolean;
  onEdit: (item: Pengumuman) => void;
  onDelete: (item: Pengumuman) => void;
  /** Jumlah HP yang sudah membaca (hanya jumlah, tanpa nama). */
  jumlahBaca?: number;
}

export function PengumumanCard({ item, canEdit, onEdit, onDelete, jumlahBaca }: PengumumanCardProps) {
  const baru = isBaru(item.created_at);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      whileHover={{ y: -2 }}
    >
      <Card
        className={
          item.pinned
            ? 'border-sky-300 bg-emerald-50/60 '
            : undefined
        }
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
            <Megaphone className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 ">{item.judul}</h3>
              {item.pinned ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700 ">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  Disematkan
                </span>
              ) : null}
              {baru ? (
                <Badge tone="green" className="animate-pulse">
                  Baru
                </Badge>
              ) : null}
            </div>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 ">
              {item.isi}
            </p>
            <p className="mt-3 flex items-center gap-1.5 text-sm text-[var(--text-muted)] ">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {formatTanggal(item.created_at)}
            </p>
            {jumlahBaca !== undefined ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--text-muted)] ">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {jumlahBaca} dari 23 HP sudah baca
              </p>
            ) : null}
          </div>
          {/* Bagikan ke WA (v10.38) selalu tampil — bukan aksi ubah, jadi
              tidak digerbangi canEdit: semua pengelola boleh membagikan. */}
          <div className="flex shrink-0 gap-1">
            <TombolBagikanWA
              varian="ikon"
              pesan={pesanPengumuman(item)}
              ariaLabel={`Bagikan pengumuman ${item.judul} ke WhatsApp`}
            />
            {canEdit ? (
              <>
                <Button variant="ghost" onClick={() => onEdit(item)} aria-label={`Ubah ${item.judul}`}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button variant="ghost" onClick={() => onDelete(item)} aria-label={`Hapus ${item.judul}`}>
                  <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

export default PengumumanCard;
