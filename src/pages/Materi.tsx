import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronDown, Download, ExternalLink, FileText, Link2, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { kirimNotifPaksa } from '../lib/push';
import { can, useRoles } from '../lib/roles';
import { gulirKeItem } from '../lib/scroll';
import { pesanSimpanRamah } from '../lib/pesanSimpan';
import { urlHttpsAman } from '../lib/sosmed';
import { buatIdUnik, daftarGambarItem, validasiDaftarGambar } from '../lib/gambar';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, PageHeader, Peringatan, SearchInput } from '../components/ui';
import GambarGaleriPicker, { hapusFileLampiranDariUrl } from '../components/GambarGaleriPicker';

interface MateriRow {
  id: string;
  mapel: string;
  judul: string;
  jenis: string;
  file_url: string | null;
  link_url: string | null;
  gambar_url: string | null;
  gambar_urls: string[] | null;
  created_at: string;
}

type JenisMateri = 'file' | 'link';

const inputKelas =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelKelas = 'mb-1.5 block text-sm font-medium text-[var(--text)] ';

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

export default function MateriPage() {
  const roles = useRoles();
  const bolehUbah = can(roles, 'materi');

  const [rows, setRows] = useState<MateriRow[]>([]);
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
  const [grupBuka, setGrupBuka] = useState<Record<string, boolean>>({});

  const [modalBuka, setModalBuka] = useState(false);
  const [modeEdit, setModeEdit] = useState<MateriRow | null>(null);
  const [jenis, setJenis] = useState<JenisMateri>('file');
  const [judul, setJudul] = useState('');
  const [mapel, setMapel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [mengunggah, setMengunggah] = useState(false);
  // Foto (v10.42, multi, maks 10): daftar saat ini di form + daftar
  // saat form dibuka (untuk bersih-bersih file yang dihapus setelah
  // simpan). Foto pertama daftar = sampul (kolom gambar_url lama).
  // itemId dibuat di klien saat tambah baru — dipakai sebagai id baris
  // DAN folder Storage (materi/<id>/...) supaya upload bisa jalan
  // sebelum baris tersimpan.
  const [itemId, setItemId] = useState('');
  const [gambarDaftar, setGambarDaftar] = useState<string[]>([]);
  const [gambarDaftarAwal, setGambarDaftarAwal] = useState<string[]>([]);
  const [mengunggahGambar, setMengunggahGambar] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [hapusTarget, setHapusTarget] = useState<MateriRow | null>(null);
  const [menghapus, setMenghapus] = useState(false);
  // Peringatan bila penyimpanan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null);
  const inputFileRef = useRef<HTMLInputElement>(null);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);
    const { data, error } = await supabase
      .from('materi')
      .select('id, mapel, judul, jenis, file_url, link_url, gambar_url, gambar_urls, created_at')
      .eq('diarsipkan', false)
      .order('mapel', { ascending: true })
      .order('created_at', { ascending: false });
    if (error) {
      setGagal(`Gagal memuat materi: ${pesanError(error)}`);
      setRows([]);
    } else {
      setRows((data ?? []) as MateriRow[]);
    }
    setMemuat(false);
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    if (!kata) return rows;
    return rows.filter(
      (r) => r.judul.toLowerCase().includes(kata) || r.mapel.toLowerCase().includes(kata),
    );
  }, [rows, cari]);

  const grup = useMemo(() => {
    const hasil = new Map<string, MateriRow[]>();
    for (const r of tersaring) {
      const daftar = hasil.get(r.mapel) ?? [];
      daftar.push(r);
      hasil.set(r.mapel, daftar);
    }
    return [...hasil.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id-ID'));
  }, [tersaring]);

  const bukaFormTambah = () => {
    setModeEdit(null);
    setJenis('file');
    setJudul('');
    setMapel('');
    setLinkUrl('');
    setFile(null);
    setItemId(buatIdUnik());
    setGambarDaftar([]);
    setGambarDaftarAwal([]);
    setMengunggahGambar(false);
    setFormError(null);
    setModalBuka(true);
  };

  const bukaFormEdit = (row: MateriRow) => {
    setModeEdit(row);
    setJenis(row.jenis === 'link' ? 'link' : 'file');
    setJudul(row.judul);
    setMapel(row.mapel);
    setLinkUrl(row.link_url ?? '');
    setFile(null);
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
    if (!judul.trim() || !mapel.trim()) {
      setFormError('Judul dan mata pelajaran wajib diisi.');
      return;
    }
    if (jenis === 'link' && !linkUrl.trim()) {
      setFormError('Tautan wajib diisi untuk materi jenis link.');
      return;
    }
    // v10.31 (S5): tautan harus https:// — CHECK DB akan menolak yang
    // lain, tapi pesan di sini lebih jelas daripada error Postgres.
    if (jenis === 'link' && !urlHttpsAman(linkUrl)) {
      setFormError('Tautan harus diawali https://');
      return;
    }
    if (jenis === 'file' && !modeEdit && !file) {
      setFormError('Pilih file untuk diunggah.');
      return;
    }

    setMengunggah(true);
    try {
      const fotoTidakSah = validasiDaftarGambar(gambarDaftar);
      if (fotoTidakSah) {
        setFormError(fotoTidakSah);
        setMengunggah(false);
        return;
      }
      let fileUrl: string | null = modeEdit ? modeEdit.file_url : null;
      if (jenis === 'file' && file) {
        const namaBersih = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${Date.now()}-${namaBersih}`;
        const { error: upErr } = await supabase.storage.from('materi').upload(path, file);
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from('materi').getPublicUrl(path);
        fileUrl = pub.publicUrl;
      }

      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = modeEdit ? modeEdit.id : null;
      if (modeEdit) {
        const { error } = await supabase
          .from('materi')
          .update({
            judul: judul.trim(),
            mapel: mapel.trim(),
            jenis,
            file_url: jenis === 'file' ? fileUrl : null,
            link_url: jenis === 'link' ? linkUrl.trim() : null,
            // Sampul lama = foto pertama daftar (kompatibel konsumen lama).
            gambar_url: gambarDaftar[0] ?? null,
            gambar_urls: gambarDaftar,
          })
          .eq('id', modeEdit.id);
        if (error) throw error;
        // Foto yang dihapus dari daftar: bersihkan filenya (best-effort).
        for (const urlLama of gambarDaftarAwal) {
          if (!gambarDaftar.includes(urlLama)) {
            await hapusFileLampiranDariUrl(urlLama);
          }
        }
      } else {
        const { data: baru, error } = await supabase
          .from('materi')
          .insert({
            id: itemId,
            judul: judul.trim(),
            mapel: mapel.trim(),
            jenis,
            file_url: jenis === 'file' ? fileUrl : null,
            link_url: jenis === 'link' ? linkUrl.trim() : null,
            // Sampul lama = foto pertama daftar (kompatibel konsumen lama).
            gambar_url: gambarDaftar[0] ?? null,
            gambar_urls: gambarDaftar,
          })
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
          ? `Materi diubah: ${judul.trim()} (${mapel.trim()})`
          : `Materi baru: ${judul.trim()} (${mapel.trim()})`,
        body: jenis === 'link' ? 'Tautan materi baru di halaman Materi.' : 'File materi baru di halaman Materi.',
        url: '/materi',
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Materi tersimpan, tapi notifikasi gagal terkirim ke HP siswa.');
      }
      setModalBuka(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(pesanSimpanRamah(err));
    } finally {
      setMengunggah(false);
    }
  };

  // "Hapus" memindahkan ke Arsip (migrasi 023) — bukan hapus permanen.
  // File materi ikut tersimpan (tidak dihapus dari Storage); hapus permanen
  // beserta file hanya dari dalam Arsip.
  const hapus = async () => {
    if (!hapusTarget) return;
    setMenghapus(true);
    try {
      const { error } = await supabase
        .from('materi')
        .update({ diarsipkan: true, diarsipkan_pada: new Date().toISOString() })
        .eq('id', hapusTarget.id);
      if (error) throw error;
      // Notifikasi paksa (v10.20): arsip juga perubahan konten.
      const target = hapusTarget;
      setPeringatanNotif(null);
      const hasilNotif = await kirimNotifPaksa({
        title: `Materi diarsipkan: ${target.judul} (${target.mapel})`,
        body: 'Materi tidak tampil lagi di halaman publik.',
        url: '/materi',
      });
      if (hasilNotif === 'gagal') {
        setPeringatanNotif('Materi terarsip, tapi notifikasi gagal terkirim ke HP siswa.');
      }
      setHapusTarget(null);
      await muat();
    } catch (err) {
      setGagal(`Gagal mengarsipkan materi: ${pesanError(err)}`);
    } finally {
      setMenghapus(false);
    }
  };

  const toggleGrup = (nama: string) => {
    setGrupBuka((lama) => ({ ...lama, [nama]: !(lama[nama] ?? true) }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Materi dan Bank Soal"
        description="Materi pelajaran dan soal latihan, dikelompokkan per mata pelajaran."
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
                Tambah materi
              </Button>
            ) : undefined}
          </span>
        }
      />

      <SearchInput
        value={cari}
        onChange={setCari}
        placeholder="Cari judul atau mata pelajaran..."
      />

      {peringatanNotif && <Peringatan>{peringatanNotif}</Peringatan>}

      {memuat && <LoadingSpinner label="Memuat materi..." />}

      {!memuat && gagal && (
        <Card className="p-5">
          <p className="font-semibold text-red-600 ">Materi gagal dimuat</p>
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
          icon={<BookOpen className="h-8 w-8" aria-hidden />}
          title="Belum ada materi"
          description="Materi dan bank soal akan muncul di sini setelah ditambahkan."
          action={
            bolehUbah ? (
              <Button variant="primary" onClick={bukaFormTambah}>
                <Plus className="h-4 w-4" aria-hidden />
                Tambah materi pertama
              </Button>
            ) : undefined
          }
        />
      )}

      {!memuat && !gagal && rows.length > 0 && tersaring.length === 0 && (
        <EmptyState
          icon={<Search className="h-8 w-8" aria-hidden />}
          title="Tidak ada hasil"
          description={`Tidak ada materi yang cocok dengan "${cari}".`}
        />
      )}

      {!memuat && !gagal &&
        grup.map(([namaMapel, daftar]) => {
          const buka = grupBuka[namaMapel] ?? true;
          return (
            <Card key={namaMapel} className="overflow-hidden">
              <button
                type="button"
                onClick={() => toggleGrup(namaMapel)}
                aria-expanded={buka}
                className="flex w-full items-center gap-3 px-5 py-4 text-left"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600/10 text-[var(--teal)]">
                  <BookOpen className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold text-[var(--text)] ">
                    {namaMapel}
                  </span>
                  <span className="block text-sm text-[var(--text-muted)] ">
                    {daftar.length} materi
                  </span>
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-[var(--text-muted)] transition-transform ${buka ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </button>
              {buka && (
                <ul className="divide-y divide-white/60 border-t border-white/60 ">
                  {daftar.map((item) => {
                    const daftarFoto = daftarGambarItem(item.gambar_url, item.gambar_urls)
                    return (
                    <li key={item.id} data-item-id={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      {daftarFoto.length > 0 ? (
                        <span className="relative shrink-0">
                          <img
                            src={daftarFoto[0]}
                            alt={`Gambar ${item.judul}`}
                            loading="lazy"
                            className="h-9 w-9 rounded-lg bg-white/60 object-contain"
                          />
                          {daftarFoto.length > 1 && (
                            <span className="absolute -bottom-1 -right-1 rounded-full bg-teal-700 px-1.5 text-[10px] font-bold text-white">
                              {daftarFoto.length}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/60 text-[var(--text-muted)] ">
                          {item.jenis === 'link' ? (
                            <Link2 className="h-4 w-4" aria-hidden />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden />
                          )}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[var(--text)] ">
                          {item.judul}
                        </span>
                        <span className="mt-0.5 block">
                          <Badge tone={item.jenis === 'link' ? 'amber' : 'blue'}>
                            {item.jenis === 'link' ? 'Tautan' : 'File'}
                          </Badge>
                        </span>
                      </span>
                      {item.jenis === 'link' && item.link_url ? (
                        <a
                          href={item.link_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-teal-900/20 transition hover:brightness-110"
                        >
                          <ExternalLink className="h-4 w-4" aria-hidden />
                          Buka tautan
                        </a>
                      ) : item.file_url ? (
                        <a
                          href={item.file_url}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0d9488] to-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-teal-900/20 transition hover:brightness-110"
                        >
                          <Download className="h-4 w-4" aria-hidden />
                          Unduh
                        </a>
                      ) : null}
                      {bolehUbah && (
                        <span className="flex items-center gap-1.5">
                          <Button variant="ghost" onClick={() => bukaFormEdit(item)} aria-label={`Ubah ${item.judul}`}>
                            <Pencil className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" onClick={() => setHapusTarget(item)} aria-label={`Hapus ${item.judul}`}>
                            <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                          </Button>
                        </span>
                      )}
                    </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          );
        })}

      <Modal
        open={modalBuka}
        onClose={() => setModalBuka(false)}
        title={modeEdit ? 'Ubah materi' : 'Tambah materi'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          <div>
            <label htmlFor="materi-judul" className={labelKelas}>Judul</label>
            <input
              id="materi-judul"
              className={inputKelas}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Rangkuman Bab 3"
              required
            />
          </div>
          <div>
            <label htmlFor="materi-mapel" className={labelKelas}>Mata pelajaran</label>
            <input
              id="materi-mapel"
              className={inputKelas}
              value={mapel}
              onChange={(e) => setMapel(e.target.value)}
              placeholder="Contoh: Bahasa Indonesia"
              required
            />
          </div>
          <div>
            <span className={labelKelas}>Jenis</span>
            <div className="flex gap-2" role="group" aria-label="Jenis materi">
              <button
                type="button"
                onClick={() => setJenis('file')}
                aria-pressed={jenis === 'file'}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  jenis === 'file'
                    ? 'border-[var(--teal)] bg-teal-600/10 text-[var(--teal)] '
                    : 'border-white/70 bg-white/60 text-[var(--text-muted)] '
                }`}
              >
                File
              </button>
              <button
                type="button"
                onClick={() => setJenis('link')}
                aria-pressed={jenis === 'link'}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  jenis === 'link'
                    ? 'border-[var(--teal)] bg-teal-600/10 text-[var(--teal)] '
                    : 'border-white/70 bg-white/60 text-[var(--text-muted)] '
                }`}
              >
                Tautan
              </button>
            </div>
          </div>
          {jenis === 'file' ? (
            <div>
              <label htmlFor="materi-file" className={labelKelas}>
                {modeEdit ? 'Ganti file (kosongkan jika tidak diganti)' : 'File'}
              </label>
              <input
                id="materi-file"
                ref={inputFileRef}
                type="file"
                className={inputKelas}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file && (
                <p className="mt-1.5 flex items-center gap-1.5 text-sm text-[var(--text-muted)] ">
                  <Upload className="h-4 w-4" aria-hidden />
                  {file.name}
                </p>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="materi-link" className={labelKelas}>Tautan</label>
              <input
                id="materi-link"
                type="url"
                className={inputKelas}
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                required
              />
            </div>
          )}
          <GambarGaleriPicker
            jenis="materi"
            itemId={itemId}
            nilai={gambarDaftar}
            onPilih={setGambarDaftar}
            onMengunggah={setMengunggahGambar}
          />
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setModalBuka(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={mengunggah || mengunggahGambar}>
              {mengunggah ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus materi?">
        <p className="text-sm text-[var(--text-muted)] ">
          Materi <strong>{hapusTarget?.judul}</strong> akan dipindahkan ke Arsip. Materi
          yang diarsipkan tidak tampil di halaman publik dan bisa dipulihkan dari
          Arsip (filenya tidak ikut dihapus).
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
