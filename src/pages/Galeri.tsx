import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Image as ImageIcon, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { can, useRoles } from '../lib/roles';
import { gulirKeItem } from '../lib/scroll';
import { buatIdUnik, kecilkanGambar } from '../lib/gambar';
import { muatGaleri } from '../lib/galeri';
import type { Galeri } from '../lib/types';
import { Button, EmptyState, LoadingSpinner, Modal, PageHeader, SearchInput } from '../components/ui';

const inputKelas =
  'w-full rounded-xl border border-white/70 bg-white/70 px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] backdrop-blur outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-teal-600/25 min-h-[44px]';
const labelKelas = 'mb-1.5 block text-sm font-medium text-[var(--text)] ';

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

export default function GaleriPage() {
  const roles = useRoles();
  const bolehUbah = can(roles, 'galeri');

  const [rows, setRows] = useState<Galeri[]>([]);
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

  const [modalBuka, setModalBuka] = useState(false);
  const [modeEdit, setModeEdit] = useState<Galeri | null>(null);
  const [url, setUrl] = useState('');
  const [judul, setJudul] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [mengunggahFoto, setMengunggahFoto] = useState(false);
  const [fotoError, setFotoError] = useState<string | null>(null);
  const [pratinjauLokal, setPratinjauLokal] = useState<string | null>(null);
  const inputFileFotoRef = useRef<HTMLInputElement | null>(null);

  const [hapusTarget, setHapusTarget] = useState<Galeri | null>(null);
  const [menghapus, setMenghapus] = useState(false);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);
    try {
      setRows(await muatGaleri());
    } catch (err) {
      setGagal(`Gagal memuat galeri: ${pesanError(err)}`);
      setRows([]);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    if (!kata) return rows;
    return rows.filter((r) => (r.judul ?? '').toLowerCase().includes(kata));
  }, [rows, cari]);

  const bukaFormTambah = () => {
    setModeEdit(null);
    setUrl('');
    setJudul('');
    setFormError(null);
    setFotoError(null);
    setPratinjauLokal(null);
    setModalBuka(true);
  };

  const bukaFormEdit = (row: Galeri) => {
    setModeEdit(row);
    setUrl(row.url);
    setJudul(row.judul ?? '');
    setFormError(null);
    setFotoError(null);
    setPratinjauLokal(null);
    setModalBuka(true);
  };

  // Foto dipilih dari galeri HP (input file native), sama seperti foto
  // anggota: dikecilkan di sisi klien lalu diunggah ke bucket galeri.
  // URL publik hasil upload langsung mengisi kolom URL di bawah.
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
      const lokal = URL.createObjectURL(blob);
      setPratinjauLokal((lama) => {
        if (lama) URL.revokeObjectURL(lama);
        return lokal;
      });
      const namaFile = `${buatIdUnik()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('galeri')
        .upload(namaFile, blob, { contentType: 'image/jpeg', upsert: false });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from('galeri').getPublicUrl(namaFile);
      setUrl(pub.publicUrl);
    } catch (err) {
      setFotoError(`Gagal mengunggah foto: ${pesanError(err)}`);
    } finally {
      setMengunggahFoto(false);
    }
  };

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const urlBersih = url.trim();
    // URL tempel harus https. URL hasil upload dari galeri HP selalu
    // diterima: itu URL publik bucket galeri proyek ini sendiri (di
    // produksi https, di lingkungan tes lokal http://localhost).
    const urlStorageGaleri = `${import.meta.env.VITE_SUPABASE_URL as string}/storage/v1/object/public/galeri/`;
    if (!/^https:\/\//i.test(urlBersih) && !urlBersih.startsWith(urlStorageGaleri)) {
      setFormError('URL foto harus diawali https://');
      return;
    }
    setMenyimpan(true);
    try {
      // v10.21: ingat id item supaya setelah daftar dimuat ulang halaman
      // bisa digulir kembali ke item yang baru ditambah/diubah.
      let idBaru: string | null = modeEdit ? modeEdit.id : null;
      if (modeEdit) {
        // URL tidak diubah saat edit judul, supaya foto yang sudah
        // dipakai anggota tidak tiba-tiba ganti.
        const { error } = await supabase
          .from('galeri')
          .update({ judul: judul.trim() || null })
          .eq('id', modeEdit.id);
        if (error) throw error;
      } else {
        const { data: baru, error } = await supabase
          .from('galeri')
          .insert({
            url: urlBersih,
            judul: judul.trim() || null,
          })
          .select('id')
          .single();
        if (error) throw error;
        idBaru = (baru as { id: string } | null)?.id ?? null;
      }
      setModalBuka(false);
      await muat();
      if (idBaru) gulirKeItem(idBaru);
    } catch (err) {
      setFormError(`Gagal menyimpan foto: ${pesanError(err)}`);
    } finally {
      setMenyimpan(false);
    }
  };

  const hapus = async () => {
    if (!hapusTarget) return;
    setMenghapus(true);
    try {
      const { error } = await supabase.from('galeri').delete().eq('id', hapusTarget.id);
      if (error) throw error;
      // Foto yang diunggah ke bucket galeri ikut dihapus dari Storage,
      // supaya tidak menumpuk. Foto dari URL luar tidak disentuh.
      const cocok = hapusTarget.url.match(/\/storage\/v1\/object\/public\/galeri\/(.+)$/);
      if (cocok) {
        const { error: stErr } = await supabase.storage
          .from('galeri')
          .remove([decodeURIComponent(cocok[1])]);
        if (stErr) {
          // Baris sudah terhapus; kegagalan bersih-bersih file tidak
          // perlu menggagalkan aksi, cukup dicatat di konsol.
          console.warn('File galeri di Storage gagal dihapus:', stErr.message);
        }
      }
      setHapusTarget(null);
      await muat();
    } catch (err) {
      setGagal(`Gagal menghapus foto: ${pesanError(err)}`);
    } finally {
      setMenghapus(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Galeri Foto Kelas"
        description={`${rows.length} foto. Foto yang ditambahkan di sini langsung muncul di halaman Galeri publik dan bisa dipilih sebagai foto anggota.`}
        action={
          bolehUbah ? (
            <Button variant="primary" onClick={bukaFormTambah}>
              <Plus className="h-4 w-4" aria-hidden />
              Tambah foto
            </Button>
          ) : undefined
        }
      />

      <SearchInput value={cari} onChange={setCari} placeholder="Cari judul foto..." />

      {memuat && <LoadingSpinner label="Memuat galeri..." />}

      {!memuat && gagal && (
        <div className="glass p-5">
          <p className="font-semibold text-red-600">Galeri gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </div>
      )}

      {!memuat && !gagal && rows.length === 0 && (
        <EmptyState
          icon={<ImageIcon className="h-8 w-8" aria-hidden />}
          title="Belum ada foto di galeri"
          description="Tambah foto kelas langsung dari galeri HP, atau tempel URL https fotonya beserta judul."
          action={
            bolehUbah ? (
              <Button variant="primary" onClick={bukaFormTambah}>
                <Plus className="h-4 w-4" aria-hidden />
                Tambah foto pertama
              </Button>
            ) : undefined
          }
        />
      )}

      {!memuat && !gagal && rows.length > 0 && tersaring.length === 0 && (
        <EmptyState
          icon={<Search className="h-8 w-8" aria-hidden />}
          title="Tidak ada hasil"
          description="Tidak ada foto yang cocok dengan pencarian ini."
        />
      )}

      {!memuat && !gagal && tersaring.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {tersaring.map((foto) => (
            <li key={foto.id} data-item-id={foto.id} className="glass group overflow-hidden">
              <div className="relative aspect-[4/3] overflow-hidden bg-white/40">
                <img
                  src={foto.url}
                  alt={foto.judul ?? 'Foto kelas'}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                {bolehUbah && (
                  <span className="absolute right-2 top-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => bukaFormEdit(foto)}
                      aria-label={`Ubah judul ${foto.judul ?? 'foto'}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/70 bg-white/80 text-[var(--text-muted)] shadow-sm transition hover:bg-white"
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHapusTarget(foto)}
                      aria-label={`Hapus ${foto.judul ?? 'foto'}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/70 bg-white/80 text-red-600 shadow-sm transition hover:bg-white"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </span>
                )}
              </div>
              <p className="px-4 py-3 text-sm font-semibold text-[var(--text)]">
                {foto.judul?.trim() ? foto.judul : 'Tanpa judul'}
              </p>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={modalBuka}
        onClose={() => setModalBuka(false)}
        title={modeEdit ? 'Ubah judul foto' : 'Tambah foto ke galeri'}
      >
        <form onSubmit={(e) => void simpan(e)} className="space-y-4">
          {modeEdit === null && (
            <div>
              <input
                ref={inputFileFotoRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Pilih foto dari galeri HP"
                onChange={(e) => void pilihFotoDariHp(e)}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => inputFileFotoRef.current?.click()}
                disabled={mengunggahFoto}
              >
                <Upload className="h-4 w-4" aria-hidden />
                {mengunggahFoto ? 'Mengunggah foto...' : 'Pilih dari Galeri HP'}
              </Button>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Foto langsung diunggah ke galeri (dikecilkan otomatis, maks 1600px).
              </p>
              {fotoError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                  {fotoError}
                </p>
              )}
              <div className="my-4 flex items-center gap-3" aria-hidden>
                <span className="h-px flex-1 bg-slate-300/70" />
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  atau tempel URL
                </span>
                <span className="h-px flex-1 bg-slate-300/70" />
              </div>
            </div>
          )}
          <div>
            <label htmlFor="galeri-url" className={labelKelas}>URL foto (https)</label>
            <input
              id="galeri-url"
              type="url"
              className={inputKelas}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              disabled={modeEdit !== null}
            />
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {modeEdit
                ? 'URL tidak bisa diubah, supaya foto anggota yang memakai foto ini tidak berubah.'
                : 'Terisi otomatis kalau foto dipilih dari galeri HP di atas.'}
            </p>
          </div>
          {(pratinjauLokal || url.trim().startsWith('https://')) && (
            <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/40">
              <img
                src={pratinjauLokal ?? url.trim()}
                alt="Pratinjau foto"
                className="max-h-56 w-full object-contain"
              />
            </div>
          )}
          <div>
            <label htmlFor="galeri-judul" className={labelKelas}>Judul (opsional)</label>
            <input
              id="galeri-judul"
              className={inputKelas}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Latihan Musik di Studio"
            />
          </div>
          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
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

      <Modal open={hapusTarget !== null} onClose={() => setHapusTarget(null)} title="Hapus foto?">
        <p className="text-sm text-[var(--text-muted)]">
          Foto <strong>{hapusTarget?.judul ?? 'tanpa judul'}</strong> akan dihapus dari galeri.
          Anggota yang memakai foto ini akan kembali memakai avatar inisial.
          Tindakan ini tidak bisa dibatalkan.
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
