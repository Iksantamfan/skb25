import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, CalendarDays, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { hariMingguWIB, jamMenitWIB } from '../lib/waktu';
import { kirimNotifPaksa } from '../lib/push';
import { can, useRoles } from '../lib/roles';
import { gulirKeItem } from '../lib/scroll';
import { pesanSimpanRamah } from '../lib/pesanSimpan';
import { KELAS_PER_PAKET, labelPaketKelas, usePaketKelas, type Paket } from '../lib/paket';
import PemilihPaketKelas from '../components/PemilihPaketKelas';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, NotConfigured, PageHeader, Peringatan } from '../components/ui';
import PerubahanJadwalAdmin from '../components/PerubahanJadwalAdmin';

export const HARI_NAMA = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

export function hariIni(): number | null {
  const day = hariMingguWIB();
  return day >= 1 && day <= 5 ? day : null;
}

export function jamKeMenit(jam: string): number {
  const [h, m] = jam.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function isMissingTable(message: string): boolean {
  return message.includes('PGRST205') || message.includes('42P01') || message.includes('does not exist');
}

interface JadwalRow {
  id: string;
  paket: Paket;
  kelas: string;
  hari: number;
  jam_mulai: string;
  jam_selesai: string;
  mapel: string;
  guru: string | null;
}

const inputClass =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[var(--text)] ';

export default function JadwalPage() {
  const roles = useRoles();
  const canDo = useCallback((action: string): boolean => can(roles, action), [roles]);
  const bolehUbah = canDo('jadwal');

  const { paket, kelas, aturPaket, aturKelas } = usePaketKelas();
  const labelKelas = labelPaketKelas(paket, kelas);

  const [rows, setRows] = useState<JadwalRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (status !== 'loading' && status !== 'error') sudahMuat.current = true;
  }, [status]);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowTick, setNowTick] = useState(0);
  const [tab, setTab] = useState<number>(() => hariIni() ?? 1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<JadwalRow | null>(null);
  const [paketForm, setPaketForm] = useState<Paket>(paket);
  const [kelasForm, setKelasForm] = useState(kelas);
  const [hari, setHari] = useState('1');
  const [jamMulai, setJamMulai] = useState('07:00');
  const [jamSelesai, setJamSelesai] = useState('08:00');
  const [mapel, setMapel] = useState('');
  const [guru, setGuru] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [hapusTarget, setHapusTarget] = useState<JadwalRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setStatus('loading');
    setErrorMsg('');
    const { data, error } = await supabase
      .from('jadwal_pelajaran')
      .select('*')
      .eq('paket', paket)
      .eq('kelas', kelas)
      .order('hari', { ascending: true })
      .order('jam_mulai', { ascending: true });
    if (error) {
      if (isMissingTable(error.message)) {
        setRows([]);
        setStatus('ready');
        return;
      }
      setErrorMsg('Jadwal tidak bisa dimuat. Periksa koneksi lalu coba lagi.');
      setStatus('error');
      return;
    }
    setRows((data ?? []) as JadwalRow[]);
    setStatus('ready');
  }, [paket, kelas]);

  // ?paket=B&kelas=8 (mis. dari tautan cetak) mengalahkan pilihan tersimpan.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get('paket');
    const k = params.get('kelas');
    if (p && (p === 'A' || p === 'B' || p === 'C')) {
      aturPaket(p as Paket);
      if (k && KELAS_PER_PAKET[p as Paket].includes(k)) aturKelas(k);
    } else if (k) {
      // Hanya kelas: paket ikut kelasnya.
      for (const pp of ['A', 'B', 'C'] as const) {
        if (KELAS_PER_PAKET[pp].includes(k)) {
          aturPaket(pp);
          aturKelas(k);
          break;
        }
      }
    }
    // Sekali saat mount saja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured) void muat();
  }, [muat]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const hariIniNum = hariIni();
  const menitSekarang = useMemo(() => {
    void nowTick;
    const { jam, menit } = jamMenitWIB();
    return jam * 60 + menit;
  }, [nowTick]);

  const perHari = useMemo(() => {
    const map = new Map<number, JadwalRow[]>();
    for (const row of rows) {
      const list = map.get(row.hari) ?? [];
      list.push(row);
      map.set(row.hari, list);
    }
    return map;
  }, [rows]);

  const tampil = perHari.get(tab) ?? [];

  function sedangBerlangsung(row: JadwalRow): boolean {
    if (row.hari !== hariIniNum) return false;
    const mulai = jamKeMenit(row.jam_mulai);
    const selesai = jamKeMenit(row.jam_selesai);
    return menitSekarang >= mulai && menitSekarang < selesai;
  }

  function bukaTambah() {
    setEditing(null);
    setPaketForm(paket);
    setKelasForm(kelas);
    setHari(String(tab));
    setJamMulai('07:00');
    setJamSelesai('08:00');
    setMapel('');
    setGuru('');
    setFormError('');
    setFormOpen(true);
  }

  function bukaUbah(row: JadwalRow) {
    setEditing(row);
    setPaketForm(row.paket);
    setKelasForm(row.kelas);
    setHari(String(row.hari));
    setJamMulai(row.jam_mulai.slice(0, 5));
    setJamSelesai(row.jam_selesai.slice(0, 5));
    setMapel(row.mapel);
    setGuru(row.guru ?? '');
    setFormError('');
    setFormOpen(true);
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!mapel.trim()) {
      setFormError('Mata pelajaran wajib diisi.');
      return;
    }
    if (jamKeMenit(jamSelesai) <= jamKeMenit(jamMulai)) {
      setFormError('Jam selesai harus lebih lambat dari jam mulai.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        paket: paketForm,
        kelas: kelasForm,
        hari: Number(hari),
        jam_mulai: `${jamMulai}:00`,
        jam_selesai: `${jamSelesai}:00`,
        mapel: mapel.trim(),
        // Jadwal asli SKB 25 tidak mencantumkan nama guru — boleh kosong.
        guru: guru.trim() || null,
      };
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = editing ? editing.id : null;
      if (editing) {
        const { error } = await supabase.from('jadwal_pelajaran').update(payload).eq('id', editing.id);
        if (error) throw new Error(error.message);
      } else {
        const { data: baru, error } = await supabase
          .from('jadwal_pelajaran')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw new Error(error.message);
        idBaru = (baru as { id: string } | null)?.id ?? null;
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan — tampilkan peringatan saja.
      setPeringatanNotif(null);
      const hasilNotif = await kirimNotifPaksa({
        title: editing
          ? `Jadwal diubah: ${payload.mapel} — ${labelPaketKelas(payload.paket, payload.kelas)} · ${HARI_NAMA[payload.hari - 1]}`
          : `Jadwal baru: ${payload.mapel} — ${labelPaketKelas(payload.paket, payload.kelas)} · ${HARI_NAMA[payload.hari - 1]}`,
        body: `${jamMulai}–${jamSelesai}${payload.guru ? ` · ${payload.guru}` : ''}`,
        url: `/jadwal?paket=${payload.paket}&kelas=${payload.kelas}`,
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Jadwal tersimpan, tapi notifikasi gagal terkirim ke HP siswa.');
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
    const { error } = await supabase.from('jadwal_pelajaran').delete().eq('id', hapusTarget.id);
    setDeleting(false);
    if (error) {
      setErrorMsg('Jadwal tidak bisa dihapus. Coba lagi.');
      setStatus('error');
      setHapusTarget(null);
      return;
    }
    const target = hapusTarget;
    setPeringatanNotif(null);
    const hasilNotif = await kirimNotifPaksa({
      title: `Jadwal dihapus: ${target.mapel} — ${labelPaketKelas(target.paket, target.kelas)} · ${HARI_NAMA[target.hari - 1]}`,
      body: `${target.jam_mulai.slice(0, 5)}–${target.jam_selesai.slice(0, 5)}${target.guru ? ` · ${target.guru}` : ''}`,
      url: `/jadwal?paket=${target.paket}&kelas=${target.kelas}`,
    });
    if (hasilNotif === 'gagal') {
      setPeringatanNotif('Jadwal terhapus, tapi notifikasi gagal terkirim ke HP siswa.');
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
        title="Jadwal Pelajaran"
        description={`Jadwal KBM SKB 25 · ${labelKelas} · Senin sampai Jumat. Hari ini ditandai supaya mudah dicek tiap pagi.`}
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaTambah}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah
            </Button>
          ) : undefined
        }
      />

      {peringatanNotif && (
        <div className="mt-4">
          <Peringatan>{peringatanNotif}</Peringatan>
        </div>
      )}

      <div className="mt-5">
        <PemilihPaketKelas paket={paket} kelas={kelas} onPaket={aturPaket} onKelas={aturKelas} />
      </div>

      <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Pilih hari">
        {HARI_NAMA.map((nama, i) => {
          const h = i + 1;
          const aktif = tab === h;
          const isToday = hariIniNum === h;
          const jumlah = perHari.get(h)?.length ?? 0;
          return (
            <button
              key={nama}
              type="button"
              role="tab"
              aria-selected={aktif}
              onClick={() => setTab(h)}
              className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                aktif
                  ? 'border-[var(--teal)] bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
                  : 'border-white/70 bg-white/60 text-[var(--text)] hover:border-teal-300 '
              }`}
            >
              {nama}
              {isToday ? (
                <span className={`rounded-full px-2 py-0.5 text-xs ${aktif ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-700 '}`}>
                  Hari ini
                </span>
              ) : null}
              <span className={`text-xs ${aktif ? 'text-white/80' : 'text-[var(--text-muted)]'}`}>{jumlah}</span>
            </button>
          );
        })}
      </div>

      {status === 'loading' ? (
        <div className="mt-10">
          <LoadingSpinner label="Memuat jadwal..." />
        </div>
      ) : status === 'error' ? (
        <div className="mt-10">
          <EmptyState
            icon={<CalendarDays className="h-8 w-8 text-red-500" aria-hidden="true" />}
            title="Jadwal gagal dimuat"
            description={errorMsg}
            action={<Button onClick={() => void muat()}>Coba lagi</Button>}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<CalendarDays className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title={`Belum ada jadwal ${labelKelas}`}
            description="Jadwal pelajaran akan muncul di sini setelah pengurus mengisinya."
            action={bolehUbah ? <Button onClick={bukaTambah}>Isi jadwal pertama</Button> : undefined}
          />
        </div>
      ) : tampil.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<BookOpen className="h-8 w-8 text-[var(--teal)]" aria-hidden="true" />}
            title={`Tidak ada pelajaran hari ${HARI_NAMA[tab - 1]} · ${labelKelas}`}
            description="Hari ini kosong, tidak ada jadwal pelajaran yang tercatat untuk kelas ini."
          />
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {tampil.map((row) => {
            const sedang = sedangBerlangsung(row);
            return (
              <motion.div
                key={row.id}
                data-item-id={row.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Card
                  className={
                    sedang
                      ? 'border-amber-300 bg-amber-50/70 '
                      : undefined
                  }
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        sedang ? 'bg-amber-500 text-white' : 'bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
                      }`}
                    >
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-bold text-[var(--text)] ">{row.mapel}</p>
                        {sedang ? <Badge tone="amber">Sedang berlangsung</Badge> : null}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-[var(--text-muted)] ">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {row.jam_mulai.slice(0, 5)} sampai {row.jam_selesai.slice(0, 5)}
                        </span>
                        <span>{row.guru ? `Guru: ${row.guru}` : 'Guru: belum diisi'}</span>
                      </p>
                    </div>
                    {bolehUbah ? (
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" onClick={() => bukaUbah(row)} aria-label={`Ubah ${row.mapel}`}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" onClick={() => setHapusTarget(row)} aria-label={`Hapus ${row.mapel}`}>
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
      )}

      <PerubahanJadwalAdmin />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Ubah jadwal' : 'Tambah jadwal'}>
        <form onSubmit={simpan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="paket" className={labelClass}>Paket</label>
              <select
                id="paket"
                className={inputClass}
                value={paketForm}
                onChange={(e) => {
                  const p = e.target.value as Paket;
                  setPaketForm(p);
                  setKelasForm(KELAS_PER_PAKET[p][0]);
                }}
              >
                <option value="A">Paket A · SD</option>
                <option value="B">Paket B · SMP</option>
                <option value="C">Paket C · SMA</option>
              </select>
            </div>
            <div>
              <label htmlFor="kelas" className={labelClass}>Kelas</label>
              <select id="kelas" className={inputClass} value={kelasForm} onChange={(e) => setKelasForm(e.target.value)}>
                {KELAS_PER_PAKET[paketForm].map((k) => (
                  <option key={k} value={k}>Kelas {k}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="hari" className={labelClass}>Hari</label>
            <select id="hari" className={inputClass} value={hari} onChange={(e) => setHari(e.target.value)}>
              {HARI_NAMA.map((nama, i) => (
                <option key={nama} value={i + 1}>{nama}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="jam-mulai" className={labelClass}>Jam mulai</label>
              <input id="jam-mulai" type="time" className={inputClass} value={jamMulai} onChange={(e) => setJamMulai(e.target.value)} />
            </div>
            <div>
              <label htmlFor="jam-selesai" className={labelClass}>Jam selesai</label>
              <input id="jam-selesai" type="time" className={inputClass} value={jamSelesai} onChange={(e) => setJamSelesai(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="mapel" className={labelClass}>Mata pelajaran</label>
            <input id="mapel" className={inputClass} value={mapel} onChange={(e) => setMapel(e.target.value)} placeholder="Contoh: Matematika" maxLength={100} />
          </div>
          <div>
            <label htmlFor="guru" className={labelClass}>Guru <span className="font-normal text-[var(--text-muted)]">(boleh kosong — jadwal asli belum mencantumkan nama guru)</span></label>
            <input id="guru" className={inputClass} value={guru} onChange={(e) => setGuru(e.target.value)} placeholder="Contoh: Bu Ratna" maxLength={100} />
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus jadwal?">
        <p className="text-sm text-[var(--text-muted)] ">
          Jadwal {hapusTarget?.mapel} hari {hapusTarget ? HARI_NAMA[hapusTarget.hari - 1] : ''} pukul{' '}
          {hapusTarget?.jam_mulai.slice(0, 5)} akan dihapus dan tidak bisa dikembalikan.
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
