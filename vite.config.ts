import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Domain kustom: https://skb25.my.id (dulu subpath GitHub Pages
// https://iksantamfan.github.io/skb25-demo/, sudah tidak dipakai).
// Deploy WAJIB pakai `npm run build` biasa supaya asset dan basename
// router memakai base root ini.
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
})
