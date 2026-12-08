import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Network, Pencil, Plus, Trash2, User, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { can, useRoles } from '../lib/roles';
import { Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader } from '../components/ui';
import { OrgChart } from '../components/OrgChart';
import type { OrgNode } from '../components/OrgChart';

function isMissingTable(message: string): boolean {
  return message.includes('PGRST205') || message.includes('42P01') || message.includes('does not exist');
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] ';

export default function StrukturPage() {
  const roles = useRoles();
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles]);
  const bolehUbah = canDo('struktur');

  const [items, setItems] = useState<OrgNode[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true;
  }, [status]);
  const [errorMsg, setErrorMsg] = useState('');
  const [selected, setSelected] = useState<OrgNode | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<OrgNode | null>(null);
  const [nama, setNama] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [parentId, setParentId] = useState('');
  const [urutan, setUrutan] = useState('1');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [hapusTarget, setHapusTarget] = useState<OrgNode | null>(null);
  const [deleting, setDeleting] = useState(false);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setStatus('loading');
    setErrorMsg('');
    const { data, error } = await supabase
      .from('struktur')
      .select('*')
      .order('urutan', { ascending: true });
    if (error) {
      if (isMissingTable(error.message)) {
        setItems([]);
        setStatus('ready');
        return;
      }
      setErrorMsg('Struktur sekolah tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    setItems((data ?? []) as OrgNode[]);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) void muat();
  }, [muat]);

  function bukaTambah() {
    setEditing(null);
    setNama('');
    setJabatan('');
    setDeskripsi('');
    setParentId(selected?.id ?? '');
    setUrutan(String(items.length + 1));
    setFormError('');
    setFormOpen(true);
  }

  function bukaUbah(node: OrgNode) {
    setEditing(node);
    setNama(node.nama);
    setJabatan(node.jabatan);
    setDeskripsi(node.deskripsi ?? '');
    setParentId(node.parent_id ?? '');
    setUrutan(String(node.urutan));
    setFormError('');
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim() || !jabatan.trim()) {
      setFormError('Nama dan jabatan wajib diisi.');
      return;
    }
    if (editing && parentId === editing.id) {
      setFormError('Atasan tidak boleh diri sendiri.');
      return;
    }
    const urutanNum = Number(urutan);
    if (!Number.isFinite(urutanNum) || urutanNum < 0) {
      setFormError('Urutan harus berupa angka 0 atau lebih.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        nama: nama.trim(),
        jabatan: jabatan.trim(),
        deskripsi: deskripsi.trim() || null,
        parent_id: parentId || null,
        urutan: urutanNum,
      };
      if (editing) {
        const { error } = await supabase.from('struktur').update(payload).eq('id', editing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('struktur').insert(payload);
        if (error) throw new Error(error.message);
      }
      setFormOpen(false);
      await muat();
    } catch (err) {
      setFormError(err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan struktur.');
    } finally {
      setSaving(false);
    }
  }

  async function hapus() {
    if (!hapusTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('struktur').delete().eq('id', hapusTarget.id);
    setDeleting(false);
    if (error) {
      setErrorMsg('Struktur tidak bisa dihapus. Coba lagi.');
      setStatus('error');
      setHapusTarget(null);
      return;
    }
    if (selected?.id === hapusTarget.id) setSelected(null);
    setHapusTarget(null);
    await muat();
  }

  const atasan = selected?.parent_id ? items.find((x) => x.id === selected.parent_id) : null;
  const bawahan = selected ? items.filter((x) => x.parent_id === selected.id) : [];

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <NotConfigured />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <PageHeader
        title="Struktur Sekolah"
        description="Bagan organisasi kelas, dari ketua sampai seksi. Ketuk salah satu kartu untuk melihat detailnya."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah anggota
            </Button>
          ) : undefined
        }
      />

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat struktur sekolah..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<Network className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Struktur gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<Network className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada struktur kelas"
            description="Bagan organisasi akan muncul di sini setelah pengurus kelas mengisinya."
            action={bolehUbah ? <Button onClick={bukaTambah}>Isi struktur pertama</Button> : undefined}
          />
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
          <Card>
            <OrgChart items={items} selectedId={selected?.id ?? null} onSelect={setSelected} />
          </Card>

          <div className="lg:sticky lg:top-5">
            {selected ? (
              <motion.div
                key={selected.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="border-sky-300 ">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#0d9488] to-sky-600 text-base font-bold text-white shadow-md shadow-teal-900/20">
                      {selected.nama.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                    </span>
                    <Button variant="ghost" onClick={() => setSelected(null)} aria-label="Tutup detail">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <h3 className="mt-3 flex items-center gap-2 text-lg font-bold text-[var(--text)] ">
                    <User className="h-4 w-4 text-[var(--teal)]" aria-hidden="true" />
                    {selected.nama}
                  </h3>
                  <p className="text-sm font-semibold text-[var(--teal)] ">{selected.jabatan}</p>
                  {selected.deskripsi ? (
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)] ">
                      {selected.deskripsi}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--text-muted)]">Belum ada deskripsi untuk jabatan ini.</p>
                  )}
                  <dl className="mt-4 space-y-1.5 border-t border-white/60 pt-3 text-sm ">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-muted)] ">Atasan</dt>
                      <dd className="font-medium text-[var(--text)] ">
                        {atasan ? `${atasan.nama} (${atasan.jabatan})` : 'Tidak ada, paling atas'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-muted)] ">Bawahan langsung</dt>
                      <dd className="font-medium text-[var(--text)] ">
                        {bawahan.length > 0 ? bawahan.map((b) => b.nama).join(', ') : 'Tidak ada'}
                      </dd>
                    </div>
                  </dl>
                  {bolehUbah ? (
                    <div className="mt-4 flex gap-2">
                      <Button variant="secondary" className="flex-1" onClick={() => bukaUbah(selected)}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Ubah
                      </Button>
                      <Button variant="danger" className="flex-1" onClick={() => setHapusTarget(selected)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Hapus
                      </Button>
                    </div>
                  ) : null}
                </Card>
              </motion.div>
            ) : (
              <Card>
                <p className="text-sm text-[var(--text-muted)] ">
                  Pilih salah satu kartu di bagan untuk melihat nama, jabatan, dan deskripsinya di sini.
                </p>
              </Card>
            )}
          </div>
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah anggota struktur' : 'Tambah anggota struktur'}>
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="struktur-nama" className={labelClass}>Nama</label>
            <input id="struktur-nama" className={inputClass} value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Contoh: Iksan Maulana" maxLength={100} />
          </div>
          <div>
            <label htmlFor="struktur-jabatan" className={labelClass}>Jabatan</label>
            <input id="struktur-jabatan" className={inputClass} value={jabatan} onChange={(e) => setJabatan(e.target.value)} placeholder="Contoh: Ketua Kelas" maxLength={100} />
          </div>
          <div>
            <label htmlFor="struktur-atasan" className={labelClass}>Atasan</label>
            <select id="struktur-atasan" className={inputClass} value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">Tidak ada (paling atas)</option>
              {items
                .filter((x) => x.id !== editing?.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nama} ({x.jabatan})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="struktur-deskripsi" className={labelClass}>Deskripsi (opsional)</label>
            <textarea id="struktur-deskripsi" className={`${inputClass} min-h-20 resize-y`} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Tugas dan tanggung jawab jabatan ini..." />
          </div>
          <div>
            <label htmlFor="struktur-urutan" className={labelClass}>Urutan tampil</label>
            <input id="struktur-urutan" type="number" min="0" className={inputClass} value={urutan} onChange={(e) => setUrutan(e.target.value)} />
          </div>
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus dari struktur?">
        <p className="text-sm text-[var(--text-muted)] ">
          {hapusTarget?.nama} ({hapusTarget?.jabatan}) akan dihapus dari bagan. Anggota di bawahnya, kalau ada,
          akan naik ke tingkat atas.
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
