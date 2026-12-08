import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, BookOpen, CalendarClock, ClipboardCheck, FileQuestion, Presentation, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { kirimNotifPaksa } from '../lib/push';
import { can, useRoles } from '../lib/roles';
import { Badge, Button, Card, EmptyState, LoadingSpinner, Modal, PageHeader, Peringatan } from '../components/ui';
import type { Acara, KelompokPresentasi, Kuis, Materi, Tugas } from '../lib/types';

function pesanError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Terjadi kesalahan.';
}

function formatTanggal(iso: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatDeadline(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

type TargetHapus = { jenis: 'tugas' | 'materi' | 'presentasi' | 'acara' | 'kuis'; id: string; judul: string; fileUrl: string | null };

const TABEL_ARSIP: Record<TargetHapus['jenis'], string> = {
  tugas: 'tugas',
  materi: 'materi',
  presentasi: 'kelompok_presentasi',
  acara: 'acara',
  kuis: 'kuis',
};

export default function ArsipPage() {
  const roles = useRoles();
  const bolehTugas = can(roles, 'tugas');
  const bolehMateri = can(roles, 'materi');
  const bolehAcara = can(roles, 'acara');
  const bolehKuis = can(roles, 'kuis');
  // Pulihkan/hapus kelompok presentasi hanya sekretaris (v10.29, T10):
  // RLS kelompok_presentasi sekretaris saja, ketua yang menekan tombolnya
  // akan 403 — jadi tombolnya disembunyikan untuk ketua.
  const bolehPresentasi = can(roles, 'kelompok_presentasi');

  const [tugas, setTugas] = useState<Tugas[]>([]);
  const [materi, setMateri] = useState<Materi[]>([]);
  const [acara, setAcara] = useState<Acara[]>([]);
  const [kuis, setKuis] = useState<Kuis[]>([]);
  const [presentasi, setPresentasi] = useState<KelompokPresentasi[]>([]);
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
  const [memproses, setMemproses] = useState(false);
  const [hapusTarget, setHapusTarget] = useState<TargetHapus | null>(null);
  // Peringatan bila pulihkan berhasil tapi push notifikasi gagal.
  const [peringatanNotif, setPeringatanNotif] = useState<string | null>(null);

  const muat = useCallback(async () => {
    const pertama = !sudahMuat.current;
    if (pertama) setMemuat(true);
    setGagal(null);
    const [tugasRes, materiRes, acaraRes, kuisRes, presentasiRes] = await Promise.all([
      supabase
        .from('tugas')
        .select('id, judul, mapel, deskripsi, deadline, created_at, created_by, diarsipkan, diarsipkan_pada')
        .eq('diarsipkan', true)
        .order('diarsipkan_pada', { ascending: false }),
      supabase
        .from('materi')
        .select('id, mapel, judul, jenis, file_url, link_url, created_at, created_by, diarsipkan, diarsipkan_pada')
        .eq('diarsipkan', true)
        .order('diarsipkan_pada', { ascending: false }),
      supabase
        .from('acara')
        .select('id, judul, deskripsi, tanggal_mulai, tanggal_selesai, lokasi, dibuat_oleh, created_at, diarsipkan, diarsipkan_pada')
        .eq('diarsipkan', true)
        .order('diarsipkan_pada', { ascending: false }),
      supabase
        .from('kuis')
        .select('id, judul, mapel, deskripsi, dibuat_oleh, aktif, created_at, diarsipkan, diarsipkan_pada')
        .eq('diarsipkan', true)
        .order('diarsipkan_pada', { ascending: false }),
      supabase
        .from('kelompok_presentasi')
        .select('id, nama, anggota, mapel, judul, tanggal, status, urutan, diarsipkan, diarsipkan_pada, created_at, created_by')
        .eq('diarsipkan', true)
        .order('diarsipkan_pada', { ascending: false }),
    ]);
    if (tugasRes.error) {
      setGagal(`Gagal memuat arsip tugas: ${pesanError(tugasRes.error)}`);
    } else {
      setTugas((tugasRes.data ?? []) as Tugas[]);
    }
    if (materiRes.error) {
      setGagal((lama) => (lama ? `${lama} ` : '') + `Gagal memuat arsip materi: ${pesanError(materiRes.error)}`);
    } else {
      setMateri((materiRes.data ?? []) as Materi[]);
    }
    if (acaraRes.error) {
      setGagal((lama) => (lama ? `${lama} ` : '') + `Gagal memuat arsip acara: ${pesanError(acaraRes.error)}`);
    } else {
      setAcara((acaraRes.data ?? []) as Acara[]);
    }
    if (kuisRes.error) {
      setGagal((lama) => (lama ? `${lama} ` : '') + `Gagal memuat arsip kuis: ${pesanError(kuisRes.error)}`);
    } else {
      setKuis((kuisRes.data ?? []) as Kuis[]);
    }
    if (presentasiRes.error) {
      setGagal((lama) => (lama ? `${lama} ` : '') + `Gagal memuat arsip presentasi: ${pesanError(presentasiRes.error)}`);
    } else {
      setPresentasi((presentasiRes.data ?? []) as KelompokPresentasi[]);
    }
    setMemuat(false);
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const pulihkan = async (jenis: TargetHapus['jenis'], id: string, judul: string) => {
    setMemproses(true);
    setPesan(null);
    setPeringatanNotif(null);
    const { error } = await supabase
      .from(TABEL_ARSIP[jenis])
      .update({ diarsipkan: false, diarsipkan_pada: null })
      .eq('id', id);
    if (error) {
      setPesan(`Gagal memulihkan "${judul}": ${pesanError(error)}`);
    } else {
      // Notifikasi paksa (v10.20): pulihkan = konten tampil lagi di publik.
      // Presentasi tidak termasuk (bukan dari 6 jenis yang diminta).
      if (jenis === 'tugas' || jenis === 'materi' || jenis === 'acara' || jenis === 'kuis') {
        const hasilNotif = await kirimNotifPaksa({
          title:
            jenis === 'tugas'
              ? `Tugas dipulihkan: ${judul}`
              : jenis === 'materi'
                ? `Materi dipulihkan: ${judul}`
                : jenis === 'acara'
                  ? `Acara dipulihkan: ${judul}`
                  : `Kuis dipulihkan: ${judul}`,
          body: 'Tampil lagi di halaman publik.',
          url: jenis === 'tugas' ? '/tugas' : jenis === 'materi' ? '/materi' : jenis === 'acara' ? '/acara' : '/kuis',
        });
        if (hasilNotif === 'gagal') {
          setPeringatanNotif(
            `"${judul}" dipulihkan, tapi notifikasi gagal terkirim ke HP siswa.`,
          );
        }
      }
      setPesan(`"${judul}" dipulihkan dan tampil lagi di halaman publik.`);
      await muat();
    }
    setMemproses(false);
  };

  const hapusPermanen = async () => {
    if (!hapusTarget) return;
    setMemproses(true);
    try {
      const { error } = await supabase.from(TABEL_ARSIP[hapusTarget.jenis]).delete().eq('id', hapusTarget.id);
      if (error) throw error;
      if (hapusTarget.jenis === 'materi' && hapusTarget.fileUrl) {
        const bagian = hapusTarget.fileUrl.split('/materi/');
        if (bagian.length > 1) {
          await supabase.storage.from('materi').remove([decodeURIComponent(bagian[1])]);
        }
      }
      setPesan(`"${hapusTarget.judul}" dihapus permanen dari Arsip.`);
      setHapusTarget(null);
      await muat();
    } catch (err) {
      setPesan(`Gagal menghapus permanen: ${pesanError(err)}`);
    } finally {
      setMemproses(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Arsip"
        description="Tugas, materi, acara, kuis, dan kelompok presentasi yang dihapus dari halaman kelola — tersembunyi dari halaman publik, bisa dipulihkan atau dihapus permanen dari sini."
      />

      {pesan && (
        <p role="alert" className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-800">
          {pesan}
        </p>
      )}

      {peringatanNotif && <Peringatan>{peringatanNotif}</Peringatan>}

      {memuat && <LoadingSpinner label="Memuat arsip..." />}

      {!memuat && gagal && (
        <Card className="p-5">
          <p className="font-semibold text-red-600">Arsip gagal dimuat</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{gagal}</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => void muat()}>
              Coba lagi
            </Button>
          </div>
        </Card>
      )}

      {!memuat && !gagal && tugas.length === 0 && materi.length === 0 && acara.length === 0 && kuis.length === 0 && presentasi.length === 0 && (
        <EmptyState
          icon={<Archive className="h-8 w-8" aria-hidden />}
          title="Arsip masih kosong"
          description="Tugas, materi, acara, kuis, atau kelompok presentasi yang dihapus dari halaman kelola akan masuk ke sini."
        />
      )}

      {!memuat && !gagal && tugas.length > 0 && (
        <section aria-label="Arsip tugas">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <ClipboardCheck className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Tugas ({tugas.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {tugas.map((item) => (
              <li key={item.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-[var(--text)]">{item.judul}</h3>
                      <p className="mt-1 text-sm font-medium text-[var(--teal)]">{item.mapel}</p>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Deadline: {formatDeadline(item.deadline)} · Diarsipkan {formatTanggal(item.diarsipkan_pada)}
                      </p>
                    </div>
                    {bolehTugas && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => void pulihkan('tugas', item.id, item.judul)}
                          disabled={memproses}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden />
                          Pulihkan
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setHapusTarget({ jenis: 'tugas', id: item.id, judul: item.judul, fileUrl: null })}
                          aria-label={`Hapus permanen ${item.judul}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!memuat && !gagal && materi.length > 0 && (
        <section aria-label="Arsip materi">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <BookOpen className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Materi ({materi.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {materi.map((item) => (
              <li key={item.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-[var(--text)]">{item.judul}</h3>
                      <p className="mt-1 text-sm font-medium text-[var(--teal)]">{item.mapel}</p>
                      <p className="mt-1.5">
                        <Badge tone={item.jenis === 'link' ? 'amber' : 'blue'}>
                          {item.jenis === 'link' ? 'Tautan' : 'File'}
                        </Badge>
                      </p>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Diarsipkan {formatTanggal(item.diarsipkan_pada)}
                      </p>
                    </div>
                    {bolehMateri && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => void pulihkan('materi', item.id, item.judul)}
                          disabled={memproses}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden />
                          Pulihkan
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setHapusTarget({ jenis: 'materi', id: item.id, judul: item.judul, fileUrl: item.file_url })}
                          aria-label={`Hapus permanen ${item.judul}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!memuat && !gagal && acara.length > 0 && (
        <section aria-label="Arsip acara">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <CalendarClock className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Acara ({acara.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {acara.map((item) => (
              <li key={item.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-[var(--text)]">{item.judul}</h3>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        {formatTanggal(item.tanggal_mulai.slice(0, 10))}
                        {item.lokasi ? ` · ${item.lokasi}` : ''}
                      </p>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Diarsipkan {formatTanggal(item.diarsipkan_pada)}
                      </p>
                    </div>
                    {bolehAcara && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => void pulihkan('acara', item.id, item.judul)}
                          disabled={memproses}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden />
                          Pulihkan
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setHapusTarget({ jenis: 'acara', id: item.id, judul: item.judul, fileUrl: null })}
                          aria-label={`Hapus permanen ${item.judul}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!memuat && !gagal && kuis.length > 0 && (
        <section aria-label="Arsip kuis">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <FileQuestion className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Kuis ({kuis.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {kuis.map((item) => (
              <li key={item.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-[var(--text)]">{item.judul}</h3>
                      <p className="mt-1 text-sm font-medium text-[var(--teal)]">{item.mapel}</p>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Diarsipkan {formatTanggal(item.diarsipkan_pada)}
                      </p>
                    </div>
                    {bolehKuis && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => void pulihkan('kuis', item.id, item.judul)}
                          disabled={memproses}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden />
                          Pulihkan
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setHapusTarget({ jenis: 'kuis', id: item.id, judul: item.judul, fileUrl: null })}
                          aria-label={`Hapus permanen ${item.judul}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!memuat && !gagal && presentasi.length > 0 && (
        <section aria-label="Arsip presentasi">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <Presentation className="h-5 w-5 text-[var(--teal)]" aria-hidden />
            Presentasi ({presentasi.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {presentasi.map((item) => (
              <li key={item.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-[var(--text)]">{item.nama}</h3>
                      <p className="mt-1 text-sm font-medium text-[var(--teal)]">{item.mapel}</p>
                      {item.judul ? (
                        <p className="mt-1 text-sm text-[var(--text)]">{item.judul}</p>
                      ) : null}
                      {item.anggota ? (
                        <p className="mt-1 text-sm text-[var(--text-muted)]">{item.anggota}</p>
                      ) : null}
                      <p className="mt-1.5">
                        <Badge tone={item.status === 'sudah' ? 'green' : 'slate'}>
                          {item.status === 'sudah' ? 'Sudah tampil' : 'Belum tampil'}
                        </Badge>
                      </p>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Diarsipkan {formatTanggal(item.diarsipkan_pada)}
                      </p>
                    </div>
                    {bolehPresentasi && (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => void pulihkan('presentasi', item.id, item.nama)}
                          disabled={memproses}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden />
                          Pulihkan
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setHapusTarget({ jenis: 'presentasi', id: item.id, judul: item.nama, fileUrl: null })}
                          aria-label={`Hapus permanen ${item.nama}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                        </Button>
                      </span>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal
        open={hapusTarget !== null}
        onClose={() => setHapusTarget(null)}
        title="Hapus permanen?"
      >
        <p className="text-sm text-[var(--text-muted)]">
          <strong>{hapusTarget?.judul}</strong> akan dihapus permanen dari Arsip beserta
          filenya (bila ada). Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setHapusTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" onClick={() => void hapusPermanen()} disabled={memproses}>
            {memproses ? 'Menghapus...' : 'Hapus permanen'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
