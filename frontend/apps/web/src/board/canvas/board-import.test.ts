import type { ApiClient, Capabilities } from '@cat/api-client';
import { EngineCore, createDocument, createUuidV7Generator } from '@cat/canvas-engine';
import { createPluginRegistry, type CanvasPlugin } from '@cat/canvas-engine/view';
import type { AssetUploader } from '@cat/curriculum';
import { describe, expect, it, vi } from 'vitest';
import { ALL_OFF } from '../../features/features';
import { importDepsFor, importOntoBoard } from './board-import';
import {
  BOARD_PLUGINS,
  enabledKey,
  registerBoardPlugins,
  type BoardPluginEntry,
  type BoardPluginGate,
} from './board-plugins';

const PAGE = '01938a4e-0000-7000-8000-000000000001';
const ASSET = '01938a4e-0000-7000-8000-00000000a551';

function capabilities(pdfImport: boolean): Capabilities {
  return {
    canvasSchemaVersion: 1,
    features: { ai: false, curriculum: false, pdfImport, revisions: false, sharing: false },
    limits: { maxDocumentBytes: 5_000_000, maxImageBytes: 10_000_000, maxPdfBytes: 50_000_000 },
  };
}

const gate = (pdfImport: boolean, teachingTools = false): BoardPluginGate => ({
  flags: { ...ALL_OFF, teachingTools },
  capabilities: capabilities(pdfImport),
});

function engine() {
  return new EngineCore(
    createDocument({
      boardId: '01938a4e-0000-7000-8000-0000000000b0',
      firstPageId: PAGE,
      now: '2026-12-07T09:00:00.000Z',
      background: { color: '#ffffff', pattern: 'none' },
    }),
    { measureText: () => ({ width: 100, height: 24 }) },
    createUuidV7Generator(),
  );
}

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
/** A PNG header claiming the given size (signature and IHDR only). */
const png = (w: number, h: number) =>
  new File(
    [
      new Uint8Array([
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
        ...be32(13),
        0x49,
        0x48,
        0x44,
        0x52,
        ...be32(w),
        ...be32(h),
        8,
        6,
        0,
        0,
        0,
      ]),
    ],
    'diagram.png',
    { type: 'image/png' },
  );

/** Test stand-in for `POST /assets`. */
const uploader = (): AssetUploader & { upload: ReturnType<typeof vi.fn> } => ({
  upload: vi.fn<AssetUploader['upload']>((_file, filename) =>
    Promise.resolve({
      id: ASSET,
      kind: 'IMAGE',
      mimeType: 'image/png',
      byteSize: 100,
      originalFilename: filename,
      pageCount: null,
      width: 800,
      height: 600,
      status: 'READY',
    }),
  ),
});

const view = {
  getViewport: () => ({ x: 100, y: 50, zoom: 2 }),
  getSize: () => ({ width: 1200, height: 800 }),
};
const client = {} as ApiClient;

describe('board plugin registry (CR-A5-11)', () => {
  const plugin = (id: string): CanvasPlugin => ({ id, elementTypes: [] });
  const entries: BoardPluginEntry[] = [
    { id: 'demo/always', enabled: () => true, create: () => plugin('demo/always') },
    {
      id: 'demo/teaching',
      enabled: ({ flags }) => flags.teachingTools,
      create: () => plugin('demo/teaching'),
    },
    {
      id: 'demo/broken',
      enabled: () => true,
      create: () => {
        throw new Error('no renderer');
      },
    },
  ];

  it('registers only the enabled entries, reports a broken one and unregisters them all', () => {
    const registry = createPluginRegistry();
    const registerPlugin = vi.spyOn(registry, 'registerPlugin');
    const onError = vi.fn();
    const off = registerBoardPlugins(registry, entries, gate(false, false), onError);
    expect(registerPlugin.mock.calls.map(([p]) => p.id)).toEqual(['demo/always']);
    expect(onError).toHaveBeenCalledWith('demo/broken', expect.any(Error));

    off();
    // Unregistered: the same plugin registers again without a duplicate error.
    expect(() => registry.registerPlugin(plugin('demo/always'))).not.toThrow();
  });

  it('keys registration on which entries are enabled', () => {
    expect(enabledKey(entries, gate(false, false))).toBe('demo/always demo/broken');
    expect(enabledKey(entries, gate(false, true))).toBe('demo/always demo/teaching demo/broken');
  });

  it('turns on the documents plugin only while the server offers PDF import', () => {
    expect(enabledKey(BOARD_PLUGINS, gate(false))).toBe('');
    expect(enabledKey(BOARD_PLUGINS, gate(true))).toBe('curriculum/documents');
    expect(enabledKey(BOARD_PLUGINS, { flags: ALL_OFF, capabilities: undefined })).toBe('');
  });
});

describe('importing a picture onto the board (CR-A5-11)', () => {
  it('builds the import dependencies for the page on screen and the visible area', () => {
    const e = engine();
    const deps = importDepsFor(e, client, gate(false), PAGE, view, uploader());
    expect(deps).toMatchObject({
      limits: { maxImageBytes: 10_000_000, maxPdfBytes: 50_000_000 },
      target: { pageId: PAGE },
      viewport: { x: 100, y: 50, width: 600, height: 400 },
    });
    expect(deps?.pdfLoader).toBeUndefined();
    expect(importDepsFor(e, client, gate(true), PAGE, view, uploader())?.pdfLoader).toBeTypeOf(
      'function',
    );
    expect(
      importDepsFor(e, client, { flags: ALL_OFF, capabilities: undefined }, PAGE, view),
    ).toBeNull();
  });

  it('uploads a picture and places it on the page as one undo step', async () => {
    const e = engine();
    const up = uploader();
    const deps = importDepsFor(e, client, gate(false), PAGE, view, up);
    const result = await importOntoBoard(e, deps, png(800, 600), 'image');
    expect(result).toMatchObject({ status: 'ready', kind: 'image', filename: 'diagram.png' });
    expect(up.upload).toHaveBeenCalledOnce();
    const images = Object.values(e.doc.elements).filter((el) => el.type === 'image');
    expect(images).toEqual([expect.objectContaining({ pageId: PAGE, assetId: ASSET })]);

    e.commands.undo();
    expect(Object.values(e.doc.elements)).toHaveLength(0);
  });

  it('refuses a PDF from the picture entry before uploading, and changes nothing', async () => {
    const e = engine();
    const up = uploader();
    const pdf = new File(['%PDF-1.7\n'], 'worksheet.pdf', { type: 'application/pdf' });
    const result = await importOntoBoard(
      e,
      importDepsFor(e, client, gate(true), PAGE, view, up),
      pdf,
      'image',
    );
    expect(result).toMatchObject({ status: 'rejected', message: 'Choose a picture.' });
    expect(up.upload).not.toHaveBeenCalled();
    expect(Object.values(e.doc.elements)).toHaveLength(0);
  });

  it('says so when the server limits are not known yet', async () => {
    const result = await importOntoBoard(engine(), null, png(10, 10), 'image');
    expect(result).toMatchObject({ status: 'failed', filename: 'diagram.png' });
  });
});
