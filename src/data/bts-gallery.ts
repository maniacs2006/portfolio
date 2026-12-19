export interface BtsPhotoItem {
  id: string;
  src: string;
  title: string;
  caption: string;
  phase: string;
  year: number;
  filmRef: string;
  downloadName: string;
}

// Placeholder empty array until authentic behind-the-scenes photos are provided.
export const BTS_GALLERY_PHOTOS: BtsPhotoItem[] = [];
