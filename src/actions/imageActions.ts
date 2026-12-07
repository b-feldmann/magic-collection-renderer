import axios from 'axios';

import { Action, ImageActionType, ImagePayload } from '../reducer';

import CardInterface from '../interfaces/CardInterface';
import { getAccessToken } from '../utils/accessService';
import { CardImageSlot, getCardImage } from '../utils/cardImages';
import { getCoverFileName } from '../utils/cover';
import { staticAntd } from '../utils/staticAntd';

const MIDDLEWARE_ENDPOINT = import.meta.env.PROD ? '/images' : 'http://localhost:8080/images';

// Every store update re-sorts the collection and re-renders its consumers, so
// images arriving close together (a screen full of cells) share one update.
const IMAGE_BATCH_WINDOW_MS = 50;
const loadedImages = new WeakMap<(value: Action) => void, ImagePayload[]>();

const queueLoadedImage = (dispatch: (value: Action) => void, image: ImagePayload) => {
  const queued = loadedImages.get(dispatch);
  if (queued) {
    queued.push(image);
    return;
  }

  const images = [image];
  loadedImages.set(dispatch, images);
  setTimeout(() => {
    loadedImages.delete(dispatch);
    dispatch({ type: ImageActionType.ReadImages, payload: { images } });
  }, IMAGE_BATCH_WINDOW_MS);
};

export const getImage = (
  dispatch: (value: Action) => void,
  card: CardInterface,
  face: CardImageSlot,
) => {
  const args = { params: { accessKey: getAccessToken(), cardUuid: card.uuid, face } };
  axios
    .get(MIDDLEWARE_ENDPOINT, args)
    .then(result => {
      if (!result.data?.base64) return;

      // The file name persisted on the card's cover (`loading:<name>`) is
      // re-attached so the editor keeps showing it after a reload.
      queueLoadedImage(dispatch, {
        base64: result.data.base64,
        name: getCoverFileName(getCardImage(card, face)),
        face,
        cardUuid: card.uuid,
      });
    })
    .catch(_error => {
      staticAntd.message.error("Couldn't load the card image.");
    });
};

// Image data of an uploaded cover without putting it into the store (exports
// that render many cards once don't need to keep every image around).
export const fetchCoverImage = async (cardUuid: string, face: CardImageSlot): Promise<string> => {
  const result = await axios.get(MIDDLEWARE_ENDPOINT, {
    params: { accessKey: getAccessToken(), cardUuid, face },
  });
  if (!result.data?.base64) throw new Error(`No image stored for card ${cardUuid}, face ${face}`);
  return result.data.base64;
};

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });

const fetchImageBlob = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, init);
  const blob = await response.blob();
  if (!response.ok || !blob.type.startsWith('image/')) {
    throw new Error(`Couldn't load the image ${url} (${response.status})`);
  }
  return blob;
};

// An external cover image as a data URL. The browser can show an image from any host, but a card
// capture (PNG/PDF export) can only include its pixels when the host allows it with CORS headers;
// hosts that don't are fetched through the middleware instead.
export const fetchExternalImage = async (url: string): Promise<string> => {
  let blob: Blob;
  try {
    blob = await fetchImageBlob(url, { mode: 'cors' });
  } catch {
    const params = new URLSearchParams({ accessKey: getAccessToken() ?? '', url });
    blob = await fetchImageBlob(`${MIDDLEWARE_ENDPOINT}/proxy?${params}`);
  }
  return blobToDataUrl(blob);
};

export const createImage = (
  dispatch: (value: Action) => void,
  base64: string,
  name: string,
  card: CardInterface,
  face: CardImageSlot,
) => {
  const args = { accessKey: getAccessToken(), base64, cardUuid: card.uuid, face };

  return axios
    .post(MIDDLEWARE_ENDPOINT, args)
    .then(() => {
      dispatch({
        type: ImageActionType.ReadImage,
        payload: { base64, name, face, cardUuid: card.uuid },
      });
    })
    .catch(error => {
      staticAntd.message.error("Couldn't create the image. Please try again.");
      throw error;
    });
};
