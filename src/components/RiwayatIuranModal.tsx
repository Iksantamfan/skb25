import { useState } from 'react'
import { History } from 'lucide-react'
import { Badge, Button, Modal } from './ui'
import {
  formatTanggalPanjang,
  labelBulan,
  type RiwayatBulan,
} from '../lib/kas'

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`
}

const BADGE_STATUS: Record<RiwayatBulan['status'], { tone: 'green' | 'amber' | 'red'; teks: string }> = {
  lunas: { tone: 'green', teks: 'LUNAS' },
  cicil: { tone: 'amber', teks: 'CICIL' },
  belum: { tone: 'red', teks: 'BELUM' },
}

/**
 * Modal riwayat pembayaran kas satu anggota, dipakai halaman publik /kas
 * dan admin /dashboard/kas. Data dikelompokkan per bulan (terbaru dulu),
 * dihitung dari kas_transaksi lewat helper riwayatIuran di lib/kas.ts.
 * Admin boleh menghapus satu pembayaran (konfirmasi dua ketuk di baris).
 */
export default function RiwayatIuranModal({
  nama,
  riwayat,
  onClose,
  onHapus,
}: {
  nama: string
  riwayat: RiwayatBulan[]
  onClose: () => void
  onHapus?: (pembayaranId: string, bulan: string, jumlah: number, tanggal: string) => void
}) {
  const [hapusTarget, setHapusTarget] = useState<string | null>(null)

  return (
    <Modal open onClose={onClose} title={`${nama} — Riwayat Pembayaran Kas`}>
      {riwayat.length === 0 ? (
        <p className="py-4 text-center text-sm text-[var(--text-muted)]">
          Belum ada pembayaran kas tercatat untuk {nama}.
        </p>
      ) : (
        <div className="space-y-5">
          {riwayat.map((b) => {
            const badge = BADGE_STATUS[b.status]
            return (
              <section
                key={b.bulan}
                aria-label={`Riwayat ${labelBulan(b.bulan)}`}
                className="rounded-[28px] border border-white/70 bg-white/50 p-4 backdrop-blur"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-[var(--text)]">
                    {labelBulan(b.bulan)}
                  </h3>
                  <Badge tone={badge.tone}>{badge.teks}</Badge>
                </div>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  Total Bayar: <span className="font-semibold text-[var(--text)]">{formatRp(b.total)}</span>
                  {' · '}
                  Nominal: {formatRp(b.nominal)}
                </p>
                {b.tglTerakhir && (
                  <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                    Tgl Terakhir: {formatTanggalPanjang(b.tglTerakhir)}
                  </p>
                )}
                <ul className="mt-3 space-y-2">
                  {b.pembayaran.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2"
                    >
                      <span className="text-sm text-[var(--text)]">
                        {formatTanggalPanjang(p.tanggal)}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-bold whitespace-nowrap text-[var(--text)]">
                          {formatRp(p.jumlah)}
                        </span>
                        {onHapus && (
                          hapusTarget === p.id ? (
                            <>
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => {
                                  setHapusTarget(null)
                                  onHapus(p.id, b.bulan, p.jumlah, p.tanggal)
                                }}
                              >
                                Yakin hapus?
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setHapusTarget(null)}
                              >
                                Batal
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setHapusTarget(p.id)}
                            >
                              Hapus
                            </Button>
                          )
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          <History className="h-4 w-4" aria-hidden />
          Tutup
        </Button>
      </div>
    </Modal>
  )
}
