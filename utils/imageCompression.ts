/**
 * Image compression utility for task images
 * Compresses and resizes images to optimize storage and loading time
 */

export interface CompressedImage {
  blob: Blob;
  mimeType: string;
  extension: string;
  url: string; // Data URL for preview
}

/**
 * Compresses and resizes an image file
 * @param file - The image file to compress
 * @param maxWidth - Maximum width (default: 1200px)
 * @param maxHeight - Maximum height (default: 1200px)
 * @param quality - Compression quality 0-1 (default: 0.85)
 * @returns Promise with compressed image data
 */
export const compressAndResizeImage = (
  file: File,
  maxWidth: number = 1200,
  maxHeight: number = 1200,
  quality: number = 0.85
): Promise<CompressedImage> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      const img = new Image();
      
      img.onload = () => {
        // Check WebP support
        const supportsWebP = document.createElement('canvas').toDataURL('image/webp').indexOf('data:image/webp') === 0;
        
        // Calculate new dimensions maintaining aspect ratio
        let width = img.width;
        let height = img.height;
        
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = width * ratio;
          height = height * ratio;
        }
        
        // Create canvas and draw resized image
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }
        
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);
        
        // Use WebP if supported, otherwise JPEG
        const mimeType = supportsWebP ? 'image/webp' : 'image/jpeg';
        const extension = supportsWebP ? 'webp' : 'jpg';
        
        // Create data URL for preview
        const dataUrl = canvas.toDataURL(mimeType, quality);
        
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({
                blob,
                mimeType,
                extension,
                url: dataUrl,
              });
            } else {
              reject(new Error('Blob creation failed'));
            }
          },
          mimeType,
          quality
        );
      };
      
      img.onerror = () => reject(new Error('Image load error'));
      img.src = e.target?.result as string;
    };
    
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
};

