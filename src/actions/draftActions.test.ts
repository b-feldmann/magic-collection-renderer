import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { fetchDraftRoom, updateDraftRoom } from './draftActions';
import { createLobby, SharedDraft, SharedDraftError } from '../utils/sharedDraft';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    isAxiosError: (error: { isAxiosError?: boolean }) => !!error?.isAxiosError,
  },
}));
vi.mock('../utils/accessService', () => ({ getAccessToken: () => 'token' }));

const httpError = (status: number, data?: unknown) => ({
  isAxiosError: true,
  response: { status, data },
});

const room = (version: number, names: string[]): SharedDraft => ({
  ...createLobby({ id: 'host', name: 'Host' }),
  seats: names.map(name => ({ id: name, name, bot: false })),
  code: 'ABCDEF',
  version,
});

const addSeat = (name: string) => (current: SharedDraft) => ({
  ...current,
  seats: [...current.seats, { id: name, name, bot: false }],
});

describe('shared draft room requests', () => {
  beforeEach(() => vi.clearAllMocks());

  it('applies a change again to the room another player saved first', async () => {
    const newer = room(2, ['Host', 'Ann']);
    vi.mocked(axios.put)
      .mockRejectedValueOnce(httpError(409, { draft: newer }))
      .mockImplementationOnce(async (_url, body) => ({
        data: { draft: { ...(body as { draft: SharedDraft }).draft, version: 3 } },
      }));

    const saved = await updateDraftRoom('ABCDEF', addSeat('Ben'), room(1, ['Host']));

    expect(saved.seats.map(seat => seat.name)).toEqual(['Host', 'Ann', 'Ben']);
    expect(vi.mocked(axios.put).mock.calls[1][1]).toMatchObject({
      accessKey: 'token',
      draft: { version: 2 },
    });
  });

  it('saves nothing when the change leaves the room as it is', async () => {
    const current = room(1, ['Host']);

    await expect(updateDraftRoom('ABCDEF', same => same, current)).resolves.toBe(current);
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('explains a missing room', async () => {
    vi.mocked(axios.get).mockRejectedValueOnce(httpError(404));

    const fetching = fetchDraftRoom('nope22');

    await expect(fetching).rejects.toBeInstanceOf(SharedDraftError);
    await expect(fetching).rejects.toThrow('There is no draft with this code');
  });
});
