import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, Megaphone, Plus, Trash2 } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { can, useRoles } from '../lib/roles';
import { gulirKeItem } from '../lib/scroll';
import { pesanSimpanRamah } from '../lib/pesanSimpan';
import { Button, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader, SearchInput } from '../components/ui';
import { isBaru, PengumumanCard } from '../components/PengumumanCard';
import type { Pengumuman } from '../components/PengumumanCard';

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] ';

function isMissingTable(message: string): boolean {
  return message.includes('PGRST205') || message.includes('42P01') || message.includes('does not exist');
}

export default function PengumumanPage() {
  const roles = useRoles();
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles]);
  const bolehUbah = canDo('pengumuman');

  const [items, setItems] = useState<Pengumuman[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true;
  }, [status]);
  const [errorMsg, setErrorMsg] = useState('');
  const [cari, setCari] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Pengumuman | null>(null);
  const [judul, setJudul] = useState('');
  const [isi, setIsi] = useState('');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [hapusTarget, setHapusTarget] = useState<Pengumuman | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [jumlahBaca, setJumlahBaca] = useState<Map<string, number>>(new Map());

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setStatus('loading');
    setErrorMsg('');
    const { data, error } = await supabase
      .from('pengumuman')
      .select('*')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingTable(error.message)) {
        setItems([]);
        setStatus('ready');
        return;
      }
      setErrorMsg('Pengumuman tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    setItems((data ?? []) as Pengumuman[]);
    // Jumlah HP yang sudah membaca tiap pengumuman (hanya jumlah, tanpa nama).
    const { data: baca } = await supabase
      .from('pengumuman_baca')
      .select('pengumuman_id');
    const hitung = new Map<string, number>();
    for (const row of (baca ?? []) as { pengumuman_id: string }[]) {
      hitung.set(row.pengumuman_id, (hitung.get(row.pengumuman_id) ?? 0) + 1);
    }
    setJumlahBaca(hitung);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) void muat();
  }, [muat]);

  const adaBaru = useMemo(() => items.some((item) => isBaru(item.created_at)), [items]);

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    if (!kata) return items;
    return items.filter(
      (item) => item.judul.toLowerCase().includes(kata) || item.isi.toLowerCase().includes(kata),
    );
  }, [items, cari]);

  function bukaTambah() {
    setEditing(null);
    setJudul('');
    setIsi('');
    setPinned(false);
    setFormError('');
    setFormOpen(true);
  }

  function bukaUbah(item: Pengumuman) {
    setEditing(item);
    setJudul(item.judul);
    setIsi(item.isi);
    setPinned(item.pinned);
    setFormError('');
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!judul.trim() || !isi.trim()) {
      setFormError('Judul dan isi pengumuman wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = editing ? editing.id : null;
      if (editing) {
        const { error } = await supabase
          .from('pengumuman')
          .update({ judul: judul.trim(), isi: isi.trim(), pinned })
          .eq('id', editing.id);
        if (error) throw new Error(error.message);
      } else {
        const { data: userData } = await supabase.auth.getUser();
        const { data: baru, error } = await supabase
          .from('pengumuman')
          .insert({
            judul: judul.trim(),
            isi: isi.trim(),
            pinned,
            created_by: userData.user?.id ?? null,
          })
          .select('id')
          .single();
        if (error) throw new Error(error.message);
        idBaru = (baru as { id: string } | null)?.id ?? null;
        // Kirim notifikasi push ke perangkat yang sudah mengaktifkan
        // notifikasi. Gagal kirim tidak boleh menggagalkan simpan.
        try {
          await supabase.functions.invoke('send-push', {
            body: {
              title: `Pengumuman baru: ${judul.trim()}`,
              body: isi.trim(),
              url: '/pengumuman',
            },
          });
        } catch {
          // Abaikan: pengumuman sudah tersimpan.
        }
      }
      setFormOpen(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(pesanSimpanRamah(err));
    } finally {
      setSaving(false);
    }
  }

  async function hapus() {
    if (!hapusTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('pengumuman').delete().eq('id', hapusTarget.id);
    setDeleting(false);
    if (error) {
      setErrorMsg('Pengumuman tidak bisa dihapus. Coba lagi.');
      setStatus('error');
      setHapusTarget(null);
      return;
    }
    setHapusTarget(null);
    await muat();
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <style>{`
        @keyframes bell-ring {
          0%, 100% { transform: rotate(0deg); }
          15% { transform: rotate(14deg); }
          30% { transform: rotate(-12deg); }
          45% { transform: rotate(8deg); }
          60% { transform: rotate(-6deg); }
          75% { transform: rotate(3deg); }
        }
        .bell-ring { animation: bell-ring 1.2s ease-in-out infinite; animation-delay: 2s; transform-origin: top center; }
        @media (prefers-reduced-motion: reduce) {
          .bell-ring { animation: none; }
        }
      `}</style>

      <PageHeader
        title="Pengumuman"
        description="Info terbaru dari kelas, yang disematkan selalu tampil paling atas."
        action={
          <div className="flex items-center gap-2">
            <span
              className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/70 bg-white/60 text-[var(--text-muted)] "
              title={adaBaru ? 'Ada pengumuman baru' : 'Tidak ada pengumuman baru'}
            >
              <Bell className={adaBaru ? 'bell-ring h-5 w-5 text-[var(--teal)]' : 'h-5 w-5'} aria-hidden="true" />
              {adaBaru ? (
                <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white " />
              ) : null}
            </span>
            {bolehUbah ? (
              <Button variant="primary" onClick={bukaTambah}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="mt-5">
        <SearchInput value={cari} onChange={setCari} placeholder="Cari judul atau isi pengumuman..." />
      </div>

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat pengumuman..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<Megaphone className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Pengumuman gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<Megaphone className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada pengumuman"
            description="Pengumuman dari pengurus kelas akan muncul di sini."
            action={bolehUbah ? <Button onClick={bukaTambah}>Buat pengumuman pertama</Button> : undefined}
          />
        </div>
      ) : tersaring.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            title="Tidak ada hasil"
            description={`Tidak ada pengumuman yang cocok dengan "${cari}".`}
            action={<Button variant="secondary" onClick={() => setCari('')}>Hapus pencarian</Button>}
          />
        </div>
      ) : (
        <motion.div layout className="mt-5 space-y-4">
          {tersaring.map((item) => (
            <div key={item.id} data-item-id={item.id}>
              <PengumumanCard
                item={item}
                canEdit={bolehUbah}
                onEdit={bukaUbah}
                onDelete={setHapusTarget}
                jumlahBaca={jumlahBaca.get(item.id) ?? 0}
              />
            </div>
          ))}
        </motion.div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah pengumuman' : 'Tambah pengumuman'}>
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="judul" className={labelClass}>Judul</label>
            <input
              id="judul"
              className={inputClass}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Libur hari Senin"
              maxLength={200}
            />
          </div>
          <div>
            <label htmlFor="isi" className={labelClass}>Isi</label>
            <textarea
              id="isi"
              className={`${inputClass} min-h-32 resize-y`}
              value={isi}
              onChange={(e) => setIsi(e.target.value)}
              placeholder="Tulis isi pengumuman di sini..."
            />
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-[var(--text)] ">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-5 w-5 accent-sky-600"
            />
            Sematkan di atas
          </label>
          {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving} className="flex-1">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus pengumuman?">
        <p className="text-sm text-[var(--text-muted)] ">
          Pengumuman "{hapusTarget?.judul}" akan dihapus dan tidak bisa dikembalikan.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="danger" onClick={() => void hapus()} disabled={deleting} className="flex-1">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {deleting ? 'Menghapus...' : 'Ya, hapus'}
          </Button>
          <Button variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
        </div>
      </Modal>
    </div>
  );
}
