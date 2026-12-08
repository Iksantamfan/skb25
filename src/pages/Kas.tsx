import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { animate, motion, useInView, useMotionValue, useReducedMotion } from 'framer-motion';
import { ArrowUpDown, History, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { pesanSimpanRamah } from '../lib/pesanSimpan';
import { useSiteSettings } from '../lib/useSiteSettings';
import {
  bulanSekarang,
  keteranganIuran,
  kurangIuran,
  labelBulan,
  parseNominalIuran,
  riwayatIuran,
  statusIuran,
  totalBayarIuran,
  type TransaksiIuran,
} from '../lib/kas';
import { tanggalHariIniWIB } from '../lib/waktu';
import { can, useRoles } from '../lib/roles';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, PageHeader, SearchInput } from '../components/ui';
import KasChart from '../components/KasChart';
import type { BulanKas } from '../components/KasChart';
import TargetKasProgress from '../components/TargetKasProgress';
import KasTargetAdmin from '../components/KasTargetAdmin';
import LaporanKas from '../components/LaporanKas';
import RiwayatIuranModal from '../components/RiwayatIuranModal';

interface TransaksiRow {
  id: string;
  jenis: string;
  jumlah: number;
  keterangan: string;
  tanggal: string;
  created_at: string;
  anggota_id: string | null;
  bulan: string | null;
}

interface IuranRow {
  id: string;
  anggota_id: string;
  bulan: string;
  jumlah: number;
  status: string;
}

interface ProfileRow {
  id: string;
  nama: string;
}

interface LogRow {
  id: string;
  user_id: string | null;
  aksi: string;
  detail: string | null;
  created_at: string;
}

const inputKelas =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelKelas = 'mb-1.5 block text-sm font-medium text-[var(--text)] ';

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`;
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatWaktu(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function labelBulanSingkat(tahun: number, bulanIndex: number): string {
  return new Date(tahun, bulanIndex, 1).toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
}

function CountUp({ nilai }: { nilai: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const terlihat = useInView(ref, { once: true, margin: '-40px' });
  const kurangiGerak = useReducedMotion();
  const gerak = useMotionValue(0);
  const [teks, setTeks] = useState(formatRp(0));

  useEffect(() => {
    if (!terlihat) return;
    if (kurangiGerak) {
      setTeks(formatRp(nilai));
      return;
    }
    const kontrol = animate(gerak, nilai, {
      duration: 1.2,
      ease: 'easeOut',
      onUpdate: (v) => setTeks(formatRp(Math.round(v))),
    });
    return () => kontrol.stop();
  }, [terlihat, nilai, kurangiGerak, gerak]);

  return <span ref={ref}>{teks}</span>;
}

export default function KasPage() {
  const roles = useRoles();
  const bolehUbah = can(roles, 'kas');
  const { teks } = useSiteSettings();
  // Nominal iuran bawaan (bisa di-set admin di Pengaturan). Dipakai sebagai
  // isian awal iuran baru dan label anggota yang belum tercatat.
  const nominalDefault = parseNominalIuran(teks('kas_nominal_default', '20000'));

  const [transaksi, setTransaksi] = useState<TransaksiRow[]>([]);
  const [iuran, setIuran] = useState<IuranRow[]>([]);
  const [anggota, setAnggota] = useState<ProfileRow[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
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

  const [bulanIuran, setBulanIuran] = useState(bulanSekarang());
  const [cariTransaksi, setCariTransaksi] = useState('');
  const [urutTanggal, setUrutTanggal] = useState<'desc' | 'asc'>('desc');

  const [modalBuka, setModalBuka] = useState(false);
  const [jenis, setJenis] = useState<'masuk' | 'keluar'>('masuk');
  const [jumlah, setJumlah] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [tanggal, setTanggal] = useState(tanggalHariIniWIB());
  const [menyimpan, setMenyimpan] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Catat pembayaran iuran (cicilan): jumlah bebas + tanggal.
  const [modalBayar, setModalBayar] = useState<ProfileRow | null>(null);
  const [jumlahBayar, setJumlahBayar] = useState('');
  const [tanggalBayar, setTanggalBayar] = useState(tanggalHariIniWIB());
  const [menyimpanBayar, setMenyimpanBayar] = useState(false);
  // Guard double-click saat mencatat pembayaran: insert ganda bisa bikin
  // total iuran tercatat dua kali.
  const [prosesIuranId, setProsesIuranId] = useState<string | null>(null);
  // Riwayat pembayaran satu anggota (dengan hapus per pembayaran).
  const [riwayatAnggota, setRiwayatAnggota] = useState<ProfileRow | null>(null);
  // Ubah nominal baris iuran yang masih 'belum'. Baris 'lunas' dikunci.
  const [editNominal, setEditNominal] = useState<{
    baris: IuranRow;
    nama: string;
    nilai: string;
  } | null>(null);
  const [menyimpanNominal, setMenyimpanNominal] = useState(false);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);
    const [resTransaksi, resAnggota, resLog] = await Promise.all([
      supabase
        .from('kas_transaksi')
        .select('id, jenis, jumlah, keterangan, tanggal, created_at, anggota_id, bulan')
        .order('tanggal', { ascending: false }),
      supabase.from('profiles').select('id, nama, jabatan').order('nama', { ascending: true }),
      supabase
        .from('kas_log')
        .select('id, user_id, aksi, detail, created_at')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);
    if (resTransaksi.error) {
      setGagal(`Gagal memuat kas: ${pesanError(resTransaksi.error)}`);
      setTransaksi([]);
    } else {
      setTransaksi((resTransaksi.data ?? []) as TransaksiRow[]);
    }
    // Wali Kelas BUKAN siswa: jangan masuk daftar iuran (dulu dia ikut
    // terhitung "Belum Bayar" dan daftar jadi 24 baris).
    if (!resAnggota.error) {
      setAnggota(
        ((resAnggota.data ?? []) as { id: string; nama: string; jabatan?: string | null }[])
          .filter((a) => (a.jabatan ?? '').trim().toLowerCase() !== 'wali kelas')
          .map((a) => ({ id: a.id, nama: a.nama })),
      )
    }
    if (!resLog.error) setLog((resLog.data ?? []) as LogRow[]);
    setMemuat(false);
  }, []);

  const muatIuran = useCallback(async (bulan: string) => {
    const { data, error } = await supabase
      .from('kas_iuran')
      .select('id, anggota_id, bulan, jumlah, status')
      .eq('bulan', bulan);
    if (!error) setIuran((data ?? []) as IuranRow[]);
  }, []);

  // Semua baris iuran (semua bulan) — dipakai nominal riwayat per bulan.
  const [iuranSemua, setIuranSemua] = useState<IuranRow[]>([]);
  const muatIuranSemua = useCallback(async () => {
    const { data, error } = await supabase
      .from('kas_iuran')
      .select('id, anggota_id, bulan, jumlah, status');
    if (!error) setIuranSemua((data ?? []) as IuranRow[]);
  }, []);

  useEffect(() => {
    void muat();
    void muatIuranSemua();
  }, [muat, muatIuranSemua]);

  useEffect(() => {
    void muatIuran(bulanIuran);
  }, [bulanIuran, muatIuran]);

  const totalMasuk = useMemo(
    () => transaksi.filter((t) => t.jenis === 'masuk').reduce((s, t) => s + t.jumlah, 0),
    [transaksi],
  );
  const totalKeluar = useMemo(
    () => transaksi.filter((t) => t.jenis === 'keluar').reduce((s, t) => s + t.jumlah, 0),
    [transaksi],
  );
  const saldo = totalMasuk - totalKeluar;

  const dataGrafik: BulanKas[] = useMemo(() => {
    const kini = new Date();
    const hasil: BulanKas[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(kini.getFullYear(), kini.getMonth() - i, 1);
      const kunci = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      let masuk = 0;
      let keluar = 0;
      for (const t of transaksi) {
        if (t.tanggal.slice(0, 7) === kunci) {
          if (t.jenis === 'masuk') masuk += t.jumlah;
          else keluar += t.jumlah;
        }
      }
      hasil.push({ label: labelBulanSingkat(d.getFullYear(), d.getMonth()), masuk, keluar });
    }
    return hasil;
  }, [transaksi]);

  const transaksiTampil = useMemo(() => {
    const kata = cariTransaksi.trim().toLowerCase();
    const cocok = kata
      ? transaksi.filter((t) => t.keterangan.toLowerCase().includes(kata))
      : [...transaksi];
    cocok.sort((a, b) =>
      urutTanggal === 'desc'
        ? b.tanggal.localeCompare(a.tanggal)
        : a.tanggal.localeCompare(b.tanggal),
    );
    return cocok;
  }, [transaksi, cariTransaksi, urutTanggal]);

  const namaAnggota = useMemo(() => {
    const peta = new Map<string, string>();
    for (const a of anggota) peta.set(a.id, a.nama);
    return peta;
  }, [anggota]);

  const iuranPerAnggota = useMemo(() => {
    const peta = new Map<string, IuranRow>();
    for (const r of iuran) peta.set(r.anggota_id, r);
    return peta;
  }, [iuran]);

  // Status turunan per anggota bulan ini — SATU sumber kebenaran dengan
  // halaman publik: total transaksi iuran vs nominal (lihat lib/kas.ts).
  const statusPerAnggota = useMemo(() => {
    const peta = new Map<
      string,
      { total: number; nominal: number; status: ReturnType<typeof statusIuran>; kurang: number }
    >();
    for (const a of anggota) {
      const nominal = iuranPerAnggota.get(a.id)?.jumlah ?? nominalDefault;
      const total = totalBayarIuran(a.id, bulanIuran, transaksi as TransaksiIuran[]);
      peta.set(a.id, {
        total,
        nominal,
        status: statusIuran(total, nominal),
        kurang: kurangIuran(total, nominal),
      });
    }
    return peta;
  }, [anggota, iuranPerAnggota, bulanIuran, transaksi, nominalDefault]);

  const jumlahLunas = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'lunas').length,
    [statusPerAnggota],
  );
  const jumlahCicil = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'cicil').length,
    [statusPerAnggota],
  );
  const jumlahBelum = useMemo(
    () => [...statusPerAnggota.values()].filter((s) => s.status === 'belum').length,
    [statusPerAnggota],
  );

  const riwayatTerpilih = useMemo(() => {
    if (!riwayatAnggota) return [];
    const nominalPerBulan = new Map<string, number>();
    for (const r of iuranSemua) {
      if (r.anggota_id === riwayatAnggota.id) nominalPerBulan.set(r.bulan, r.jumlah);
    }
    return riwayatIuran(
      riwayatAnggota.id,
      transaksi as TransaksiIuran[],
      nominalPerBulan,
      nominalDefault,
    );
  }, [riwayatAnggota, iuranSemua, transaksi, nominalDefault]);

  // v10.31 (S11): fungsi pencatat log klien dihapus — insert kas_log dari
  // klien selalu gagal (WITH CHECK false) dan errornya ditelan, jadi ini
  // dead code. Jejak audit kas yang sebenarnya hanya dari trigger DB
  // (log_kas_perubahan).
  const simpanTransaksi = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const nilai = Number(jumlah);
    if (!Number.isFinite(nilai) || nilai <= 0) {
      setFormError('Jumlah harus berupa angka lebih dari 0.');
      return;
    }
    if (!keterangan.trim() || !tanggal) {
      setFormError('Keterangan dan tanggal wajib diisi.');
      return;
    }
    setMenyimpan(true);
    try {
      const { error } = await supabase.from('kas_transaksi').insert({
        jenis,
        jumlah: Math.round(nilai),
        keterangan: keterangan.trim(),
        tanggal,
      });
      if (error) throw error;
      setModalBuka(false);
      setJumlah('');
      setKeterangan('');
      await muat();
    } catch (err) {
      setFormError(pesanSimpanRamah(err));
    } finally {
      setMenyimpan(false);
    }
  };

  // Sinkronkan kolom kas_iuran.status ('lunas'/'belum' saja, sesuai CHECK
  // di 001) dengan total transaksi iuran. 'Cicil' hanya turunan tampilan.
  // Baris dibuat dulu bila belum ada, dengan nominal yang berlaku.
  const sinkronStatusIuran = async (
    anggotaId: string,
    bulan: string,
    daftarTransaksi: TransaksiIuran[],
  ) => {
    const baris = iuranSemua.find(
      (r) => r.anggota_id === anggotaId && r.bulan === bulan,
    );
    const nominal = baris?.jumlah ?? nominalDefault;
    const total = totalBayarIuran(anggotaId, bulan, daftarTransaksi);
    const status = statusIuran(total, nominal) === 'lunas' ? 'lunas' : 'belum';
    if (!baris) {
      const { data, error } = await supabase
        .from('kas_iuran')
        .insert({ anggota_id: anggotaId, bulan, jumlah: nominal, status })
        .select('id, anggota_id, bulan, jumlah, status')
        .single();
      if (error) throw error;
      if (data) {
        setIuranSemua((sebelum) => [...sebelum, data as IuranRow]);
        if (bulan === bulanIuran) {
          setIuran((sebelum) => [...sebelum, data as IuranRow]);
        }
      }
    } else if (baris.status !== status) {
      const { error } = await supabase
        .from('kas_iuran')
        .update({ status })
        .eq('id', baris.id);
      if (error) throw error;
      setIuranSemua((sebelum) =>
        sebelum.map((r) => (r.id === baris.id ? { ...r, status } : r)),
      );
      if (bulan === bulanIuran) {
        setIuran((sebelum) =>
          sebelum.map((r) => (r.id === baris.id ? { ...r, status } : r)),
        );
      }
    }
  };

  // Catat satu pembayaran iuran (cicilan). Dipakai modal "Catat pembayaran"
  // dan tombol "Bayar lunas" (jumlah = sisa).
  const catatPembayaran = async (
    anggotaRow: ProfileRow,
    jumlahBayarNilai: number,
    tanggalBayarNilai: string,
  ) => {
    if (prosesIuranId === anggotaRow.id) return;
    setPesan(null);
    setProsesIuranId(anggotaRow.id);
    try {
      const { data: baru, error } = await supabase
        .from('kas_transaksi')
        .insert({
          jenis: 'masuk',
          jumlah: Math.round(jumlahBayarNilai),
          keterangan: keteranganIuran(bulanIuran, anggotaRow.nama),
          tanggal: tanggalBayarNilai,
          anggota_id: anggotaRow.id,
          bulan: bulanIuran,
        })
        .select('id, jenis, jumlah, keterangan, tanggal, created_at, anggota_id, bulan')
        .single();
      if (error) throw error;
      const transaksiBaru = [...transaksi, baru as TransaksiRow];
      setTransaksi(
        transaksiBaru.sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
      );
      try {
        await sinkronStatusIuran(
          anggotaRow.id,
          bulanIuran,
          transaksiBaru as TransaksiIuran[],
        );
      } catch {
        setPesan(
          'Pembayaran tercatat, tapi status iuran gagal disinkronkan. Coba muat ulang halaman.',
        );
      }
      await muatIuran(bulanIuran);
    } catch (err) {
      setPesan(pesanSimpanRamah(err));
    } finally {
      setProsesIuranId(null);
    }
  };

  const simpanPembayaran = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalBayar) return;
    const nilai = Number(jumlahBayar);
    if (!Number.isFinite(nilai) || nilai <= 0) {
      setPesan('Jumlah pembayaran harus berupa angka lebih dari 0.');
      return;
    }
    if (!tanggalBayar) {
      setPesan('Tanggal pembayaran wajib diisi.');
      return;
    }
    setMenyimpanBayar(true);
    try {
      await catatPembayaran(modalBayar, nilai, tanggalBayar);
      setModalBayar(null);
      setJumlahBayar('');
    } finally {
      setMenyimpanBayar(false);
    }
  };

  // Hapus satu pembayaran dari riwayat (konfirmasi dua ketuk di modal).
  // Status terhitung ulang otomatis dari sisa transaksi.
  const hapusPembayaran = async (
    pembayaranId: string,
    bulanPembayaran: string,
  ) => {
    setPesan(null);
    const { error } = await supabase
      .from('kas_transaksi')
      .delete()
      .eq('id', pembayaranId);
    if (error) {
      setPesan(`Gagal menghapus pembayaran: ${pesanError(error)}`);
      return;
    }
    const transaksiBaru = transaksi.filter((t) => t.id !== pembayaranId);
    setTransaksi(transaksiBaru);
    try {
      if (riwayatAnggota) {
        await sinkronStatusIuran(
          riwayatAnggota.id,
          bulanPembayaran,
          transaksiBaru as TransaksiIuran[],
        );
      }
    } catch {
      setPesan(
        'Pembayaran terhapus, tapi status iuran gagal disinkronkan. Coba muat ulang halaman.',
      );
    }
    await muatIuran(bulanIuran);
  };

  // Ubah nominal baris iuran yang masih 'belum'. Update dikunci ke
  // status 'belum' di query juga, supaya baris yang keburu lunas tidak
  // ikut berubah (nominal lunas tertaut transaksi otomatis).
  const simpanNominalBaru = async (e: FormEvent) => {
    e.preventDefault();
    if (!editNominal) return;
    const nilai = Number(editNominal.nilai);
    if (!Number.isFinite(nilai) || nilai <= 0) {
      setPesan('Nominal iuran harus berupa angka lebih dari 0.');
      return;
    }
    setMenyimpanNominal(true);
    try {
      const { data, error } = await supabase
        .from('kas_iuran')
        .update({ jumlah: Math.round(nilai) })
        .eq('id', editNominal.baris.id)
        .eq('status', 'belum')
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        setPesan(
          'Nominal tidak bisa diubah — baris iuran ini sudah lunas atau sudah berubah. Batalkan lunas dulu untuk mengubah nominal.',
        );
        return;
      }
      setEditNominal(null);
      await muatIuran(bulanIuran);
      await muatIuranSemua();
    } catch (err) {
      setPesan(pesanSimpanRamah(err));
    } finally {
      setMenyimpanNominal(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kas Kelas"
        description="Uang kas yang transparan: saldo, grafik, riwayat, dan iuran anggota."
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={() => { setFormError(null); setModalBuka(true); }}>
              <Plus className="h-4 w-4" aria-hidden />
              Tambah transaksi
            </Button>
          ) : undefined
        }
      />

      {pesan && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ">
          {pesan}
        </p>
      )}

      <LaporanKas />

      {memuat && <LoadingSpinner label="Memuat kas..." />}

      {!memuat && gagal && (
        <Card className="p-5">
          <p className="font-semibold text-red-600 ">Kas gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)] ">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </Card>
      )}

      {!memuat && !gagal && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <Card className="p-5">
                <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)] ">
                  <Wallet className="h-4 w-4 text-[var(--teal)]" aria-hidden />
                  Saldo kas
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl ">
                  <CountUp nilai={saldo} />
                </p>
                <p className="mt-1 text-sm text-[var(--text-muted)] ">
                  Total masuk dikurangi total keluar
                </p>
              </Card>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08 }}>
              <Card className="p-5">
                <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)] ">
                  <TrendingUp className="h-4 w-4 text-[var(--teal)]" aria-hidden />
                  Total pemasukan
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[var(--teal)] sm:text-3xl">
                  {formatRp(totalMasuk)}
                </p>
                <p className="mt-1 text-sm text-[var(--text-muted)] ">
                  {transaksi.filter((t) => t.jenis === 'masuk').length} transaksi masuk
                </p>
              </Card>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.16 }}>
              <Card className="p-5">
                <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)] ">
                  <TrendingDown className="h-4 w-4 text-red-500" aria-hidden />
                  Total pengeluaran
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-red-500 sm:text-3xl">
                  {formatRp(totalKeluar)}
                </p>
                <p className="mt-1 text-sm text-[var(--text-muted)] ">
                  {transaksi.filter((t) => t.jenis === 'keluar').length} transaksi keluar
                </p>
              </Card>
            </motion.div>
          </div>

          <Card className="p-5">
            <h2 className="text-base font-bold text-[var(--text)] ">
              Pemasukan vs pengeluaran, 6 bulan terakhir
            </h2>
            <div className="mt-4">
              <KasChart data={dataGrafik} />
            </div>
          </Card>

          <TargetKasProgress />
          <KasTargetAdmin />

          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="flex-1 text-base font-bold text-[var(--text)] ">
                Riwayat transaksi
              </h2>
              <Button
                variant="ghost"
                onClick={() => setUrutTanggal((u) => (u === 'desc' ? 'asc' : 'desc'))}
              >
                <ArrowUpDown className="h-4 w-4" aria-hidden />
                {urutTanggal === 'desc' ? 'Terbaru dulu' : 'Terlama dulu'}
              </Button>
            </div>
            <div className="mt-4">
              <SearchInput
                value={cariTransaksi}
                onChange={setCariTransaksi}
                placeholder="Cari keterangan transaksi..."
              />
            </div>
            {transaksi.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={<Wallet className="h-8 w-8" aria-hidden />}
                  title="Belum ada transaksi"
                  description="Transaksi pemasukan dan pengeluaran kas akan tercatat di sini."
                />
              </div>
            ) : transaksiTampil.length === 0 ? (
              <p className="mt-4 text-center text-sm text-[var(--text-muted)] ">
                Tidak ada transaksi yang cocok dengan pencarian.
              </p>
            ) : (
              <>
                {/* Tabel di PC */}
                <div className="mt-4 hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/60 text-[var(--text-muted)] ">
                        <th scope="col" className="py-2 pr-3 font-semibold">Tanggal</th>
                        <th scope="col" className="py-2 pr-3 font-semibold">Keterangan</th>
                        <th scope="col" className="py-2 pr-3 font-semibold">Jenis</th>
                        <th scope="col" className="py-2 text-right font-semibold">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transaksiTampil.map((t) => (
                        <tr key={t.id} className="border-b border-white/50 last:border-0 ">
                          <td className="py-2.5 pr-3 whitespace-nowrap text-[var(--text-muted)] ">
                            {formatTanggal(t.tanggal)}
                          </td>
                          <td className="py-2.5 pr-3 font-medium text-[var(--text)] ">
                            {t.keterangan}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge tone={t.jenis === 'masuk' ? 'green' : 'red'}>
                              {t.jenis === 'masuk' ? 'Masuk' : 'Keluar'}
                            </Badge>
                          </td>
                          <td
                            className={`py-2.5 text-right font-semibold whitespace-nowrap ${
                              t.jenis === 'masuk'
                                ? 'text-[var(--teal)]'
                                : 'text-red-500'
                            }`}
                          >
                            {t.jenis === 'masuk' ? '+' : '-'}
                            {formatRp(t.jumlah)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Kartu di HP */}
                <ul className="mt-4 space-y-3 md:hidden">
                  {transaksiTampil.map((t) => (
                    <li
                      key={t.id}
                      className="rounded-[28px] border border-white/70 bg-white/50 p-4 backdrop-blur "
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--text)] ">
                            {t.keterangan}
                          </p>
                          <p className="mt-0.5 text-sm text-[var(--text-muted)] ">
                            {formatTanggal(t.tanggal)}
                          </p>
                        </div>
                        <Badge tone={t.jenis === 'masuk' ? 'green' : 'red'}>
                          {t.jenis === 'masuk' ? 'Masuk' : 'Keluar'}
                        </Badge>
                      </div>
                      <p
                        className={`mt-2 text-base font-bold ${
                          t.jenis === 'masuk' ? 'text-[var(--teal)]' : 'text-red-500'
                        }`}
                      >
                        {t.jenis === 'masuk' ? '+' : '-'}
                        {formatRp(t.jumlah)}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="flex-1 text-base font-bold text-[var(--text)] ">
                Iuran anggota
              </h2>
              <label className="sr-only" htmlFor="bulan-iuran">
                Pilih bulan iuran
              </label>
              <input
                id="bulan-iuran"
                type="month"
                value={bulanIuran}
                onChange={(e) => setBulanIuran(e.target.value || bulanSekarang())}
                className="min-h-11 rounded-xl border border-white/70 bg-white/70 backdrop-blur px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--teal)] "
              />
            </div>
            <p className="mt-1.5 text-sm text-[var(--text-muted)] ">
              {labelBulan(bulanIuran)}: {jumlahLunas} lunas, {jumlahCicil} cicil,{' '}
              {jumlahBelum} belum bayar — dari {anggota.length} anggota. Nominal{' '}
              {formatRp(nominalDefault)} per siswa.
            </p>
            {anggota.length === 0 ? (
              <p className="mt-4 text-center text-sm text-[var(--text-muted)] ">
                Belum ada data anggota untuk iuran.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-white/60 ">
                {anggota.map((a) => {
                  const s = statusPerAnggota.get(a.id);
                  const baris = iuranPerAnggota.get(a.id);
                  if (!s) return null;
                  const lunas = s.status === 'lunas';
                  return (
                    <li key={a.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[var(--text)] ">
                            {a.nama}
                          </span>
                          <span className="mt-0.5 block text-sm text-[var(--text-muted)] ">
                            {formatRp(s.total)} dari {formatRp(s.nominal)}
                            {lunas ? '' : ` — Kurang: ${formatRp(s.kurang)}`}
                          </span>
                          {lunas && (
                            <span className="mt-0.5 block text-sm text-emerald-600">
                              ✓ Pembayaran Terpenuhi
                            </span>
                          )}
                          {lunas && bolehUbah ? (
                            <span className="mt-0.5 block text-sm text-[var(--text-muted)] ">
                              Nominal terkunci — hapus pembayaran di riwayat untuk mengubahnya.
                            </span>
                          ) : null}
                        </span>
                        <Badge
                          tone={lunas ? 'green' : s.status === 'cicil' ? 'amber' : 'red'}
                          className="mt-0.5 shrink-0"
                        >
                          {lunas ? 'Lunas' : s.status === 'cicil' ? 'Cicil' : 'Belum Bayar'}
                        </Badge>
                      </div>
                      {bolehUbah && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            variant="ghost"
                            onClick={() => setRiwayatAnggota(a)}
                          >
                            Riwayat
                          </Button>
                          {baris && !lunas ? (
                            <Button
                              variant="ghost"
                              onClick={() =>
                                setEditNominal({
                                  baris,
                                  nama: a.nama,
                                  nilai: String(baris.jumlah),
                                })
                              }
                            >
                              Ubah nominal
                            </Button>
                          ) : null}
                          {!lunas ? (
                            <Button
                              variant="secondary"
                              disabled={prosesIuranId === a.id}
                              className="min-w-[160px] flex-1 justify-center"
                              onClick={() => {
                                setModalBayar(a);
                                setJumlahBayar(String(s.kurang));
                                setTanggalBayar(tanggalHariIniWIB());
                              }}
                            >
                              Catat pembayaran
                            </Button>
                          ) : null}
                          {!lunas && s.kurang > 0 ? (
                            <Button
                              variant="primary"
                              disabled={prosesIuranId === a.id}
                              className="min-w-[160px] flex-1 justify-center"
                              onClick={() => void catatPembayaran(a, s.kurang, tanggalHariIniWIB())}
                            >
                              Bayar lunas {formatRp(s.kurang)}
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)] ">
              <History className="h-5 w-5 text-[var(--teal)]" aria-hidden />
              Catatan kas terbaru
            </h2>
            {log.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-muted)] ">
                Belum ada catatan kas. Setiap perubahan kas akan tercatat di sini untuk transparansi.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/60 ">
                {log.map((l) => (
                  <li key={l.id} className="py-3">
                    <p className="text-sm font-semibold text-[var(--text)] ">
                      {l.aksi}
                      {l.user_id && namaAnggota.get(l.user_id) && (
                        <span className="font-normal text-[var(--text-muted)] ">
                          {' '}oleh {namaAnggota.get(l.user_id)}
                        </span>
                      )}
                    </p>
                    {l.detail && (
                      <p className="mt-0.5 text-sm text-[var(--text-muted)] ">{l.detail}</p>
                    )}
                    <p className="mt-0.5 text-sm text-[var(--text-muted)] ">
                      {formatWaktu(l.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <Modal
        open={modalBuka}
        onClose={() => setModalBuka(false)}
        title="Tambah transaksi kas"
      >
        <form onSubmit={(e) => void simpanTransaksi(e)} className="space-y-4">
          <div>
            <span className={labelKelas}>Jenis transaksi</span>
            <div className="flex gap-2" role="group" aria-label="Jenis transaksi">
              <button
                type="button"
                onClick={() => setJenis('masuk')}
                aria-pressed={jenis === 'masuk'}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  jenis === 'masuk'
                    ? 'border-[var(--teal)] bg-teal-600/10 text-[var(--teal)] '
                    : 'border-white/70 bg-white/60 text-[var(--text-muted)] '
                }`}
              >
                Pemasukan
              </button>
              <button
                type="button"
                onClick={() => setJenis('keluar')}
                aria-pressed={jenis === 'keluar'}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  jenis === 'keluar'
                    ? 'border-red-500 bg-red-500/10 text-red-600 '
                    : 'border-white/70 bg-white/60 text-[var(--text-muted)] '
                }`}
              >
                Pengeluaran
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="kas-jumlah" className={labelKelas}>Jumlah (Rp)</label>
            <input
              id="kas-jumlah"
              type="number"
              min={1}
              inputMode="numeric"
              className={inputKelas}
              value={jumlah}
              onChange={(e) => setJumlah(e.target.value)}
              placeholder="Contoh: 50000"
              required
            />
          </div>
          <div>
            <label htmlFor="kas-keterangan" className={labelKelas}>Keterangan</label>
            <input
              id="kas-keterangan"
              className={inputKelas}
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Contoh: Iuran minggu ini, Beli spidol"
              required
            />
          </div>
          <div>
            <label htmlFor="kas-tanggal" className={labelKelas}>Tanggal</label>
            <input
              id="kas-tanggal"
              type="date"
              className={inputKelas}
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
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
            <Button type="submit" variant="primary" disabled={menyimpan}>
              {menyimpan ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalBayar !== null}
        onClose={() => setModalBayar(null)}
        title={`Catat pembayaran — ${modalBayar?.nama ?? ''}`}
      >
        <form onSubmit={(e) => void simpanPembayaran(e)} className="space-y-4">
          <p className="text-sm text-[var(--text-muted)] ">
            Pembayaran iuran {labelBulan(bulanIuran)} untuk {modalBayar?.nama}.
            Jumlah bebas — cicilan boleh di bawah nominal {formatRp(nominalDefault)}.
            Status berubah otomatis: belum bayar, cicil, atau lunas.
          </p>
          <div>
            <label htmlFor="bayar-jumlah" className={labelKelas}>Jumlah dibayar (Rp)</label>
            <input
              id="bayar-jumlah"
              type="number"
              min={1}
              inputMode="numeric"
              className={inputKelas}
              value={jumlahBayar}
              onChange={(e) => setJumlahBayar(e.target.value)}
              placeholder={`Contoh: ${nominalDefault}`}
              required
            />
          </div>
          <div>
            <label htmlFor="bayar-tanggal" className={labelKelas}>Tanggal bayar</label>
            <input
              id="bayar-tanggal"
              type="date"
              className={inputKelas}
              value={tanggalBayar}
              onChange={(e) => setTanggalBayar(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setModalBayar(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={menyimpanBayar}>
              {menyimpanBayar ? 'Menyimpan...' : 'Simpan pembayaran'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={editNominal !== null}
        onClose={() => setEditNominal(null)}
        title={`Ubah nominal iuran ${editNominal?.nama ?? ''}`}
      >
        <form onSubmit={(e) => void simpanNominalBaru(e)} className="space-y-4">
          <p className="text-sm text-[var(--text-muted)] ">
            Nominal iuran {labelBulan(bulanIuran)} untuk {editNominal?.nama}. Nominal
            baru dipakai untuk hitungan Belum Dibayar dan laporan. Baris yang
            sudah lunas tidak bisa diubah — hapus pembayaran di riwayat dulu.
          </p>
          <div>
            <label htmlFor="nominal-iuran" className={labelKelas}>Nominal iuran (Rp)</label>
            <input
              id="nominal-iuran"
              type="number"
              min={1}
              inputMode="numeric"
              className={inputKelas}
              value={editNominal?.nilai ?? ''}
              onChange={(e) =>
                setEditNominal((lama) =>
                  lama ? { ...lama, nilai: e.target.value } : lama,
                )
              }
              placeholder={`Contoh: ${nominalDefault}`}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setEditNominal(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={menyimpanNominal}>
              {menyimpanNominal ? 'Menyimpan...' : 'Simpan nominal'}
            </Button>
          </div>
        </form>
      </Modal>

      {riwayatAnggota && (
        <RiwayatIuranModal
          nama={riwayatAnggota.nama}
          riwayat={riwayatTerpilih}
          onClose={() => setRiwayatAnggota(null)}
          onHapus={(pembayaranId, bulanPembayaran) =>
            void hapusPembayaran(pembayaranId, bulanPembayaran)
          }
        />
      )}
    </div>
  );
}
