/**
 * TEST-ONLY. Loads the labelled fixtures straight from the AI contract proposal, so tests fail
 * when code and contract drift apart. Never imported by production code.
 */
import { loadContractFixtures } from '../../scripts/contract-fixtures.mjs';
import type { CanvasElement } from '@cat/contracts';
import type { CanvasDocumentView } from '../protocol/canvas-view';

const fixtures = loadContractFixtures();

export function fixtureNames(): string[] {
  return [...fixtures.keys()];
}

export function fixtureText(name: string): string {
  const f = fixtures.get(name);
  if (!f) throw new Error(`no contract fixture named ${name}`);
  return f.body;
}

export function fixtureJson(name: string): unknown {
  return JSON.parse(fixtureText(name));
}

export function isInvalidFixture(name: string): boolean {
  return fixtures.get(name)?.invalid ?? false;
}

export const BOARD_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
export const PAGE_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
export const PAGE_2_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03';
export const STROKE_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';
export const TEXT_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11';

/** The base document from contract §17. */
export function baseDocument(): CanvasDocumentView & { elements: Record<string, CanvasElement> } {
  return {
    boardId: BOARD_ID,
    pageOrder: [PAGE_ID, PAGE_2_ID],
    pages: { [PAGE_ID]: { id: PAGE_ID }, [PAGE_2_ID]: { id: PAGE_2_ID } },
    elements: {
      [STROKE_ID]: {
        id: STROKE_ID,
        type: 'stroke',
        pageId: PAGE_ID,
        index: 'a0',
        x: 120,
        y: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        tool: 'pen',
        points: [0, 0, 0.5, 4.2, 1.1, 0.55, 9.8, 3.0, 0.6],
        color: '#FFFFFF',
        size: 4,
        smoothing: 0.5,
        isComplete: true,
      },
      [TEXT_ID]: {
        id: TEXT_ID,
        type: 'text',
        pageId: PAGE_ID,
        index: 'a1',
        x: 120,
        y: 200,
        rotation: 0,
        opacity: 1,
        locked: false,
        text: { paragraphs: [{ runs: [{ text: '3/4 + 1/8' }] }] },
        width: null,
        fontFamily: 'sans',
        fontSize: 32,
        color: '#FFFFFF',
        align: 'left',
      },
    },
  };
}

/** Splits a string into random chunks (deterministic for a seed). */
export function randomChunks(text: string, seed: number): string[] {
  let s = seed >>> 0 || 1;
  const rand = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    const n = 1 + Math.floor(rand() * 40);
    chunks.push(text.slice(i, i + n));
    i += n;
  }
  return chunks;
}

/** Splits UTF-8 bytes into random chunks, so multi-byte sequences are cut. */
export function randomByteChunks(text: string, seed: number): Uint8Array[] {
  const bytes = new TextEncoder().encode(text);
  return randomChunks('x'.repeat(bytes.length), seed).reduce<{ out: Uint8Array[]; at: number }>(
    (acc, c) => {
      acc.out.push(bytes.slice(acc.at, acc.at + c.length));
      acc.at += c.length;
      return acc;
    },
    { out: [], at: 0 },
  ).out;
}
