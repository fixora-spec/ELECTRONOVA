import { existsSync, readdirSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Las fotos locales de demostración no se distribuyen con el repositorio.
const carpeta = new URL('./public/catalogo/', import.meta.url)
const fotos = existsSync(carpeta) ? readdirSync(carpeta, { withFileTypes: true })
  .filter(f => f.isFile() && /^[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(f.name))
  .map(f => '/catalogo/' + f.name) : []

export default defineConfig({
  define: { 'import.meta.env.FOTOS_CATALOGO': JSON.stringify(fotos) },
  plugins: [react()],
})
