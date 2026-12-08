import { defineConfig } from 'vite';

// A relative base lets the built site work from any subpath, such as
// https://<user>.github.io/shogibook/ on GitHub Pages.
export default defineConfig({
  base: './',
});
