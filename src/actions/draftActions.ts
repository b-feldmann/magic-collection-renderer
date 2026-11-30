import axios from 'axios';
import { getAccessToken } from '../utils/accessService';
import { SharedDraft, SharedDraftData, SharedDraftError } from '../utils/sharedDraft';

const MIDDLEWARE_ENDPOINT = import.meta.env.PROD ? '/drafts' : 'http://localhost:8080/drafts';

// Several players change a room at the same time; a few retries settle any realistic race.
const MAX_UPDATE_ATTEMPTS = 8;

const statusOf = (error: unknown) =>
  axios.isAxiosError(error) ? error.response?.status : undefined;

const roomUrl = (code: string) => `${MIDDLEWARE_ENDPOINT}/${encodeURIComponent(code.trim())}`;

const notFound = () =>
  new SharedDraftError(
    'There is no draft with this code. Rooms are deleted 12 hours after the last change and 15 minutes after the draft ends.',
  );

export const createDraftRoom = async (draft: SharedDraftData): Promise<SharedDraft> => {
  const result = await axios.post(MIDDLEWARE_ENDPOINT, { accessKey: getAccessToken(), draft });
  return result.data.draft;
};

export const fetchDraftRoom = async (code: string): Promise<SharedDraft> => {
  try {
    const result = await axios.get(roomUrl(code), { params: { accessKey: getAccessToken() } });
    return result.data.draft;
  } catch (error) {
    if (statusOf(error) === 404) throw notFound();
    throw error;
  }
};

/**
 * Applies `change` to the room and saves it. When another player saved first, the change is
 * applied again to their version, so it always builds on the current room.
 */
export const updateDraftRoom = async (
  code: string,
  change: (current: SharedDraft) => SharedDraft,
  current?: SharedDraft,
): Promise<SharedDraft> => {
  let room = current ?? (await fetchDraftRoom(code));
  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
    const next = change(room);
    if (next === room) return room;
    try {
      const result = await axios.put(roomUrl(code), { accessKey: getAccessToken(), draft: next });
      return result.data.draft;
    } catch (error) {
      const status = statusOf(error);
      if (status === 404) throw notFound();
      if (status !== 409 || !axios.isAxiosError(error)) throw error;
      room = error.response?.data?.draft ?? (await fetchDraftRoom(code));
    }
  }
  throw new SharedDraftError('Too many players changed the draft at once. Please try again.');
};
