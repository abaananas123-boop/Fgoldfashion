import { createContext, useContext } from 'react';

export interface PreviewMediaItem {
  src: string;
  alt?: string;
}

export interface OpenImagePreviewOptions {
  src: string;
  alt?: string;
  items?: PreviewMediaItem[];
  initialIndex?: number;
}

export interface ImagePreviewContextValue {
  openImagePreview: (options: OpenImagePreviewOptions) => void;
  closeImagePreview: () => void;
}

export const ImagePreviewContext =
  createContext<ImagePreviewContextValue | null>(null);

export function useImagePreview(): ImagePreviewContextValue {
  const ctx = useContext(ImagePreviewContext);
  if (!ctx) {
    return {
      openImagePreview: () => {},
      closeImagePreview: () => {},
    };
  }
  return ctx;
}
