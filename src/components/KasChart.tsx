import { motion, useReducedMotion } from 'framer-motion';

export interface BulanKas {
  label: string;
  masuk: number;
  keluar: number;
}

interface KasChartProps {
  data: BulanKas[];
}

function formatRp(nilai: number): string {
  return `Rp${nilai.toLocaleString('id-ID')}`;
}

export default function KasChart({ data }: KasChartProps) {
  const kurangiGerak = useReducedMotion();
  const maks = Math.max(1, ...data.flatMap((d) => [d.masuk, d.keluar]));

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--text-muted)] ">
        Belum ada data transaksi untuk grafik.
      </p>
    );
  }

  return (
    <div>
      <div className="flex items-end gap-3 sm:gap-5" role="img" aria-label="Grafik batang pemasukan dan pengeluaran per bulan">
        {data.map((d) => (
          <div key={d.label} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <div className="flex h-44 w-full items-end justify-center gap-1.5 sm:gap-2.5">
              <motion.div
                className="w-6 rounded-t-lg bg-sky-500 sm:w-8"
                title={`Pemasukan ${d.label}: ${formatRp(d.masuk)}`}
                initial={{ height: 0 }}
                whileInView={{ height: `${Math.max(d.masuk > 0 ? 4 : 0, (d.masuk / maks) * 100)}%` }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: kurangiGerak ? 0 : 0.7, ease: 'easeOut' }}
              />
              <motion.div
                className="w-6 rounded-t-lg bg-red-400 sm:w-8"
                title={`Pengeluaran ${d.label}: ${formatRp(d.keluar)}`}
                initial={{ height: 0 }}
                whileInView={{ height: `${Math.max(d.keluar > 0 ? 4 : 0, (d.keluar / maks) * 100)}%` }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: kurangiGerak ? 0 : 0.7, ease: 'easeOut', delay: 0.1 }}
              />
            </div>
            <p className="truncate text-xs font-medium text-[var(--text-muted)] ">{d.label}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-white/60 pt-3 text-sm text-[var(--text-muted)] ">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-sky-500" aria-hidden />
          Pemasukan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-red-400" aria-hidden />
          Pengeluaran
        </span>
        <span className="ml-auto">
          Tertinggi: {formatRp(maks)}
        </span>
      </div>
    </div>
  );
}
