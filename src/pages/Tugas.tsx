import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, ClipboardCheck, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../lib/device';
import { kirimNotifPaksa } from '../lib/push';
import { gabungDaftarMapel } from '../lib/mapel';
import { buatIdUnik, daftarGambarItem, validasiDaftarGambar } from '../lib/gambar';
import { can, useRoles } from '../lib/roles';
import {
  batalkanSelesai,
  daftarSelesai,
  modeCentang,
  muatRingkasanSelesai,
  muatSelesaiSaya,
  tandaiSelesai,
} from '../lib/tugasSelesai';
import type { PenyelesaianTugas, RingkasanSelesai } from '../lib/tugasSelesai';
import { gulirKeItem } from '../lib/scroll';
import { pesanSimpanRamah } from '../lib/pesanSimpan';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, PageHeader, Peringatan } from '../components/ui';
import { TombolBagikanWA } from '../components/TombolBagikanWA';
import { pesanTugas } from '../lib/bagikanWA';
import GambarGaleriPicker, { hapusFileLampiranDariUrl } from '../components/GambarGaleriPicker';
import LampiranManager from '../components/LampiranManager';
import KelompokPresentasiSection from '../components/KelompokPresentasi';

interface TugasRow {
  id: string;
  judul: string;
  mapel: string;
  deskripsi: string | null;
  deadline: string;
  gambar_url: string | null;
  gambar_urls: string[] | null;
}

const inputKelas =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelKelas = 'mb-1.5 block text-sm font-medium text-[var(--text)] ';

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function keInputLokal(iso: string): string {
  const d = new Date(iso);
  const isi = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${isi(d.getMonth() + 1)}-${isi(d.getDate())}T${isi(d.getHours())}:${isi(d.getMinutes())}`;
}

type StatusDeadline = 'terlambat' | 'mendesak' | 'dekat' | 'lama';

function statusDeadline(deadline: string, selesai: boolean): StatusDeadline {
  if (selesai) return 'lama';
  const sisa = new Date(deadline).getTime() - Date.now();
  if (sisa < 0) return 'terlambat';
  if (sisa < 24 * 60 * 60 * 1000) return 'mendesak';
  if (sisa < 3 * 24 * 60 * 60 * 1000) return 'dekat';
  return 'lama';
}

export default function TugasPage() {
  const roles = useRoles();
  const bolehUbah = can(roles, 'tugas');
  const { user, memberLogin, roles: peranAuth } = useAuth();
  // v10.35: mode centang — pengelola yang login + terikat (sekretaris/
  // ketua) centangnya tercatat atas nama di DB; admin (tidak terikat)
  // tetap per perangkat seperti dulu.
  const mode = modeCentang(user?.id ?? null, memberLogin, (peranAuth ?? []).includes('admin'));
  // Kelompok presentasi hanya sekretaris (v10.29, T9): RLS
  // kelompok_presentasi sekretaris saja, jadi ketua tidak diberi form-nya.
  const bolehKelolaKelompok = can(roles, 'kelompok_presentasi');

  const [rows, setRows] = useState<TugasRow[]>([]);
  const [selesaiSet, setSelesaiSet] = useState<Set<string>>(new Set());
  // v10.35: hitungan x/23 + daftar nama per tugas (pengelola).
  const [ringkasan, setRingkasan] = useState<Map<string, RingkasanSelesai>>(new Map());
  const [daftarNama, setDaftarNama] = useState<{ id: string; nama: string }[]>([]);
  const [rincianBuka, setRincianBuka] = useState<Set<string>>(new Set());
  const [rincianData, setRincianData] = useState<Record<string, PenyelesaianTugas[]>>({});
  const [rincianMemuat, setRincianMemuat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [gagal, setGagal] = useState<string | null>(null);
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (!memuat && !gagal) sudahMuat.current = true;
  }, [memuat, gagal]);
  const [pesan, setPesan] = useState<string | null>(null);
  const deviceId = useMemo(() => getDeviceId(), []);

  const [modalBuka, setModalBuka] = useState(false);
  const [modeEdit, setModeEdit] = useState<TugasRow | null>(null);
  const [judul, setJudul] = useState('');
  const [mapel, setMapel] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [deadline, setDeadline] = useState('');
  // Foto (v10.42, multi, maks 10): daftar saat ini di form + daftar
  // saat form dibuka (untuk bersih-bersih file yang dihapus setelah
  // simpan). Foto pertama daftar = sampul (kolom gambar_url lama).
  // itemId dibuat di klien saat tambah baru — dipakai sebagai id baris
  // DAN folder Storage (tugas/<id>/...) supaya upload bisa jalan
  // sebelum baris tersimpan.
  const [itemId, setItemId] = useState('');
  const [gambarDaftar, setGambarDaftar] = useState<string[]>([]);
  const [gambarDaftarAwal, setGambarDaftarAwal] = useState<string[]>([]);
  const [mengunggahGambar, setMengunggahGambar] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [hapusTarget, setHapusTarget] = useState<TugasRow | null>(null);
  const [menghapus, setMenghapus] = useState(false);
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null);

  const [lampiranTarget, setLampiranTarget] = useState<TugasRow | null>(null);
  const [tempelKelompok, setTempelKelompok] = useState('');
  const [tempelMapel, setTempelMapel] = useState('');
  const [tempelJudul, setTempelJudul] = useState('');
  const [tempelTanggal, setTempelTanggal] = useState('');
  const [daftarMapelKelompok, setDaftarMapelKelompok] = useState<string[]>([]);
  const [tempelError, setTempelError] = useState<string | null>(null);
  const [menempel, setMenempel] = useState(false);
  const [kelompokRefresh, setKelompokRefresh] = useState(0);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);

    const { data, error } = await supabase
      .from('tugas')
      .select('id, judul, mapel, deskripsi, deadline, gambar_url, gambar_urls')
      .eq('diarsipkan', false)
      .order('deadline', { ascending: true });
    if (error) {
      setGagal(`Gagal memuat tugas: ${pesanError(error)}`);
      setRows([]);
      setMemuat(false);
      return;
    }
    setRows((data ?? []) as TugasRow[]);
    setRingkasan(await muatRingkasanSelesai());
    // Wali Kelas BUKAN siswa: jangan masuk hitungan/daftar Belum.
    const { data: profil } = await supabase.from('profiles').select('id, nama, jabatan');
    if (profil) {
      setDaftarNama(
        (profil as { id: string; nama: string; jabatan?: string | null }[])
          .filter((p) => (p.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
          .map((p) => ({ id: p.id, nama: p.nama })),
      );
    }

    // Centang milik sendiri: DB kalau login + terikat, kalau tidak tetap
    // per perangkat (admin) seperti dulu.
    if (mode === 'db') {
      setSelesaiSet(await muatSelesaiSaya());
    } else {
      const { data: selesai, error: errSelesai } = await supabase
        .from('tugas_selesai_perangkat')
        .select('tugas_id')
        .eq('device_id', deviceId);
      if (!errSelesai && selesai) {
        setSelesaiSet(new Set(selesai.map((s: { tugas_id: string }) => s.tugas_id)));
      }
    }
    setMemuat(false);
  }, [deviceId, mode]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Daftar mapel untuk form tempel kelompok (dari jadwal + mapel kelompok).
  useEffect(() => {
    void (async () => {
      const [jadwalRes, kelompokRes] = await Promise.all([
        supabase.from('jadwal_pelajaran').select('mapel'),
        supabase.from('kelompok_presentasi').select('mapel').eq('diarsipkan', false),
      ]);
      setDaftarMapelKelompok(
        gabungDaftarMapel(
          ((jadwalRes.data ?? []) as { mapel: string }[]).map((j) => j.mapel),
          ((kelompokRes.data ?? []) as { mapel: string }[]).map((k) => k.mapel),
        ),
      );
    })();
  }, []);

  const jumlahBelum = useMemo(() => rows.filter((r) => !selesaiSet.has(r.id)).length, [rows, selesaiSet]);

  const toggleSelesai = async (tugas: TugasRow) => {
    const sudah = selesaiSet.has(tugas.id);
    setPesan(null);
    // v10.35: pengelola yang terikat centangnya tercatat atas nama di DB.
    if (mode === 'db') {
      const { error } = sudah
        ? await batalkanSelesai(tugas.id)
        : await tandaiSelesai(tugas.id);
      if (error) {
        setPesan(`Gagal menyimpan: ${pesanError(error)}`);
        return;
      }
      setSelesaiSet((lama) => {
        const baru = new Set(lama);
        if (sudah) baru.delete(tugas.id);
        else baru.add(tugas.id);
        return baru;
      });
      setRingkasan((lama) => {
        const baru = new Map(lama);
        const r = baru.get(tugas.id);
        if (r) {
          baru.set(tugas.id, {
            ...r,
            jumlah: Math.max(0, r.jumlah + (sudah ? -1 : 1)),
          });
        }
        return baru;
      });
      if (!sudah) {
        confetti({
          particleCount: 70,
          spread: 75,
          startVelocity: 28,
          origin: { y: 0.7 },
          colors: ['#059669', '#10b981', '#d97706', '#fbbf24'],
          disableForReducedMotion: true,
        });
      }
      return;
    }
    // Admin (tidak terikat): centang per perangkat seperti dulu.
    if (sudah) {
      const { error } = await supabase
        .from('tugas_selesai_perangkat')
        .delete()
        .eq('tugas_id', tugas.id)
        .eq('device_id', deviceId);
      if (error) {
        setPesan(`Gagal membatalkan: ${pesanError(error)}`);
        return;
      }
      setSelesaiSet((lama) => {
        const baru = new Set(lama);
        baru.delete(tugas.id);
        return baru;
      });
    } else {
      const { error } = await supabase
        .from('tugas_selesai_perangkat')
        .insert({ tugas_id: tugas.id, device_id: deviceId });
      if (error) {
        setPesan(pesanSimpanRamah(error));
        return;
      }
      setSelesaiSet((lama) => new Set(lama).add(tugas.id));
      confetti({
        particleCount: 70,
        spread: 75,
        startVelocity: 28,
        origin: { y: 0.7 },
        colors: ['#059669', '#10b981', '#d97706', '#fbbf24'],
        disableForReducedMotion: true,
      });
    }
  };

  // v10.35: rincian siapa sudah / belum mengerjakan satu tugas (pengelola).
  const toggleRincian = async (tugas: TugasRow) => {
    if (rincianBuka.has(tugas.id)) {
      setRincianBuka((lama) => {
        const baru = new Set(lama);
        baru.delete(tugas.id);
        return baru;
      });
      return;
    }
    setRincianBuka((lama) => new Set(lama).add(tugas.id));
    if (!(tugas.id in rincianData)) {
      setRincianMemuat(tugas.id);
      const daftar = await daftarSelesai(tugas.id);
      setRincianData((lama) => ({ ...lama, [tugas.id]: daftar }));
      setRincianMemuat(null);
    }
  };

  const bukaFormTambah = () => {
    setModeEdit(null);
    setJudul('');
    setMapel('');
    setDeskripsi('');
    setDeadline('');
    setItemId(buatIdUnik());
    setGambarDaftar([]);
    setGambarDaftarAwal([]);
    setMengunggahGambar(false);
    setFormError(null);
    setModalBuka(true);
  };

  const bukaFormEdit = (row: TugasRow) => {
    setModeEdit(row);
    setJudul(row.judul);
    setMapel(row.mapel);
    setDeskripsi(row.deskripsi ?? '');
    setDeadline(keInputLokal(row.deadline));
    setItemId(row.id);
    setGambarDaftar(daftarGambarItem(row.gambar_url, row.gambar_urls));
    setGambarDaftarAwal(daftarGambarItem(row.gambar_url, row.gambar_urls));
    setMengunggahGambar(false);
    setFormError(null);
    setModalBuka(true);
  };

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!judul.trim() || !mapel.trim() || !deadline) {
      setFormError('Judul, mata pelajaran, dan deadline wajib diisi.');
      return;
    }
    setMenyimpan(true);
    try {
      const fotoTidakSah = validasiDaftarGambar(gambarDaftar);
      if (fotoTidakSah) {
        setFormError(fotoTidakSah);
        setMenyimpan(false);
        return;
      }
      const isi = {
        judul: judul.trim(),
        mapel: mapel.trim(),
        deskripsi: deskripsi.trim() || null,
        deadline: new Date(deadline).toISOString(),
        // Sampul lama = foto pertama daftar (kompatibel konsumen lama).
        gambar_url: gambarDaftar[0] ?? null,
        gambar_urls: gambarDaftar,
      };
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = modeEdit ? modeEdit.id : null;
      if (modeEdit) {
        const { error } = await supabase.from('tugas').update(isi).eq('id', modeEdit.id);
        if (error) throw error;
        // Foto yang dihapus dari daftar: bersihkan filenya (best-effort).
        for (const urlLama of gambarDaftarAwal) {
          if (!gambarDaftar.includes(urlLama)) {
            await hapusFileLampiranDariUrl(urlLama);
          }
        }
      } else {
        const { data: baru, error } = await supabase
          .from('tugas')
          .insert({ ...isi, id: itemId })
          .select('id')
          .single();
        if (error) throw error;
        idBaru = (baru as { id: string } | null)?.id ?? null;
      }
      // Notifikasi paksa (v10.20): simpan dulu, lalu kirim push. Gagal
      // kirim tidak boleh menggagalkan simpan — tampilkan peringatan saja.
      setPeringatanNotif(null);
      const hasilNotif = await kirimNotifPaksa({
        title: modeEdit
          ? `Tugas diubah: ${judul.trim()} (${mapel.trim()})`
          : `Tugas baru: ${judul.trim()} (${mapel.trim()})`,
        body: `Deadline ${formatTanggal(deadline)}.`,
        url: '/tugas',
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Tugas tersimpan, tapi notifikasi gagal terkirim ke HP siswa.');
      }
      setModalBuka(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(pesanSimpanRamah(err));
    } finally {
      setMenyimpan(false);
    }
  };

  // "Hapus" memindahkan ke Arsip (migrasi 023) — bukan hapus permanen.
  // Tugas yang diarsipkan hilang dari halaman publik dan bisa dipulihkan
  // dari /dashboard/arsip.
  const hapus = async () => {
    if (!hapusTarget) return;
    setMenghapus(true);
    try {
      const { error } = await supabase
        .from('tugas')
        .update({ diarsipkan: true, diarsipkan_pada: new Date().toISOString() })
        .eq('id', hapusTarget.id);
      if (error) throw error;
      // Notifikasi paksa (v10.20): arsip juga perubahan konten.
      const target = hapusTarget;
      setPeringatanNotif(null);
      const hasilNotif = await kirimNotifPaksa({
        title: `Tugas diarsipkan: ${target.judul} (${target.mapel})`,
        body: 'Tugas tidak tampil lagi di halaman publik.',
        url: '/tugas',
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Tugas terarsip, tapi notifikasi gagal terkirim ke HP siswa.');
      }
      setHapusTarget(null);
      await muat();
    } catch (err) {
      setGagal(`Gagal mengarsipkan tugas: ${pesanError(err)}`);
    } finally {
      setMenghapus(false);
    }
  };

  /** Tempel daftar kelompok, satu kelompok per baris. Format per baris:
   *  "Nama Kelompok - anggota1, anggota2" (atau pakai " | " / ": ").
   *  Semua kelompok yang ditempel masuk ke mapel yang dipilih. */
  const tempelKelompokSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!tempelMapel.trim()) {
      setTempelError('Pilih dulu mapel presentasinya.');
      return;
    }
    const baris = tempelKelompok
      .split('\n')
      .map((b) => b.trim())
      .filter(Boolean)
      .map((b) => {
        const pisah = b.split(/\s+[-|:]\s+/);
        if (pisah.length >= 2) {
          return { nama: pisah[0].trim(), anggota: pisah.slice(1).join(' - ').trim() };
        }
        return { nama: b, anggota: '' };
      })
      .filter((k) => k.nama);
    if (baris.length === 0) {
      setTempelError('Tempel minimal satu baris kelompok.');
      return;
    }
    setMenempel(true);
    setTempelError(null);
    try {
      const { data: terakhir } = await supabase
        .from('kelompok_presentasi')
        .select('urutan')
        .order('urutan', { ascending: false })
        .limit(1);
      const dasar = (terakhir?.[0] as { urutan: number } | undefined)?.urutan ?? 0;
      const { error } = await supabase.from('kelompok_presentasi').insert(
        baris.map((k, i) => ({
          nama: k.nama,
          anggota: k.anggota,
          mapel: tempelMapel.trim(),
          judul: tempelJudul.trim() || null,
          tanggal: tempelTanggal || null,
          status: 'belum',
          urutan: dasar + i + 1,
        })),
      );
      if (error) throw error;
      setTempelKelompok('');
      setTempelJudul('');
      setTempelTanggal('');
      setKelompokRefresh((k) => k + 1);
    } catch (err) {
      setTempelError(`Gagal menambah kelompok: ${pesanError(err)}`);
    } finally {
      setMenempel(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daftar Tugas"
        description={
          jumlahBelum > 0
            ? `${jumlahBelum} tugas belum selesai, diurutkan dari deadline terdekat.`
            : 'Semua tugas sudah selesai. Kerja bagus.'
        }
        action={
          <span className="flex flex-wrap items-center gap-2">
            <Link
              to="/dashboard/arsip"
              className="inline-flex min-h-11 items-center rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-semibold text-[var(--text)] backdrop-blur transition hover:border-[var(--teal)]"
            >
              Lihat Arsip
            </Link>
            {bolehUbah ? (
              <Button variant="primary" onClick={bukaFormTambah}>
                <Plus className="h-4 w-4" aria-hidden />
                Tambah tugas
              </Button>
            ) : undefined}
          </span>
        }
      />

      {pesan && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ">
          {pesan}
        </p>
      )}

      {peringatanNotif && <Peringatan>{peringatanNotif}</Peringatan>}

      {memuat && <LoadingSpinner label="Memuat tugas..." />}

      {!memuat && gagal && (
        <Card className="p-5">
          <p className="font-semibold text-red-600 ">Tugas gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)] ">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </Card>
      )}

      {!memuat && !gagal && rows.length === 0 && (
        <EmptyState
          icon={<ClipboardCheck className="h-8 w-8" aria-hidden />}
          title="Belum ada tugas"
          description="Tugas dari guru akan muncul di sini beserta deadline-nya."
          action={
            bolehUbah ? (
              <Button variant="primary" onClick={bukaFormTambah}>
                <Plus className="h-4 w-4" aria-hidden />
                Tambah tugas pertama
              </Button>
            ) : undefined
          }
        />
      )}

      {!memuat && !gagal && rows.length > 0 && (
        <>
          <p className="mb-3 text-sm text-[var(--text-muted)]">
            {mode === 'db'
              ? 'Centang tersimpan di akun kamu — tercatat atas namamu.'
              : 'Centang hanya tersimpan di HP kamu.'}
          </p>
          <ul className="space-y-3">
          {rows.map((tugas) => {
            const selesai = selesaiSet.has(tugas.id);
            const status = statusDeadline(tugas.deadline, selesai);
            const r = ringkasan.get(tugas.id);
            const daftarFoto = daftarGambarItem(tugas.gambar_url, tugas.gambar_urls);
            const border =
              status === 'terlambat'
                ? 'border-red-500/60'
                : status === 'mendesak'
                  ? 'border-red-400/50'
                  : status === 'dekat'
                    ? 'border-amber-400/60'
                    : 'border-white/70 ';
            return (
              <li key={tugas.id} data-item-id={tugas.id}>
                <Card className={`p-4 sm:p-5 ${border} ${selesai ? 'opacity-75' : ''}`}>
                  <div className="flex items-start gap-3">
                    <motion.button
                      type="button"
                      onClick={() => void toggleSelesai(tugas)}
                      whileTap={{ scale: 0.85 }}
                      aria-pressed={selesai}
                      aria-label={selesai ? `Batalkan selesai: ${tugas.judul}` : `Tandai selesai: ${tugas.judul}`}
                      className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition ${
                        selesai
                          ? 'border-[var(--teal)] bg-gradient-to-br from-[#0d9488] to-sky-600 text-white'
                          : 'border-white/70 bg-white/60 text-transparent hover:border-[var(--teal)] '
                      }`}
                    >
                      <motion.span
                        initial={false}
                        animate={selesai ? { scale: 1, rotate: 0 } : { scale: 0.4, rotate: -30 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                      >
                        <Check className="h-5 w-5" aria-hidden />
                      </motion.span>
                    </motion.button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={`text-base font-bold text-[var(--text)] ${
                            selesai ? 'line-through decoration-[var(--text-muted)]' : ''
                          }`}
                        >
                          {tugas.judul}
                        </h3>
                        {status === 'terlambat' && <Badge tone="red">Terlambat</Badge>}
                        {status === 'mendesak' && <Badge tone="red">Kurang dari 24 jam</Badge>}
                        {status === 'dekat' && <Badge tone="amber">Kurang dari 3 hari</Badge>}
                        {selesai && <Badge tone="green">Selesai</Badge>}
                      </div>
                      <p className="mt-1 text-sm font-medium text-[var(--teal)] ">
                        {tugas.mapel}
                      </p>
                      {tugas.deskripsi && (
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)] ">
                          {tugas.deskripsi}
                        </p>
                      )}
                      {daftarFoto.length > 0 && (
                        <span className="mt-2 inline-flex items-center gap-1.5">
                          <img
                            src={daftarFoto[0]}
                            alt={`Gambar ${tugas.judul}`}
                            loading="lazy"
                            className="h-16 w-16 rounded-lg bg-white/60 object-contain"
                          />
                          {daftarFoto.length > 1 && (
                            <span className="rounded-full bg-teal-700/10 px-2 py-1 text-xs font-bold text-[var(--teal)]">
                              +{daftarFoto.length - 1} foto
                            </span>
                          )}
                        </span>
                      )}
                      <p
                        className={`mt-2 flex items-center gap-1.5 text-sm ${
                          status === 'terlambat' || status === 'mendesak'
                            ? 'font-semibold text-red-600 '
                            : status === 'dekat'
                              ? 'font-semibold text-amber-600 '
                              : 'text-[var(--text-muted)] '
                        }`}
                      >
                        {(status === 'terlambat' || status === 'mendesak') && (
                          <AlertTriangle className="h-4 w-4" aria-hidden />
                        )}
                        Deadline: {formatTanggal(tugas.deadline)}, pukul {formatJam(tugas.deadline)}
                      </p>
                      {r && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => void toggleRincian(tugas)}
                            className="text-sm font-semibold text-[var(--teal)] underline"
                          >
                            {r.jumlah} dari {r.total_anggota} sudah mengerjakan — Lihat siapa
                          </button>
                          {rincianBuka.has(tugas.id) && (
                            <div className="mt-2 rounded-xl bg-white/60 p-3 text-sm text-[var(--text)]">
                              {rincianMemuat === tugas.id ? (
                                <p className="text-[var(--text-muted)]">Memuat daftar...</p>
                              ) : (
                                <>
                                  <p>
                                    <strong>Sudah ({(rincianData[tugas.id] ?? []).length}):</strong>{' '}
                                    {(rincianData[tugas.id] ?? []).map((s) => s.nama).join(', ') || '—'}
                                  </p>
                                  <p className="mt-1">
                                    <strong>Belum ({daftarNama.length - (rincianData[tugas.id] ?? []).length}):</strong>{' '}
                                    {daftarNama
                                      .filter((p) => !(rincianData[tugas.id] ?? []).some((s) => s.member_id === p.id))
                                      .map((p) => p.nama)
                                      .join(', ') || '—'}
                                  </p>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bagikan ke WA (v10.38) selalu tampil — bukan aksi
                        ubah, jadi tidak digerbangi bolehUbah: semua
                        pengelola boleh membagikan. */}
                    <span className="flex shrink-0 items-center gap-1.5">
                      <TombolBagikanWA
                        varian="ikon"
                        pesan={pesanTugas(tugas)}
                        ariaLabel={`Bagikan tugas ${tugas.judul} ke WhatsApp`}
                      />
                      {bolehUbah && (
                        <>
                          <Button variant="ghost" onClick={() => setLampiranTarget(tugas)} aria-label={`Lampiran ${tugas.judul}`}>
                            <Paperclip className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" onClick={() => bukaFormEdit(tugas)} aria-label={`Ubah ${tugas.judul}`}>
                            <Pencil className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" onClick={() => setHapusTarget(tugas)} aria-label={`Hapus ${tugas.judul}`}>
                            <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                          </Button>
                        </>
                      )}
                    </span>
                  </div>
                </Card>
              </li>
            );
          })}
          </ul>
        </>
      )}

      {/* Tempel daftar kelompok (v10.29, T9): form ini menulis ke
          kelompok_presentasi yang RLS-nya khusus sekretaris — jadi
          digerbangi bolehKelolaKelompok (admin/sekretaris), BUKAN
          bolehUbah (tugas) yang juga dimiliki ketua. Sebelumnya ketua
          melihat form ini lalu gagal 403 saat simpan. */}
      {bolehKelolaKelompok && (
        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-bold text-[var(--text)]">Tempel daftar kelompok</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Satu kelompok per baris. Format: "Nama Kelompok - anggota1, anggota2"
            (boleh juga pakai " | " atau ": "). Kelompok baru masuk di urutan
            terakhir, di folder mapel yang dipilih.
          </p>
          <form onSubmit={(e) => void tempelKelompokSubmit(e)} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="tempel-mapel" className={labelKelas}>Mapel</label>
                <select
                  id="tempel-mapel"
                  className={inputKelas}
                  value={tempelMapel}
                  onChange={(e) => setTempelMapel(e.target.value)}
                  required
                >
                  <option value="">Pilih mapel</option>
                  {daftarMapelKelompok.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tempel-judul" className={labelKelas}>Judul presentasi (opsional)</label>
                <input
                  id="tempel-judul"
                  className={inputKelas}
                  value={tempelJudul}
                  onChange={(e) => setTempelJudul(e.target.value)}
                  placeholder="cth. Sistem Tata Nama"
                />
              </div>
              <div>
                <label htmlFor="tempel-tanggal" className={labelKelas}>Tanggal tampil (opsional)</label>
                <input
                  id="tempel-tanggal"
                  type="date"
                  className={inputKelas}
                  value={tempelTanggal}
                  onChange={(e) => setTempelTanggal(e.target.value)}
                />
              </div>
            </div>
            <textarea
              value={tempelKelompok}
              onChange={(e) => setTempelKelompok(e.target.value)}
              rows={4}
              className={`${inputKelas} min-h-24 resize-y`}
              placeholder={'Kelompok 1 - Dafa, Zahro, Putri\nKelompok 2 - Khanza, Padma'}
              aria-label="Daftar kelompok, satu per baris"
            />
            {tempelError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                {tempelError}
              </p>
            )}
            <Button type="submit" variant="primary" disabled={menempel}>
              {menempel ? 'Menambahkan...' : 'Tambah kelompok'}
            </Button>
          </form>
        </Card>
      )}

      <KelompokPresentasiSection
        bolehKelola={bolehKelolaKelompok}
        bolehHapus={bolehKelolaKelompok}
        refreshKey={kelompokRefresh}
      />

      {lampiranTarget && (
        <LampiranManager
          open={lampiranTarget !== null}
          onClose={() => setLampiranTarget(null)}
          parentType="tugas"
          parentId={lampiranTarget.id}
          judulInduk={lampiranTarget.judul}
        />
      )}

      <Modal
        open={modalBuka}
        onClose={() => setModalBuka(false)}
        title={modeEdit ? 'Ubah tugas' : 'Tambah tugas'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="tugas-judul" className={labelKelas}>Judul tugas</label>
            <input
              id="tugas-judul"
              className={inputKelas}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Latihan soal Bab 3"
              required
            />
          </div>
          <div>
            <label htmlFor="tugas-mapel" className={labelKelas}>Mata pelajaran</label>
            <input
              id="tugas-mapel"
              className={inputKelas}
              value={mapel}
              onChange={(e) => setMapel(e.target.value)}
              placeholder="Contoh: Matematika"
              required
            />
          </div>
          <div>
            <label htmlFor="tugas-deskripsi" className={labelKelas}>Deskripsi</label>
            <textarea
              id="tugas-deskripsi"
              className={`${inputKelas} min-h-20 resize-y`}
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Penjelasan singkat tentang tugas ini"
            />
          </div>
          <GambarGaleriPicker
            jenis="tugas"
            itemId={itemId}
            nilai={gambarDaftar}
            onPilih={setGambarDaftar}
            onMengunggah={setMengunggahGambar}
          />
          <div>
            <label htmlFor="tugas-deadline" className={labelKelas}>Deadline</label>
            <input
              id="tugas-deadline"
              type="datetime-local"
              className={inputKelas}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              required
            />
          </div>
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setModalBuka(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={menyimpan || mengunggahGambar}>
              {menyimpan ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus tugas?">
        <p className="text-sm text-[var(--text-muted)] ">
          Tugas <strong>{hapusTarget?.judul}</strong> akan dipindahkan ke Arsip. Tugas
          yang diarsipkan tidak tampil di halaman publik dan bisa dipulihkan dari
          Arsip.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" onClick={() => void hapus()} disabled={menghapus}>
            {menghapus ? 'Menghapus...' : 'Hapus'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
