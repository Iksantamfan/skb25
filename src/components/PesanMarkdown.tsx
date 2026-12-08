// Render pesan assistant SKB 25 AI sebagai Markdown + KaTeX.
// Dipakai HANYA untuk pesan assistant — pesan user tetap teks polos.
// HTML mentah TIDAK dirender (tanpa rehype-raw): jawaban model tidak
// bisa menyuntikkan elemen/attribute berbahaya ke halaman.
//
// Model AI (Groq) menulis rumus LaTeX dengan pembatas `\[...\]` dan
// `\(...\)`, sementara remark-math hanya mengenal `$...$` / `$$...$$`.
// Karena itu isi pesan dinormalisasi dulu: `\[...\]` -> `$$...$$`,
// `\(...\)` -> `$...$`. Isi blok kode (```...```) dan kode inline
// (`...`) TIDAK diubah supaya contoh kode LaTeX tetap utuh.
import Markdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

function normalisasiMatematika(teks: string): string {
  const bagian = teks.split(/(```[\s\S]*?```|`[^`\n]*`)/g)
  return bagian
    .map((b, i) => {
      if (i % 2 === 1) return b // segmen kode: biarkan apa adanya
      return b
        // `\[...\]` satu baris akan dibaca remark-math sebagai rumus
        // INLINE kalau tetap satu baris — karena itu dibungkus
        // baris baru supaya jadi rumus display (tengah, di baris
        // sendiri) seperti niat aslinya.
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, isi) => `$$\n${isi.trim()}\n$$`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, isi) => `$${isi}$`)
    })
    .join('')
}

export default function PesanMarkdown({ isi }: { isi: string }) {
  return (
    <div className="pesan-ai">
      <Markdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
        {normalisasiMatematika(isi)}
      </Markdown>
    </div>
  )
}
