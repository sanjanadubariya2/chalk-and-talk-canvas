import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drawingArea, expectSaved, openCanvas, signUp } from '../../support/teacher';

// CR-A5-11 against the REAL backend: "Picture from device" uploads a picture as the teacher's
// asset and places it on the page on screen as one undo step. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/picture-import
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

/** A real PNG: a solid colour, `size` × `size` pixels. */
function solidPng(size: number, [r, g, b]: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(size).fill([r, g, b]).flat())]);
  const pixels = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

interface ServerDoc {
  pageOrder: string[];
  elements: Record<string, { type: string; pageId: string; assetId?: string }>;
}

async function serverDoc(page: Page): Promise<ServerDoc> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDoc;
}

test('a picture from the device is uploaded and placed on the page on screen, with undo', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  // On page 2, to show it goes on the page on screen.
  await page
    .getByRole('group', { name: 'Pages' })
    .getByRole('button', { name: 'Add page' })
    .click();
  await expectSaved(page);
  const second = (await serverDoc(page)).pageOrder[1];
  const before = await drawingArea(page, canvas);

  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('region', { name: 'Insert' })
    .getByRole('button', { name: 'Add Picture from device' })
    .click();
  await (
    await chooser
  ).setFiles({
    name: 'red-square.png',
    mimeType: 'image/png',
    buffer: solidPng(64, [220, 30, 30]),
  });

  await expect(page.getByText('red-square.png is on the board. Undo removes it.')).toBeVisible({
    timeout: 20_000,
  });
  await expectSaved(page);
  const images = Object.values((await serverDoc(page)).elements).filter((e) => e.type === 'image');
  expect(images).toHaveLength(1);
  expect(images[0]?.pageId).toBe(second);
  const asset = await page.request.get(`/api/v1/assets/${images[0]?.assetId ?? ''}`);
  expect(asset.status()).toBe(200);
  // The picture is drawn.
  await expect.poll(async () => (await drawingArea(page, canvas)).equals(before)).toBe(false);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expectSaved(page);
  expect(Object.values((await serverDoc(page)).elements)).toHaveLength(0);
});
