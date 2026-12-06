import { describe, expect, it } from 'vitest';
import { isGalleryLocation } from './gallery-route';

describe('dev gallery route', () => {
  it('matches /dev/ui and #dev-ui only', () => {
    expect(isGalleryLocation({ pathname: '/dev/ui', hash: '' })).toBe(true);
    expect(isGalleryLocation({ pathname: '/dev/ui/', hash: '' })).toBe(true);
    expect(isGalleryLocation({ pathname: '/', hash: '#dev-ui' })).toBe(true);
    expect(isGalleryLocation({ pathname: '/', hash: '' })).toBe(false);
    expect(isGalleryLocation({ pathname: '/dev/uix', hash: '' })).toBe(false);
  });
});
