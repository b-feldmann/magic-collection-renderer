import { afterEach, describe, expect, it, vi } from 'vitest';

const { fetchExternalImage } = vi.hoisted(() => ({
  fetchExternalImage: vi.fn(async (url: string) => `data:image/png;base64,${btoa(url)}`),
}));
vi.mock('../actions/imageActions', () => ({ fetchExternalImage }));

import inlineCoverUrls from './inlineCoverUrls';

afterEach(() => {
  vi.clearAllMocks();
});

describe('inlineCoverUrls', () => {
  it("replaces the face's URL covers with their image data", async () => {
    const face = await inlineCoverUrls({
      name: 'Art',
      cover: 'url:https://example.com/a.png',
      aftermathCover: 'url:https://example.com/b.png',
    });

    expect(fetchExternalImage.mock.calls.map(([url]) => url)).toEqual([
      'https://example.com/a.png',
      'https://example.com/b.png',
    ]);
    expect(face).toEqual({
      name: 'Art',
      cover: `base64:data:image/png;base64,${btoa('https://example.com/a.png')}`,
      aftermathCover: `base64:data:image/png;base64,${btoa('https://example.com/b.png')}`,
    });
  });

  it('leaves uploaded and empty covers alone', async () => {
    const face = { cover: 'base64:a.png|data:image/png;base64,abc', aftermathCover: '' };
    expect(await inlineCoverUrls(face)).toEqual(face);
    expect(fetchExternalImage).not.toHaveBeenCalled();
  });

  it('keeps the URL when the image cannot be loaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchExternalImage.mockRejectedValueOnce(new Error('blocked'));
    const face = await inlineCoverUrls({ cover: 'url:https://example.com/a.png' });
    expect(face.cover).toBe('url:https://example.com/a.png');
  });
});
