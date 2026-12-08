import { defineConfig } from 'vite';

// The engine needs SharedArrayBuffer, which browsers only allow on
// cross-origin isolated pages. The dev and preview servers send the headers
// directly; on GitHub Pages, public/coi-serviceworker.min.js adds them.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// A relative base lets the built site work from any subpath, such as
// https://<user>.github.io/shogibook/ on GitHub Pages.
export default defineConfig({
  base: './',
  server: { headers: isolation },
  preview: { headers: isolation },
});
