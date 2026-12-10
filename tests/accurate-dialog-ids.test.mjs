import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadComponent } from './helpers/render-component.mjs';

test('dua AccurateNotificationDialog terbuka bersamaan masing-masing dilabeli judulnya sendiri', async () => {
  const Dialog = await loadComponent('src/components/AccurateNotificationDialog.tsx');
  const noop = () => {};
  const html = renderToStaticMarkup(createElement(Fragment, null,
    createElement(Dialog, { open: true, title: 'Tutup Data Baru', onConfirm: noop, onClose: noop }, 'Pesan pertama'),
    createElement(Dialog, { open: true, title: 'Alasan', onConfirm: noop, onClose: noop }, 'Pesan kedua'),
  ));
  const labelledBy = [...html.matchAll(/role="dialog"[^>]*aria-labelledby="([^"]+)"/g)].map(match => match[1]);
  assert.equal(labelledBy.length, 2);
  assert.notEqual(labelledBy[0], labelledBy[1]);
  const titleFor = id => {
    const start = html.indexOf(`<h3 id="${id}"`);
    if (start < 0) return undefined;
    const open = html.indexOf('>', start) + 1;
    return html.slice(open, html.indexOf('</h3>', open));
  };
  assert.equal(titleFor(labelledBy[0]), 'Tutup Data Baru');
  assert.equal(titleFor(labelledBy[1]), 'Alasan');
});
