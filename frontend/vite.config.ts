import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    port: 5180,
    strictPort: true,
    // Same-origin API calls in development: the refresh cookie stays first-party.
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: false },
      // Live tracking (Socket.IO, websockets)
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
})
