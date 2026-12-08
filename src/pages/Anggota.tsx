import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Image as ImageIcon, Music2, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ALL_PERAN_AKUN, can, PERAN_AKUN_LABELS, useRoles } from '../lib/roles';
import type { PeranAkun } from '../lib/types';
import { lepasIkatan } from '../lib/memberLogin';
import { normalisasiInstagram, normalisasiTiktok } from '../lib/sosmed';
import { gulirKeItem } from '../lib/scroll';
import { fetchTrackMeta } from '../lib/spotify';
import {
  cariLaguItunes,
  daftarLaguMentah,
  labelLaguTersimpan,
  parseLagu,
  serialLaguItunes,
} from '../lib/lagu';
import type { HasilPencarianLagu } from '../lib/lagu';
import { Button, EmptyState, LoadingSpinner, Modal, PageHeader, SearchInput } from '../components/ui';
import FlipCard from '../components/FlipCard';

interface ProfileRow {
  id: string;
  nama: string;
  jabatan: string | null;
  foto_url: string | null;
  no_hp: string | null;
  bio: string | null;
  instagram: string | null;
  tiktok: string | null;
  spotify_track: string | null;
  /** Lagu favorit tambahan (v10.57, migrasi 052): array lagu, maks 4. */
  spotify_tracks: string[] | null;
  /** Status profil (v10.57, migrasi 052): teks bebas, maks 100 karakter. */
  status: string | null;
  /** Cover banner profil (v10.58, migrasi 053): URL di bucket foto-anggota. */
  cover_path: string | null;
  /** Peran akun pengelola (v10.25, migrasi 030). */
  role: string | null;
}

const inputKelas =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelKelas = 'mb-1.5 block text-sm font-medium text-[var(--text)] ';

/** Batas "sedang login": aktif dalam 15 menit terakhir. */
const SEDANG_LOGIN_MS = 15 * 60 * 1000;

/**
 * Editor email Google terdaftar per anggota (v10.24, admin saja).
 * Kalau terisi, hanya email itu yang bisa klaim nama tersebut di
 * /pilih-nama; kalau kosong, siapa pun boleh klaim sekali.
 */
function BarisEmailGoogle({
  memberId,
  nama,
  emailAwal,
  onSimpan,
}: {
  memberId: string;
  nama: string;
  emailAwal: string | null;
  onSimpan: (memberId: string, email: string) => Promise<void>;
}) {
  const [nilai, setNilai] = useState(emailAwal ?? '');
  const [menyimpan, setMenyimpan] = useState(false);
  const [pesan, setPesan] = useState('');
  useEffect(() => {
    setNilai(emailAwal ?? '');
  }, [emailAwal]);
  const bersih = nilai.trim().toLowerCase();
  const berubah = bersih !== (emailAwal ?? '');
  const simpan = async () => {
    if (!berubah) return;
    if (bersih && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bersih)) {
      setPesan('Email tidak valid.');
      return;
    }
    setPesan('');
    setMenyimpan(true);
    try {
      await onSimpan(memberId, bersih);
    } catch (err) {
      setPesan(`Gagal menyimpan email: ${pesanError(err)}`);
    } finally {
      setMenyimpan(false);
    }
  };
  const hapus = async () => {
    setPesan('');
    setMenyimpan(true);
    try {
      await onSimpan(memberId, '');
    } catch (err) {
      setPesan(`Gagal menghapus email: ${pesanError(err)}`);
    } finally {
      setMenyimpan(false);
    }
  };
  return (
    <div className="mt-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-xs shadow-sm">
      <label htmlFor={`email-google-${memberId}`} className="mb-1 block font-bold text-[var(--text)]">
        Email Google terdaftar
      </label>
      <div className="flex gap-2">
        <input
          id={`email-google-${memberId}`}
          type="email"
          value={nilai}
          onChange={(e) => setNilai(e.target.value)}
          placeholder="email@gmail.com"
          aria-label={`Email Google ${nama}`}
          className="min-w-0 flex-1 rounded-xl border border-white/70 bg-white/70 px-2.5 py-2 text-xs outline-none focus:border-[var(--teal)]"
        />
        <button
          type="button"
          onClick={() => void simpan()}
          disabled={!berubah || menyimpan}
          aria-label={`Simpan email Google ${nama}`}
          className="shrink-0 rounded-full bg-teal-600 px-3 py-2 font-bold text-white disabled:opacity-50"
        >
          Simpan
        </button>
        {emailAwal && (
          <button
            type="button"
            onClick={() => void hapus()}
            disabled={menyimpan}
            aria-label={`Hapus email Google ${nama}`}
            className="shrink-0 rounded-full bg-red-50 px-3 py-2 font-bold text-red-600"
          >
            Hapus
          </button>
        )}
      </div>
      {emailAwal ? (
        <p className="mt-1 text-[var(--text-muted)]">
          Hanya email ini yang bisa memakai nama {nama}.
        </p>
      ) : (
        <p className="mt-1 text-[var(--text-muted)]">
          Belum diisi — siapa pun bisa klaim nama ini sekali.
        </p>
      )}
      {pesan && (
        <p role="alert" className="mt-1 font-semibold text-red-600">
          {pesan}
        </p>
      )}
    </div>
  );
}

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

/**
 * Pemilih peran pengelola per anggota (v10.25, admin saja). Hanya untuk
 * anggota yang SUDAH terikat akun Google; yang belum login tidak bisa
 * diberi peran. Admin utama (Iksan) tetap satu-satunya 'admin' — peran
 * yang bisa dipilih di sini hanya Ketua/Sekretaris/Bendahara/Siswa.
 */
function BarisPeran({
  memberId,
  nama,
  terikat,
  peranAwal,
  onSimpan,
}: {
  memberId: string;
  nama: string;
  terikat: boolean;
  peranAwal: PeranAkun;
  onSimpan: (memberId: string, peran: PeranAkun) => Promise<void>;
}) {
  const [nilai, setNilai] = useState<PeranAkun>(peranAwal);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pesan, setPesan] = useState('');
  useEffect(() => {
    setNilai(peranAwal);
  }, [peranAwal]);
  const berubah = nilai !== peranAwal;
  if (!terikat) {
    return (
      <div className="mt-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-xs shadow-sm">
        <p className="font-bold text-[var(--text)]">Peran pengelola</p>
        <p className="mt-0.5 text-[var(--text-muted)]">
          Belum login — peran baru bisa diatur setelah {nama} login dan
          memilih nama.
        </p>
      </div>
    );
  }
  const simpan = async () => {
    if (!berubah) return;
    setPesan('');
    setMenyimpan(true);
    try {
      await onSimpan(memberId, nilai);
      setPesan('Peran tersimpan.');
    } catch (err) {
      setPesan(`Gagal menyimpan peran: ${pesanError(err)}`);
    } finally {
      setMenyimpan(false);
    }
  };
  return (
    <div className="mt-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-xs shadow-sm">
      <label htmlFor={`peran-${memberId}`} className="mb-1 block font-bold text-[var(--text)]">
        Peran pengelola
      </label>
      <div className="flex gap-2">
        <select
          id={`peran-${memberId}`}
          value={nilai}
          onChange={(e) => setNilai(e.target.value as PeranAkun)}
          aria-label={`Peran pengelola ${nama}`}
          className="min-w-0 flex-1 rounded-xl border border-white/70 bg-white/70 px-2.5 py-2 text-xs outline-none focus:border-[var(--teal)]"
        >
          {ALL_PERAN_AKUN.map((p) => (
            <option key={p} value={p}>
              {PERAN_AKUN_LABELS[p]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void simpan()}
          disabled={!berubah || menyimpan}
          aria-label={`Simpan peran ${nama}`}
          className="shrink-0 rounded-full bg-teal-600 px-3 py-2 font-bold text-white disabled:opacity-50"
        >
          Simpan
        </button>
      </div>
      <p className="mt-1 text-[var(--text-muted)]">
        {nilai === 'siswa'
          ? 'Siswa biasa — tidak bisa masuk dashboard.'
          : nilai === 'bendahara'
            ? 'Bendahara — hanya bisa mengelola kas.'
            : nilai === 'tim_media'
              ? 'Tim Media — hanya bisa mengelola galeri (tambah/hapus foto).'
              : nilai === 'wakil_ketua'
                ? 'Wakil Ketua — haknya sama seperti Ketua (jadwal, tugas, pengumuman, materi, piket, ulangan, struktur, acara, kuis).'
                : 'Ketua/Sekretaris — bisa mengubah jadwal, tugas, pengumuman, materi.'}
      </p>
      {pesan && (
        <p role="status" className="mt-1 font-semibold text-teal-700">
          {pesan}
        </p>
      )}
    </div>
  );
}

function buatIdUnik(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

/** Muat gambar dari file, pakai createImageBitmap (hormati orientasi EXIF). */
async function muatBitmap(
  file: File,
): Promise<{ lebar: number; tinggi: number; gambar: ImageBitmap | HTMLImageElement }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { lebar: bitmap.width, tinggi: bitmap.height, gambar: bitmap };
    } catch {
      // Lanjut ke fallback <img> di bawah.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'));
      el.src = url;
    });
    return { lebar: img.naturalWidth, tinggi: img.naturalHeight, gambar: img };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Kecilkan gambar ke maks 1024px sisi terpanjang, hasil JPEG kualitas 0.85.
    Dipakai juga halaman /profil (v10.26) — alur upload foto yang sama. */
export async function kecilkanGambar(file: File): Promise<Blob> {
  const { lebar, tinggi, gambar } = await muatBitmap(file);
  const skala = Math.min(1, 1024 / Math.max(lebar, tinggi));
  const w = Math.max(1, Math.round(lebar * skala));
  const h = Math.max(1, Math.round(tinggi * skala));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung di perangkat ini.');
  ctx.drawImage(gambar, 0, 0, w, h);
  if (gambar instanceof ImageBitmap) gambar.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  );
  if (!blob) throw new Error('Gambar tidak bisa diproses.');
  return blob;
}

export default function AnggotaPage() {
  const roles = useRoles();
  const bolehUbah = can(roles, 'anggota');
  // Lepas ikatan Google hanya admin (bukan sekretaris).
  const bolehLepas = can(roles, 'admin');

  const [rows, setRows] = useState<ProfileRow[]>([]);
  // member_logins per anggota: member_id -> { id, email, terakhir_aktif }
  // (hanya admin yang bisa membaca semua baris; RLS membatasi sisanya
  // ke baris sendiri).
  const [ikatan, setIkatan] = useState<Record<string, { id: string; email: string; terakhir_aktif: string | null }>>({});
  // Email Google terdaftar per anggota (view admin_email_google, admin saja).
  const [emailTerdaftar, setEmailTerdaftar] = useState<Record<string, string | null>>({});
  const [lepasTarget, setLepasTarget] = useState<{ memberId: string; nama: string; email: string } | null>(null);
  const [melepas, setMelepas] = useState(false);
  const [memuat, setMemuat] = useState(true);
  const [gagal, setGagal] = useState<string | null>(null);
  // Muat pertama saja yang menampilkan spinner penuh. Muat ulang
  // (habis submit) tidak menyembunyikan daftar, supaya halaman
  // tidak melompat ke atas.
  const sudahMuat = useRef(false);
  useEffect(() => {
    if (!memuat && !gagal) sudahMuat.current = true;
  }, [memuat, gagal]);
  const [cari, setCari] = useState('');
  const [filterJabatan, setFilterJabatan] = useState('semua');

  const [modalBuka, setModalBuka] = useState(false);
  const [modeEdit, setModeEdit] = useState<ProfileRow | null>(null);
  const [nama, setNama] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [noHp, setNoHp] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [bio, setBio] = useState('');
  const [status, setStatus] = useState('');
  const [instagram, setInstagram] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [laguNilai, setLaguNilai] = useState('');
  const [labelLagu, setLabelLagu] = useState('');
  const [pemilihLaguBuka, setPemilihLaguBuka] = useState(false);
  const [laguCari, setLaguCari] = useState('');
  const [hasilCariLagu, setHasilCariLagu] = useState<HasilPencarianLagu[]>([]);
  const [mencariLagu, setMencariLagu] = useState(false);
  const [cariLaguError, setCariLaguError] = useState<'gagal' | null>(null);
  const urutanCariLagu = useRef(0);
  const inputFileFotoRef = useRef<HTMLInputElement | null>(null);
  const [mengunggahFoto, setMengunggahFoto] = useState(false);
  const [fotoError, setFotoError] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Label lagu yang sudah tersimpan: data iTunes langsung dari JSON
  // yang tersimpan, URL Spotify lama lewat oEmbed.
  const tampilkanLabelLagu = useCallback((nilai: string) => {
    const lagu = parseLagu(nilai);
    if (!lagu) {
      setLabelLagu('');
      return;
    }
    if (lagu.kind === 'itunes') {
      setLabelLagu(labelLaguTersimpan(lagu));
      return;
    }
    setLabelLagu('Memuat info lagu...');
    void fetchTrackMeta(nilai).then((meta) => {
      if (meta) setLabelLagu(meta.author ? `${meta.title} - ${meta.author}` : meta.title);
      else setLabelLagu(nilai);
    });
  }, []);

  // Pencarian lagu langsung ke iTunes (debounce 400ms). Respons lama
  // diabaikan supaya hasil yang tampil selalu dari ketikan terakhir.
  useEffect(() => {
    if (!pemilihLaguBuka) return;
    const kata = laguCari.trim();
    if (kata.length < 2) {
      setHasilCariLagu([]);
      setCariLaguError(null);
      setMencariLagu(false);
      return;
    }
    setMencariLagu(true);
    setCariLaguError(null);
    const timer = window.setTimeout(() => {
      const urutan = ++urutanCariLagu.current;
      void cariLaguItunes(kata).then((hasil) => {
        if (urutan !== urutanCariLagu.current) return;
        setMencariLagu(false);
        if (hasil.status === 'gagal') {
          setCariLaguError('gagal');
          setHasilCariLagu([]);
        } else {
          setCariLaguError(null);
          setHasilCariLagu(hasil.hasil);
        }
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [laguCari, pemilihLaguBuka]);

  // Foto dipilih dari galeri HP (input file native). Langsung dikecilkan
  // dan diunggah ke bucket foto-anggota saat dipilih, bukan saat simpan.
  const pilihFotoDariHp = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFotoError('Pilih file gambar (JPG/PNG).');
      return;
    }
    setFotoError(null);
    setMengunggahFoto(true);
    try {
      const blob = await kecilkanGambar(file);
      // v10.29 (T11): anggota yang sedang diedit mendapat folder sendiri
      // (<member_id>/<uuid>.jpg) supaya RPC bisa membuktikan kepemilikan
      // foto; anggota baru (belum ada id) tetap di root — fotonya nanti
      // dipertahankan lewat aturan "tidak berubah" di RPC.
      const namaFile = modeEdit
        ? `${modeEdit.id}/${buatIdUnik()}.jpg`
        : `${buatIdUnik()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('foto-anggota')
        .upload(namaFile, blob, { contentType: 'image/jpeg', upsert: false });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from('foto-anggota').getPublicUrl(namaFile);
      setFotoUrl(pub.publicUrl);
    } catch (err) {
      setFotoError(`Gagal mengunggah foto: ${pesanError(err)}`);
    } finally {
      setMengunggahFoto(false);
    }
  };

  const [hapusTarget, setHapusTarget] = useState<ProfileRow | null>(null);
  const [menghapus, setMenghapus] = useState(false);
  // Hapus cover anggota (admin, v10.58).
  const [menghapusCover, setMenghapusCover] = useState(false);
  const [coverHapusKonfirmasi, setCoverHapusKonfirmasi] = useState(false);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, nama, jabatan, foto_url, no_hp, bio, instagram, tiktok, spotify_track, spotify_tracks, status, cover_path, role')
      .order('nama', { ascending: true });
    if (error) {
      setGagal(`Gagal memuat anggota: ${pesanError(error)}`);
      setRows([]);
    } else {
      setRows((data ?? []) as ProfileRow[]);
    }
    // Ikatan Login Google per anggota (untuk badge + tombol lepas +
    // daftar "Sedang login").
    const { data: ikatanData } = await supabase
      .from('member_logins')
      .select('id, member_id, email, terakhir_aktif');
    const peta: Record<string, { id: string; email: string; terakhir_aktif: string | null }> = {};
    for (const r of (ikatanData ?? []) as { id: string; member_id: string; email: string; terakhir_aktif: string | null }[]) {
      peta[r.member_id] = { id: r.id, email: r.email, terakhir_aktif: r.terakhir_aktif };
    }
    setIkatan(peta);
    // Email Google terdaftar per anggota (hanya admin yang melihatnya).
    const { data: emailData } = await supabase
      .from('admin_email_google')
      .select('member_id, email_google');
    const petaEmail: Record<string, string | null> = {};
    for (const r of (emailData ?? []) as { member_id: string; email_google: string | null }[]) {
      petaEmail[r.member_id] = r.email_google;
    }
    setEmailTerdaftar(petaEmail);
    setMemuat(false);
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const daftarJabatan = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.jabatan?.trim()) set.add(r.jabatan.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'id-ID'));
  }, [rows]);

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return rows.filter((r) => {
      const cocokCari = !kata || r.nama.toLowerCase().includes(kata);
      const cocokJabatan = filterJabatan === 'semua' || (r.jabatan ?? '') === filterJabatan;
      return cocokCari && cocokJabatan;
    });
  }, [rows, cari, filterJabatan]);

  const bukaFormTambah = () => {
    setModeEdit(null);
    setNama('');
    setJabatan('');
    setNoHp('');
    setFotoUrl('');
    setBio('');
    setStatus('');
    setInstagram('');
    setTiktok('');
    setLaguNilai('');
    setLabelLagu('');
    setPemilihLaguBuka(false);
    setLaguCari('');
    setFormError(null);
    setFotoError(null);
    setCoverHapusKonfirmasi(false);
    setModalBuka(true);
  };

  const bukaFormEdit = (row: ProfileRow) => {
    setModeEdit(row);
    setNama(row.nama);
    setJabatan(row.jabatan ?? '');
    setNoHp(row.no_hp ?? '');
    setFotoUrl(row.foto_url ?? '');
    setBio(row.bio ?? '');
    setStatus(row.status ?? '');
    setInstagram(row.instagram ?? '');
    setTiktok(row.tiktok ?? '');
    // Lagu pertama dari daftar (v10.57): spotify_tracks kalau terisi,
    // kalau tidak jatuh ke spotify_track lama.
    setLaguNilai(daftarLaguMentah(row)[0] ?? '');
    tampilkanLabelLagu(row.spotify_track ?? '');
    setPemilihLaguBuka(false);
    setLaguCari('');
    setFormError(null);
    setFotoError(null);
    setCoverHapusKonfirmasi(false);
    setModalBuka(true);
  };

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nama.trim()) {
      setFormError('Nama wajib diisi.');
      return;
    }
    setMenyimpan(true);
    try {
      // v10.57: spotify_track tetap jadi lagu pertama; spotify_tracks
      // ikut disinkronkan supaya tampilan daftar lagu tidak tertinggal.
      const laguBaru = laguNilai.trim() || null;
      const tracksLama = modeEdit ? daftarLaguMentah(modeEdit) : [];
      const tracksBaru = laguBaru
        ? [laguBaru, ...tracksLama.filter((t) => t !== laguBaru)].slice(0, 4)
        : tracksLama.slice(1);
      const isi = {
        nama: nama.trim(),
        jabatan: jabatan.trim() || null,
        no_hp: noHp.trim() || null,
        foto_url: fotoUrl.trim() || null,
        bio: bio.trim() || null,
        status: status.trim() || null,
        // v10.31 (S5): simpan sebagai URL https:// penuh — handle polos
        // ("pasifus_") dinormalisasi, skema berbahaya dibuang.
        instagram: normalisasiInstagram(instagram) || null,
        tiktok: normalisasiTiktok(tiktok) || null,
        spotify_track: laguBaru,
        spotify_tracks: tracksBaru,
      };
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = modeEdit ? modeEdit.id : null;
      if (modeEdit) {
        const { error } = await supabase.from('profiles').update(isi).eq('id', modeEdit.id);
        if (error) throw error;
      } else {
        const { data: baru, error } = await supabase
          .from('profiles')
          .insert(isi)
          .select('id')
          .single();
        if (error) throw error;
        idBaru = (baru as { id: string } | null)?.id ?? null;
      }
      setModalBuka(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(`Gagal menyimpan anggota: ${pesanError(err)}`);
    } finally {
      setMenyimpan(false);
    }
  };

  const hapus = async () => {
    if (!hapusTarget) return;
    setMenghapus(true);
    try {
      const { error } = await supabase.from('profiles').delete().eq('id', hapusTarget.id);
      if (error) throw error;
      setHapusTarget(null);
      await muat();
    } catch (err) {
      setGagal(`Gagal menghapus anggota: ${pesanError(err)}`);
    } finally {
      setMenghapus(false);
    }
  };

  /** Hapus cover anggota (admin, v10.58): update langsung + hapus file
      Storage. Admin hanya bisa menghapus, tidak bisa memasang cover. */
  const hapusCoverAdmin = async () => {
    if (!modeEdit?.cover_path || menghapusCover) return;
    setMenghapusCover(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          cover_path: null,
          cover_pos_x: 50,
          cover_pos_y: 50,
          cover_updated_at: new Date().toISOString(),
        })
        .eq('id', modeEdit.id);
      if (error) throw error;
      const penanda = '/foto-anggota/';
      const i = modeEdit.cover_path.indexOf(penanda);
      if (i >= 0) {
        await supabase.storage
          .from('foto-anggota')
          .remove([modeEdit.cover_path.slice(i + penanda.length)]);
      }
      setCoverHapusKonfirmasi(false);
      setModalBuka(false);
      await muat();
    } catch (err) {
      setFormError(`Gagal menghapus cover: ${pesanError(err)}`);
    } finally {
      setMenghapusCover(false);
    }
  };

  // Lepas ikatan akun Google dari anggota (admin). Setelah dilepas, siswa
  // bisa memilih nama lagi saat login berikutnya.
  const lepas = async () => {
    if (!lepasTarget) return;
    setMelepas(true);
    try {
      const { error } = await lepasIkatan(lepasTarget.memberId);
      if (error) throw error;
      setLepasTarget(null);
      await muat();
    } catch (err) {
      setGagal(`Gagal melepas ikatan: ${pesanError(err)}`);
    } finally {
      setMelepas(false);
    }
  };

  // Simpan/hapus email Google terdaftar per anggota (admin saja).
  // String kosong = hapus (baris allowlist dihapus), supaya nama bisa
  // diklaim siapa pun lagi. v10.29 (T3): email disimpan di tabel
  // member_email_allowlist (hanya admin), bukan lagi di kolom
  // profiles.email_google (kolom itu sudah dihapus — tidak bisa
  // disembunyikan dengan REVOKE).
  const simpanEmail = async (memberId: string, email: string) => {
    const bersih = email.trim()
    const { error } = bersih
      ? await supabase
          .from('member_email_allowlist')
          .upsert({ member_id: memberId, email_google: bersih })
      : await supabase
          .from('member_email_allowlist')
          .delete()
          .eq('member_id', memberId)
    if (error) throw error
    await muat()
  };

  // Simpan peran pengelola per anggota (admin saja, v10.25). Hanya
  // anggota terikat yang bisa diberi peran; RLS memastikan hanya admin
  // yang boleh mengubah kolom role.
  const simpanPeran = async (memberId: string, peran: PeranAkun) => {
    const { error } = await supabase
      .from('profiles')
      .update({ role: peran })
      .eq('id', memberId);
    if (error) throw error;
    await muat();
  };

  // "Sedang login": anggota terikat yang terakhir_aktif-nya dalam 15 menit
  // terakhir. Ini berarti "aktif dalam 15 menit terakhir", bukan lampu
  // hijau real-time — ditulis jujur di UI.
  const sedangLogin = useMemo(() => {
    const sekarang = Date.now();
    return rows
      .map((anggota) => ({ anggota, login: ikatan[anggota.id] }))
      .filter((x) => x.login?.terakhir_aktif)
      .map((x) => ({
        ...x,
        menit: Math.floor(
          (sekarang - new Date(x.login!.terakhir_aktif as string).getTime()) / 60000,
        ),
      }))
      .filter((x) => x.menit >= 0 && x.menit * 60000 < SEDANG_LOGIN_MS)
      .sort((a, b) => a.menit - b.menit);
  }, [rows, ikatan]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daftar Anggota Kelas"
        description={`${rows.length} anggota. Ketuk kartu untuk melihat nomor HP dan tombol hubungi.`}
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaFormTambah}>
              <Plus className="h-4 w-4" aria-hidden />
              Tambah anggota
            </Button>
          ) : undefined
        }
      />

      {bolehLepas && !memuat && !gagal && (
        <section aria-label="Sedang login" className="glass px-5 py-4">
          <p className="text-sm font-extrabold text-[var(--text)]">
            Sedang login ({sedangLogin.length})
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
            Anggota yang aktif dalam 15 menit terakhir — bukan status online
            real-time.
          </p>
          {sedangLogin.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Belum ada yang aktif dalam 15 menit terakhir.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {sedangLogin.map((x) => (
                <li
                  key={x.anggota.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="font-semibold text-[var(--text)]">
                    {x.anggota.nama}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">
                    terakhir aktif{' '}
                    {x.menit === 0 ? 'baru saja' : `${x.menit} menit lalu`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <SearchInput value={cari} onChange={setCari} placeholder="Cari nama anggota..." />
        </div>
        <label className="sr-only" htmlFor="filter-jabatan">
          Filter jabatan
        </label>
        <select
          id="filter-jabatan"
          value={filterJabatan}
          onChange={(e) => setFilterJabatan(e.target.value)}
          className="min-h-11 rounded-xl border border-white/70 bg-white/70 backdrop-blur px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 "
        >
          <option value="semua">Semua jabatan</option>
          {daftarJabatan.map((j) => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
      </div>

      {memuat && <LoadingSpinner label="Memuat anggota..." />}

      {!memuat && gagal && (
        <div className="glass p-5 ">
          <p className="font-semibold text-red-600 ">Anggota gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)] ">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </div>
      )}

      {!memuat && !gagal && rows.length === 0 && (
        <EmptyState
          icon={<Users className="h-8 w-8" aria-hidden />}
          title="Belum ada anggota"
          description="Daftar anggota kelas akan muncul di sini setelah ditambahkan."
          action={
            bolehUbah ? (
              <Button variant="primary" onClick={bukaFormTambah}>
                <Plus className="h-4 w-4" aria-hidden />
                Tambah anggota pertama
              </Button>
            ) : undefined
          }
        />
      )}

      {!memuat && !gagal && rows.length > 0 && tersaring.length === 0 && (
        <EmptyState
          icon={<Search className="h-8 w-8" aria-hidden />}
          title="Tidak ada hasil"
          description="Tidak ada anggota yang cocok dengan pencarian atau filter ini."
        />
      )}

      {!memuat && !gagal && tersaring.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tersaring.map((anggota) => (
            <li key={anggota.id} data-item-id={anggota.id} className="relative">
              <FlipCard
                nama={anggota.nama}
                jabatan={anggota.jabatan ?? 'Anggota'}
                fotoUrl={anggota.foto_url}
                noHp={anggota.no_hp}
              />
              {bolehUbah && (
                <span className="absolute right-2 top-2 z-10 flex gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      bukaFormEdit(anggota);
                    }}
                    aria-label={`Ubah ${anggota.nama}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/70 bg-white/70 text-[var(--text-muted)] shadow-sm transition hover:bg-white/90 "
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHapusTarget(anggota);
                    }}
                    aria-label={`Hapus ${anggota.nama}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/70 bg-white/70 text-red-600 shadow-sm transition hover:bg-white/90 "
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </span>
              )}
              {ikatan[anggota.id] && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2 text-xs shadow-sm">
                  <span className="min-w-0 truncate text-[var(--text-muted)]">
                    Google: <strong className="text-[var(--text)]">{ikatan[anggota.id].email}</strong>
                  </span>
                  {bolehLepas && (
                    <button
                      type="button"
                      onClick={() =>
                        setLepasTarget({
                          memberId: anggota.id,
                          nama: anggota.nama,
                          email: ikatan[anggota.id].email,
                        })
                      }
                      aria-label={`Lepas ikatan Google ${anggota.nama}`}
                      className="shrink-0 rounded-full bg-red-50 px-2.5 py-1.5 font-bold text-red-600"
                    >
                      Lepas ikatan
                    </button>
                  )}
                </div>
              )}
              {bolehLepas && (
                <BarisEmailGoogle
                  memberId={anggota.id}
                  nama={anggota.nama}
                  emailAwal={emailTerdaftar[anggota.id] ?? null}
                  onSimpan={simpanEmail}
                />
              )}
              {bolehLepas && (
                <BarisPeran
                  memberId={anggota.id}
                  nama={anggota.nama}
                  terikat={Boolean(ikatan[anggota.id])}
                  peranAwal={(anggota.role as PeranAkun) ?? 'siswa'}
                  onSimpan={simpanPeran}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={modalBuka}
        onClose={() => setModalBuka(false)}
        title={modeEdit ? 'Ubah anggota' : 'Tambah anggota'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="anggota-nama" className={labelKelas}>Nama</label>
            <input
              id="anggota-nama"
              className={inputKelas}
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Nama lengkap"
              required
            />
          </div>
          <div>
            <label htmlFor="anggota-jabatan" className={labelKelas}>Jabatan</label>
            <input
              id="anggota-jabatan"
              className={inputKelas}
              value={jabatan}
              onChange={(e) => setJabatan(e.target.value)}
              placeholder="Contoh: Ketua kelas, Bendahara, Anggota"
            />
          </div>
          <div>
            <label htmlFor="anggota-nohp" className={labelKelas}>Nomor HP (WhatsApp)</label>
            <input
              id="anggota-nohp"
              type="tel"
              className={inputKelas}
              value={noHp}
              onChange={(e) => setNoHp(e.target.value)}
              placeholder="Contoh: 081234567890"
            />
          </div>
          <div>
            <span className={labelKelas}>Foto (opsional)</span>
            <input
              ref={inputFileFotoRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Pilih foto dari galeri HP"
              onChange={(e) => void pilihFotoDariHp(e)}
            />
            <div className="flex items-center gap-3">
              {fotoUrl ? (
                <img src={fotoUrl} alt="Foto anggota yang dipilih" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-white/70" />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-sky-600 text-lg font-bold text-white">
                  {nama.trim()
                    ? nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0]?.toUpperCase() ?? '').join('')
                    : '?'}
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" disabled={mengunggahFoto} onClick={() => inputFileFotoRef.current?.click()}>
                  <ImageIcon className="h-4 w-4" aria-hidden />
                  {mengunggahFoto ? 'Mengunggah...' : 'Pilih dari Galeri HP'}
                </Button>
                {fotoUrl && (
                  <Button type="button" variant="secondary" onClick={() => setFotoUrl('')}>
                    <X className="h-4 w-4" aria-hidden />
                    Hapus foto
                  </Button>
                )}
              </div>
            </div>
            {fotoError && (
              <p role="alert" className="mt-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                {fotoError}
              </p>
            )}
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Foto diambil dari galeri HP. Foto dikecilkan otomatis sebelum diunggah.
            </p>
          </div>
          {modeEdit?.cover_path && (
            <div>
              <span className={labelKelas}>Cover profil</span>
              <div className="flex items-center gap-3">
                <img
                  src={modeEdit.cover_path}
                  alt="Cover profil anggota"
                  className="h-14 w-24 shrink-0 rounded-xl object-cover ring-2 ring-white/70"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={menghapusCover}
                  onClick={() => {
                    if (coverHapusKonfirmasi) void hapusCoverAdmin();
                    else setCoverHapusKonfirmasi(true);
                  }}
                >
                  <X className="h-4 w-4" aria-hidden />
                  {menghapusCover
                    ? 'Menghapus…'
                    : coverHapusKonfirmasi
                      ? 'Ketuk lagi untuk hapus'
                      : 'Hapus cover'}
                </Button>
              </div>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Cover dipasang anggota sendiri dari /profil. Admin hanya bisa menghapus.
              </p>
            </div>
          )}
          <div>
            <label htmlFor="anggota-bio" className={labelKelas}>Bio (opsional)</label>
            <textarea
              id="anggota-bio"
              className={`${inputKelas} min-h-20 resize-y`}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Ceritakan sedikit tentang anggota ini"
            />
          </div>
          <div>
            <label htmlFor="anggota-status" className={labelKelas}>Status (opsional)</label>
            <div className="flex gap-2">
              <input
                id="anggota-status"
                className={`${inputKelas} min-w-0 flex-1`}
                value={status}
                maxLength={100}
                onChange={(e) => setStatus(e.target.value)}
                placeholder="cth: Lagi seneng banget hari ini"
              />
              {status.trim() !== '' && (
                <button
                  type="button"
                  onClick={() => setStatus('')}
                  aria-label="Hapus status anggota ini"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-600"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Hapus status
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Tampil di bawah nama di kartu anggota (maks 100 karakter, tanpa
              link). Kosongkan / hapus untuk menyembunyikan.
            </p>
          </div>
          <div>
            <label htmlFor="anggota-instagram" className={labelKelas}>Instagram (opsional)</label>
            <input
              id="anggota-instagram"
              className={inputKelas}
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="Username atau URL Instagram"
            />
          </div>
          <div>
            <label htmlFor="anggota-tiktok" className={labelKelas}>TikTok (opsional)</label>
            <input
              id="anggota-tiktok"
              className={inputKelas}
              value={tiktok}
              onChange={(e) => setTiktok(e.target.value)}
              placeholder="Username atau URL TikTok"
            />
          </div>
          <div>
            <span className={labelKelas}>Lagu favorit (opsional)</span>
            <button
              type="button"
              onClick={() => setPemilihLaguBuka((v) => !v)}
              aria-expanded={pemilihLaguBuka}
              className={`${inputKelas} flex items-center justify-between gap-2 text-left`}
            >
              <span className={labelLagu ? 'truncate text-[var(--text)]' : 'text-[var(--text-muted)]'}>
                {labelLagu || 'Cari lagu di iTunes...'}
              </span>
              <Music2 className="h-4 w-4 shrink-0 text-[var(--teal)]" aria-hidden />
            </button>
            {pemilihLaguBuka && (
              <div className="mt-2 overflow-hidden rounded-2xl border border-white/70 bg-white/70 shadow-sm backdrop-blur">
                <div className="p-2">
                  <input
                    className={inputKelas}
                    value={laguCari}
                    onChange={(e) => setLaguCari(e.target.value)}
                    placeholder="Ketik judul lagu atau nama penyanyi..."
                    aria-label="Cari lagu di iTunes"
                  />
                </div>
                {cariLaguError === 'gagal' && (
                  <p className="px-3 py-3 text-sm text-red-700">
                    Pencarian gagal. Coba lagi.
                  </p>
                )}
                {!cariLaguError && mencariLagu && (
                  <p className="px-3 py-3 text-sm text-[var(--text-muted)]">Mencari lagu...</p>
                )}
                {!cariLaguError && !mencariLagu && laguCari.trim().length < 2 && (
                  <p className="px-3 py-3 text-sm text-[var(--text-muted)]">
                    Ketik judul lagu atau nama penyanyi, minimal 2 huruf.
                  </p>
                )}
                {!cariLaguError &&
                  !mencariLagu &&
                  laguCari.trim().length >= 2 &&
                  hasilCariLagu.length === 0 && (
                    <p className="px-3 py-3 text-sm text-[var(--text-muted)]">
                      Tidak ketemu, coba kata lain.
                    </p>
                  )}
                {!cariLaguError && !mencariLagu && hasilCariLagu.length > 0 && (
                  <ul data-lenis-prevent className="max-h-64 overflow-y-auto pb-1">
                    {hasilCariLagu.map((lagu) => (
                      <li key={lagu.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setLaguNilai(serialLaguItunes(lagu));
                            setLabelLagu(`${lagu.name} - ${lagu.artists}`);
                            setPemilihLaguBuka(false);
                            setLaguCari('');
                          }}
                          className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition hover:bg-white/80"
                        >
                          {lagu.image ? (
                            <img
                              src={lagu.image}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-[var(--teal)]">
                              <Music2 className="h-5 w-5" aria-hidden />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-[var(--text)]">
                              {lagu.name}
                            </span>
                            <span className="block truncate text-sm text-[var(--text-muted)]">
                              {lagu.artists}
                              {lagu.album ? ` - ${lagu.album}` : ''}
                            </span>
                          </span>
                          {(() => {
                            const tersimpan = parseLagu(laguNilai);
                            return (
                              tersimpan?.kind === 'itunes' &&
                              String(tersimpan.lagu.trackId) === lagu.id
                            );
                          })() && (
                            <span className="shrink-0 text-xs font-semibold text-[var(--teal)]">
                              Dipilih
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-white/70 px-3 py-2">
                  <p className="text-sm text-[var(--text-muted)]">Pencarian langsung dari iTunes, tanpa login</p>
                  {laguNilai && (
                    <button
                      type="button"
                      onClick={() => {
                        setLaguNilai('');
                        setLabelLagu('');
                        setPemilihLaguBuka(false);
                        setLaguCari('');
                      }}
                      className="text-xs font-semibold text-red-600"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              </div>
            )}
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus anggota?">
        <p className="text-sm text-[var(--text-muted)] ">
          Anggota <strong>{hapusTarget?.nama}</strong> akan dihapus dari daftar. Tindakan ini tidak bisa dibatalkan.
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

      <Modal open={lepasTarget !== null} onClose={() => setLepasTarget(null)} title="Lepas ikatan Google?">
        <p className="text-sm text-[var(--text-muted)] ">
          Akun Google <strong>{lepasTarget?.email}</strong> akan dilepas dari{' '}
          <strong>{lepasTarget?.nama}</strong>. Siswa bisa memilih nama lagi saat login berikutnya.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setLepasTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" onClick={() => void lepas()} disabled={melepas}>
            {melepas ? 'Melepas...' : 'Lepas ikatan'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
