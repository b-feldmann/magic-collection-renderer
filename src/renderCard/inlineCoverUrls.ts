import { fetchExternalImage } from '../actions/imageActions';
import { getFaceImageSlots, getImageField } from '../utils/cardImages';

type FaceImages = { backFace?: boolean; cover?: string; aftermathCover?: string };

// A capture draws the card through an SVG foreignObject and has to embed every image as data;
// external images whose host sends no CORS headers can't be read that way and come out blank.
// So `url:` covers are fetched up front (through the middleware when needed) and passed in as
// data. An image that can't be loaded at all keeps its URL.
const inlineCoverUrls = async <Face extends FaceImages>(face: Face): Promise<Face> => {
  const inlined = { ...face };
  await Promise.all(
    getFaceImageSlots(Boolean(face.backFace)).map(async slot => {
      const field = getImageField(slot);
      const value = face[field];
      if (!value?.startsWith('url:')) return;
      const url = value.substring(4);
      try {
        inlined[field] = `base64:${await fetchExternalImage(url)}` as Face[typeof field];
      } catch (error) {
        console.warn(`Couldn't load the card image ${url}`, error);
      }
    }),
  );
  return inlined;
};

export default inlineCoverUrls;
