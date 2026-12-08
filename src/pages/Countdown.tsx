import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, CalendarDays, Clock, Paperclip, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { awalHariWIBISO, selisihHariWIB, tanggalHariIniWIB } from '../lib/waktu';
import { can, useRoles } from '../lib/roles';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader } from '../components/ui';
import LampiranManager from '../components/LampiranManager';

function isMissingTable(message: string): boolean {
  return message.includes('PGRST205') || message.includes('42P01') || message.includes('does not exist');
}

interface Ulangan {
  id: string;
  mapel: string;
  judul: string;
  tanggal: string;
  keterangan: string | null;
  materi_id: string | null;
}

interface MateriOpsi {
  id: string;
  mapel: string;
  judul: string;
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] ';

function formatTanggalPanjang(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function FlipDigit({ value, merah }: { value: string; merah: boolean }) {
  return (
    <span
      className={`relative inline-flex h-14 w-11 items-center justify-center overflow-hidden rounded-xl text-2xl font-bold tabular-nums sm:h-16 sm:w-14 sm:text-3xl ${
        merah
          ? 'bg-red-100 text-red-700 '
          : 'bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
      }`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: -16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 16, opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function UnitFlip({ angka, label, merah }: { angka: number; label: string; merah: boolean }) {
  const teks = String(Math.max(0, angka)).padStart(2, '0');
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex gap-1">
        <FlipDigit value={teks[0]} merah={merah} />
        <FlipDigit value={teks[1]} merah={merah} />
      </div>
      <span className="text-xs font-semibold text-[var(--text-muted)] ">{label}</span>
    </div>
  );
}

export default function CountdownPage() {
  const roles = useRoles();
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles]);
  const bolehUbah = canDo('ulangan');

  const [items, setItems] = useState<Ulangan[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true;
  }, [status]);
  const [errorMsg, setErrorMsg] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Ulangan | null>(null);
  const [mapel, setMapel] = useState('');
  const [judul, setJudul] = useState('');
  const [tanggal, setTanggal] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [materiId, setMateriId] = useState('');
  const [materiList, setMateriList] = useState<MateriOpsi[]>([]);
  const [lampiranTarget, setLampiranTarget] = useState<Ulangan | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [hapusTarget, setHapusTarget] = useState<Ulangan | null>(null);
  const [deleting, setDeleting] = useState(false);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setStatus('loading');
    setErrorMsg('');
    const [ulanganRes, materiRes] = await Promise.all([
      supabase
        .from('ulangan')
        .select('*')
        // Dari awal hari ini (WIB), bukan dari jam sekarang: ulangan hari
        // ini yang jamnya sudah lewat tetap tampil di daftar admin.
        .gte('tanggal', awalHariWIBISO(tanggalHariIniWIB()))
        .order('tanggal', { ascending: true }),
      supabase
        .from('materi')
        .select('id, mapel, judul')
        .eq('diarsipkan', false)
        .order('mapel', { ascending: true })
        .order('judul', { ascending: true }),
    ]);
    const { data, error } = ulanganRes;
    if (!materiRes.error) setMateriList((materiRes.data ?? []) as MateriOpsi[]);
    if (error) {
      if (isMissingTable(error.message)) {
        setItems([]);
        setStatus('ready');
        return;
      }
      setErrorMsg('Daftar ulangan tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    setItems((data ?? []) as Ulangan[]);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) void muat();
  }, [muat]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // "Mendatang" dihitung dari tanggal kalender WIB, bukan dari jam:
  // ulangan hari ini tetap tampil walau jamnya sudah lewat.
  const mendatang = useMemo(
    () => items.filter((item) => selisihHariWIB(item.tanggal) >= 0),
    [items],
  );
  const terdekat = mendatang[0] ?? null;

  const sisa = useMemo(() => {
    if (!terdekat) return null;
    const selisih = Math.max(0, new Date(terdekat.tanggal).getTime() - now);
    return {
      totalMs: selisih,
      hari: Math.floor(selisih / 86_400_000),
      jam: Math.floor(selisih / 3_600_000) % 24,
      menit: Math.floor(selisih / 60_000) % 60,
      detik: Math.floor(selisih / 1_000) % 60,
    };
  }, [terdekat, now]);

  // "Besok" dari hari kalender WIB, bukan dari sisa < 24 jam: ulangan
  // hari ini tidak boleh berlabel "Besok!".
  const hariTerdekat = terdekat ? selisihHariWIB(terdekat.tanggal) : null;
  const besok = hariTerdekat === 1;
  const hariIni = hariTerdekat === 0;

  function bukaTambah() {
    setEditing(null);
    setMapel('');
    setJudul('');
    setTanggal('');
    setKeterangan('');
    setMateriId('');
    setFormError('');
    setFormOpen(true);
  }

  function bukaUbah(item: Ulangan) {
    setEditing(item);
    setMapel(item.mapel);
    setJudul(item.judul);
    setTanggal(toLocalInput(item.tanggal));
    setKeterangan(item.keterangan ?? '');
    setMateriId(item.materi_id ?? '');
    setFormError('');
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!mapel.trim() || !judul.trim() || !tanggal) {
      setFormError('Mapel, judul, dan tanggal ulangan wajib diisi.');
      return;
    }
    const tanggalIso = new Date(tanggal).toISOString();
    if (Number.isNaN(new Date(tanggal).getTime())) {
      setFormError('Tanggal tidak valid.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        mapel: mapel.trim(),
        judul: judul.trim(),
        tanggal: tanggalIso,
        keterangan: keterangan.trim() || null,
        materi_id: materiId || null,
      };
      if (editing) {
        const { error } = await supabase.from('ulangan').update(payload).eq('id', editing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('ulangan').insert(payload);
        if (error) throw new Error(error.message);
      }
      setFormOpen(false);
      await muat();
    } catch (err) {
      setFormError(err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan ulangan.');
    } finally {
      setSaving(false);
    }
  }

  async function hapus() {
    if (!hapusTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('ulangan').delete().eq('id', hapusTarget.id);
    setDeleting(false);
    if (error) {
      setErrorMsg('Ulangan tidak bisa dihapus. Coba lagi.');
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
      <PageHeader
        title="Hitung Mundur Ulangan"
        description="Ulangan terdekat dihitung mundur tiap detik, supaya tidak ada yang kaget di hari H."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah ulangan
            </Button>
          ) : undefined
        }
      />

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat ulangan..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<Timer className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Ulangan gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : !terdekat || !sisa ? (
        <div className="mt-10">
          <EmptyState
            icon={<Timer className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title="Belum ada ulangan mendatang"
            description="Jadwal ulangan akan muncul di sini setelah pengurus kelas menambahkannya."
            action={bolehUbah ? <Button onClick={bukaTambah}>Tambah ulangan pertama</Button> : undefined}
          />
        </div>
      ) : (
        <>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="mt-5"
          >
            <Card
              className={
                besok || hariIni
                  ? 'border-red-300 bg-red-50 '
                  : 'border-emerald-200 bg-emerald-50/60 '
              }
            >
              <div className="flex flex-col items-center gap-4 py-2 text-center">
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    besok || hariIni ? 'bg-red-500 text-white' : 'bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
                  }`}
                >
                  <Timer className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--text-muted)] ">
                    {terdekat.mapel}
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold text-[var(--text)] ">
                    {terdekat.judul}
                  </h2>
                  <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-[var(--text-muted)] ">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    {formatTanggalPanjang(terdekat.tanggal)} pukul {formatJam(terdekat.tanggal)}
                  </p>
                  {hariIni ? (
                    <div className="mt-2">
                      <Badge tone="red">Hari ini!</Badge>
                    </div>
                  ) : besok ? (
                    <div className="mt-2">
                      <Badge tone="red">Besok!</Badge>
                    </div>
                  ) : null}
                </div>
                <div className="flex items-start gap-2 sm:gap-3" aria-live="off">
                  <UnitFlip angka={sisa.hari} label="Hari" merah={besok || hariIni} />
                  <UnitFlip angka={sisa.jam} label="Jam" merah={besok || hariIni} />
                  <UnitFlip angka={sisa.menit} label="Menit" merah={besok || hariIni} />
                  <UnitFlip angka={sisa.detik} label="Detik" merah={besok || hariIni} />
                </div>
                {terdekat.keterangan ? (
                  <p className="max-w-md text-sm text-[var(--text-muted)] ">{terdekat.keterangan}</p>
                ) : null}
              </div>
            </Card>
          </motion.div>

          <h2 className="mt-8 text-lg font-bold text-[var(--text)] ">
            Semua ulangan mendatang
          </h2>
          <div className="mt-4 space-y-3">
            {mendatang.map((item, idx) => {
              const isNearest = idx === 0;
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.04 }}
                >
                  <Card className={isNearest ? 'border-sky-300 ' : undefined}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d9488] to-sky-600 text-white">
                        <BookOpen className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-bold text-[var(--text)] ">{item.judul}</p>
                          {isNearest ? <Badge tone="green">Terdekat</Badge> : null}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)] ">
                          <span>{item.mapel}</span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatTanggalPanjang(item.tanggal)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatJam(item.tanggal)}
                          </span>
                        </p>
                        {item.keterangan ? (
                          <p className="mt-1 text-sm text-[var(--text-muted)] ">{item.keterangan}</p>
                        ) : null}
                      </div>
                      {bolehUbah ? (
                        <div className="flex shrink-0 gap-1">
                          <Button variant="ghost" onClick={() => setLampiranTarget(item)} aria-label={`Lampiran ${item.judul}`}>
                            <Paperclip className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button variant="ghost" onClick={() => bukaUbah(item)} aria-label={`Ubah ${item.judul}`}>
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button variant="ghost" onClick={() => setHapusTarget(item)} aria-label={`Hapus ${item.judul}`}>
                            <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </>
      )}

      {lampiranTarget && (
        <LampiranManager
          open={lampiranTarget !== null}
          onClose={() => setLampiranTarget(null)}
          parentType="ulangan"
          parentId={lampiranTarget.id}
          judulInduk={lampiranTarget.judul}
        />
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah ulangan' : 'Tambah ulangan'}>
        <form onSubmit={simpan} className="space-y-4">
          <div>
            <label htmlFor="ulangan-mapel" className={labelClass}>Mata pelajaran</label>
            <input id="ulangan-mapel" className={inputClass} value={mapel} onChange={(e) => setMapel(e.target.value)} placeholder="Contoh: Matematika" maxLength={100} />
          </div>
          <div>
            <label htmlFor="ulangan-judul" className={labelClass}>Judul ulangan</label>
            <input id="ulangan-judul" className={inputClass} value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Contoh: Ulangan Bab 3" maxLength={200} />
          </div>
          <div>
            <label htmlFor="ulangan-tanggal" className={labelClass}>Tanggal dan jam</label>
            <input id="ulangan-tanggal" type="datetime-local" className={inputClass} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ulangan-keterangan" className={labelClass}>Keterangan (opsional)</label>
            <textarea id="ulangan-keterangan" className={`${inputClass} min-h-20 resize-y`} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} placeholder="Contoh: Bab 3 dan 4, bawa kalkulator" />
          </div>
          <div>
            <label htmlFor="ulangan-materi" className={labelClass}>Materi terkait (opsional)</label>
            <select id="ulangan-materi" className={inputClass} value={materiId} onChange={(e) => setMateriId(e.target.value)}>
              <option value="">— Tidak ada materi terkait —</option>
              {materiList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.mapel} — {m.judul}
                </option>
              ))}
            </select>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Kalau dipilih, kartu ulangan menampilkan tombol "Materi terkait" ke halaman Materi.
            </p>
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus ulangan?">
        <p className="text-sm text-[var(--text-muted)] ">
          Ulangan "{hapusTarget?.judul}" ({hapusTarget?.mapel}) akan dihapus dan tidak bisa dikembalikan.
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
