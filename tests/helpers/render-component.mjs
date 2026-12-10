import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const EXTERNALS = ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react', 'react-router-dom'];

/**
 * Bundel satu komponen TSX (dependensi lokal ikut dibundel, paket npm tetap
 * eksternal) lalu render ke HTML statis. Dipakai tes perilaku render tanpa browser.
 */
export const loadComponent = async (path, exportName = 'default') => {
  const entry = new URL(`../../${path}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const bundle = buildSync({
    entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic',
    external: EXTERNALS, loader: { '.css': 'empty' },
  });
  let code = bundle.outputFiles[0].text;
  for (const name of EXTERNALS) code = code.replaceAll(`from "${name}"`, `from ${JSON.stringify(import.meta.resolve(name))}`);
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return module[exportName];
};

export const render = (Component, props, ...children) => renderToStaticMarkup(createElement(Component, props, ...children));
