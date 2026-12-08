import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { MessageCircle, Phone, RotateCw } from 'lucide-react';

interface FlipCardProps {
  nama: string;
  jabatan: string;
  fotoUrl?: string | null;
  noHp?: string | null;
}

function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  if (kata.length === 0) return '?';
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase();
  return (kata[0][0] + kata[1][0]).toUpperCase();
}

function nomorWa(noHp: string): string {
  const angka = noHp.replace(/\D/g, '');
  if (angka.startsWith('0')) return `62${angka.slice(1)}`;
  return angka;
}

export default function FlipCard({ nama, jabatan, fotoUrl, noHp }: FlipCardProps) {
  const [terbalik, setTerbalik] = useState(false);
  const kurangiGerak = useReducedMotion();

  const balik = () => setTerbalik((v) => !v);

  const tekanTombol = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      balik();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Kartu ${nama}, ketuk untuk membalik`}
      onClick={balik}
      onKeyDown={tekanTombol}
      className="h-64 cursor-pointer select-none outline-none [perspective:1000px] focus-visible:ring-2 focus-visible:ring-sky-600 rounded-[20px]"
    >
      <motion.div
        className="relative h-full w-full [transform-style:preserve-3d]"
        animate={{ rotateY: terbalik ? 180 : 0 }}
        transition={{ duration: kurangiGerak ? 0 : 0.5, ease: 'easeInOut' }}
      >
        {/* Depan */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 glass p-5 text-center [backface-visibility:hidden] ">
          {fotoUrl ? (
            <img
              src={fotoUrl}
              alt={`Foto ${nama}`}
              className="h-20 w-20 rounded-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-sky-600 text-2xl font-bold text-white">
              {inisial(nama)}
            </span>
          )}
          <div>
            <p className="text-base font-bold text-[var(--text)] ">{nama}</p>
            <p className="mt-1 text-sm text-[var(--text-muted)] ">{jabatan || 'Anggota'}</p>
          </div>
          <span className="mt-1 inline-flex items-center gap-1 text-sm text-[var(--text-muted)] ">
            <RotateCw className="h-3.5 w-3.5" aria-hidden />
            Ketuk untuk membalik
          </span>
        </div>

        {/* Belakang */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[20px] border border-sky-600/30 bg-emerald-50 p-5 text-center shadow-sm [backface-visibility:hidden] [transform:rotateY(180deg)] ">
          <p className="text-base font-bold text-[var(--text)] ">{nama}</p>
          <p className="text-sm text-[var(--text-muted)] ">{jabatan || 'Anggota'}</p>
          {noHp ? (
            <>
              <p className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text)] ">
                <Phone className="h-4 w-4 text-sky-600" aria-hidden />
                {noHp}
              </p>
              <a
                href={`https://wa.me/${nomorWa(noHp)}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700"
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                Hubungi via WhatsApp
              </a>
            </>
          ) : (
            <p className="text-sm text-[var(--text-muted)] ">
              Nomor HP belum diisi.
            </p>
          )}
          <span className="mt-1 inline-flex items-center gap-1 text-sm text-[var(--text-muted)] ">
            <RotateCw className="h-3.5 w-3.5" aria-hidden />
            Ketuk untuk kembali
          </span>
        </div>
      </motion.div>
    </div>
  );
}
