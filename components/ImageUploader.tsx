import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { logger } from '../utils/logger';
import type { TaskImage } from '../types';

interface ImageUploaderProps {
  images: TaskImage[]; // Array of images with captions
  onImagesChange: (images: TaskImage[]) => void;
  onUpload: (files: File[]) => Promise<string[]>; // Returns array of uploaded URLs
  onImageClick?: (index: number) => void; // Callback when image is clicked
  maxImages?: number;
  disabled?: boolean;
}

const ImageUploader: React.FC<ImageUploaderProps> = ({
  images,
  onImagesChange,
  onUpload,
  onImageClick,
  maxImages = 5,
  disabled = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingIndices, setUploadingIndices] = useState<Set<number>>(new Set());

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const remainingSlots = maxImages - images.length;
    if (remainingSlots <= 0) {
      logger.warn('Maximum number of images reached', { maxImages, current: images.length }, 'ImageUploader');
      return;
    }

    // Limit to remaining slots
    const filesToProcess = Array.from(files).slice(0, remainingSlots);
    
    setIsUploading(true);
    
    // Create temporary placeholder images with loading state
    const startIndex = images.length;
    const uploadingIndicesSet = new Set<number>();
    for (let i = 0; i < filesToProcess.length; i++) {
      uploadingIndicesSet.add(startIndex + i);
    }
    setUploadingIndices(uploadingIndicesSet);
    
    // Create temporary URLs for preview
    const tempImages: TaskImage[] = filesToProcess.map((file: File) => ({
      url: URL.createObjectURL(file),
      caption: ''
    }));
    onImagesChange([...images, ...tempImages]);

    try {
      // Upload files directly - compression happens in uploadTaskImages
      const uploadedUrls = await onUpload(filesToProcess);

      if (uploadedUrls.length === 0) {
        logger.warn('No images were uploaded', { total: filesToProcess.length }, 'ImageUploader');
        // Remove temporary images
        onImagesChange(images);
        setUploadingIndices(new Set());
        return;
      }

      if (uploadedUrls.length < filesToProcess.length) {
        logger.warn('Some images failed to upload', { uploaded: uploadedUrls.length, total: filesToProcess.length }, 'ImageUploader');
      }

      // Replace temporary images with uploaded URLs
      const newImages: TaskImage[] = uploadedUrls.map((url, index) => {
        // Revoke temporary URL
        if (tempImages[index]) {
          URL.revokeObjectURL(tempImages[index].url);
        }
        return { url, caption: '' };
      });
      
      // Replace temporary images with uploaded ones
      const updatedImages = [...images];
      for (let i = 0; i < newImages.length; i++) {
        updatedImages[startIndex + i] = newImages[i];
      }
      onImagesChange(updatedImages);
      
      logger.debug('Images uploaded successfully', { count: uploadedUrls.length }, 'ImageUploader');
    } catch (error) {
      logger.error('Failed to upload images', error, 'ImageUploader');
      // Remove temporary images on error
      onImagesChange(images);
    } finally {
      setIsUploading(false);
      setUploadingIndices(new Set());
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveImage = (index: number) => {
    const newImages = images.filter((_, i) => i !== index);
    onImagesChange(newImages);
  };

  const handleCaptionChange = (index: number, caption: string) => {
    if (caption.length > 350) return; // Limit to 350 characters
    const newImages = [...images];
    const currentImage = newImages[index];
    // Handle both old format (string) and new format (TaskImage)
    if (typeof currentImage === 'string') {
      newImages[index] = { url: currentImage, caption };
    } else {
      newImages[index] = { ...currentImage, caption };
    }
    onImagesChange(newImages);
  };

  const handleAddClick = () => {
    if (disabled || isUploading || images.length >= maxImages) return;
    fileInputRef.current?.click();
  };

  const remainingSlots = maxImages - images.length;
  const canAddMore = remainingSlots > 0 && !isUploading && !disabled;

  const [editingCaptionIndex, setEditingCaptionIndex] = useState<number | null>(null);
  const [captionInput, setCaptionInput] = useState('');

  const handleEditCaption = (index: number) => {
    const image = images[index];
    const currentCaption = typeof image === 'string' ? '' : (image?.caption || '');
    setCaptionInput(currentCaption);
    setEditingCaptionIndex(index);
  };

  const handleSaveCaption = () => {
    if (editingCaptionIndex === null) return;
    if (captionInput.length > 350) return;
    
    handleCaptionChange(editingCaptionIndex, captionInput);
    setEditingCaptionIndex(null);
    setCaptionInput('');
  };

  const handleCancelCaption = () => {
    setEditingCaptionIndex(null);
    setCaptionInput('');
  };

  // Handle Escape key to close modal
  useEffect(() => {
    if (editingCaptionIndex === null) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCancelCaption();
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [editingCaptionIndex]);

  return (
    <div className="space-y-3">
      {/* Image grid */}
      {images.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
          <style>{`
            .overflow-x-auto::-webkit-scrollbar {
              display: none;
            }
          `}</style>
          {images.map((image, index) => {
            // Handle different formats: string, TaskImage object, or JSON string
            let imageUrl = '';
            let imageCaption = '';
            
            // Log for debugging
            if (index === 0) {
              logger.debug('ImageUploader: Processing image', { image, type: typeof image, isArray: Array.isArray(image) }, 'ImageUploader');
            }
            
            if (typeof image === 'string') {
              // Could be a plain URL string or JSON string
              if (image.startsWith('{') || image.startsWith('[')) {
                try {
                  const parsed = JSON.parse(image);
                  if (Array.isArray(parsed)) {
                    // Array of images - take first one
                    const firstImg = parsed[0];
                    imageUrl = typeof firstImg === 'string' ? firstImg : (firstImg?.url || '');
                    imageCaption = typeof firstImg === 'string' ? '' : (firstImg?.caption || '');
                  } else if (parsed && typeof parsed === 'object' && parsed.url) {
                    // Single TaskImage object
                    imageUrl = parsed.url;
                    imageCaption = parsed.caption || '';
                  } else {
                    imageUrl = image; // Fallback to original string
                  }
                } catch (e) {
                  logger.warn('ImageUploader: Failed to parse JSON string', { image, error: e }, 'ImageUploader');
                  // Not valid JSON, treat as plain URL
                  imageUrl = image;
                }
              } else {
                // Plain URL string
                imageUrl = image;
              }
            } else if (image && typeof image === 'object') {
              // TaskImage object - but check if url is a JSON string
              const urlValue = image.url || '';
              if (typeof urlValue === 'string' && (urlValue.startsWith('{') || urlValue.startsWith('['))) {
                try {
                  const parsed = JSON.parse(urlValue);
                  if (parsed && typeof parsed === 'object' && parsed.url) {
                    imageUrl = parsed.url;
                    imageCaption = parsed.caption || image.caption || '';
                  } else {
                    imageUrl = urlValue;
                    imageCaption = image.caption || '';
                  }
                } catch (e) {
                  imageUrl = urlValue;
                  imageCaption = image.caption || '';
                }
              } else {
                imageUrl = urlValue;
                imageCaption = image.caption || '';
              }
            }
            
            // Final validation
            if (!imageUrl) {
              logger.warn('ImageUploader: Empty image URL', { image, index }, 'ImageUploader');
            }
            
            const isImageUploading = uploadingIndices.has(index);
            const hasCaption = imageCaption && imageCaption.trim().length > 0;
            
            return (
            <div key={index} className="flex-shrink-0 w-32 space-y-2">
              <div className="relative aspect-square rounded-xl overflow-hidden bg-surface-container-light dark:bg-surface-container-dark cursor-pointer" onClick={() => !isImageUploading && onImageClick?.(index)}>
                <img
                  src={imageUrl}
                  alt={`Task image ${index + 1}`}
                  className={`w-full h-full object-cover ${isImageUploading ? 'opacity-50' : ''}`}
                  onError={(_e) => {
                    logger.error('Image failed to load', { url: imageUrl, index }, 'ImageUploader');
                  }}
                />
                {/* Loading overlay */}
                {isImageUploading && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-white border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
                {/* Caption preview overlay */}
                {hasCaption && !isImageUploading && (
                  <div className="absolute bottom-0 left-0 right-0 bg-black/70 backdrop-blur-sm px-2 py-1.5">
                    <p className="text-white text-body-small truncate user-text" title={imageCaption}>
                      {imageCaption}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveImage(index);
                  }}
                  disabled={disabled || isImageUploading}
                  className="absolute top-1 right-1 p-1.5 rounded-full bg-black/60 hover:bg-black/80 transition-colors disabled:opacity-50"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-4 w-4 text-white"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {/* Caption button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleEditCaption(index);
                }}
                disabled={disabled}
                className="w-full px-3 py-2 rounded-full text-body-small font-medium bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark transition-colors flex items-center justify-center gap-1.5"
                style={{ WebkitTapHighlightColor: 'transparent' }}
              >
                {hasCaption ? (
                  // Edit icon (pencil)
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                ) : (
                  // Add icon (plus)
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                )}
                <span>{imageCaption ? 'edit caption' : 'add caption'}</span>
              </button>
            </div>
          );
          })}
          
          {/* Add button */}
          {canAddMore && (
            <button
              type="button"
              onClick={handleAddClick}
              disabled={disabled || isUploading}
              className="flex-shrink-0 w-32 aspect-square rounded-xl border-2 border-dashed border-outline-light dark:border-outline-dark bg-surface-container-light dark:bg-surface-container-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark flex items-center justify-center transition-colors"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {isUploading ? (
                <div className="w-6 h-6 border-2 border-primary-light dark:border-primary-dark border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-6 w-6 text-on-surface-variant-light dark:text-on-surface-variant-dark"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              )}
            </button>
          )}
        </div>
      )}

      {/* Initial add button (when no images) */}
      {images.length === 0 && (
        <button
          type="button"
          onClick={handleAddClick}
          disabled={disabled || isUploading}
          className="w-full py-4 rounded-xl border-2 border-dashed border-outline-light dark:border-outline-dark bg-surface-container-light dark:bg-surface-container-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark flex items-center justify-center space-x-2 transition-colors"
          style={{ WebkitTapHighlightColor: 'transparent' }}
        >
          {isUploading ? (
            <>
              <div className="w-5 h-5 border-2 border-primary-light dark:border-primary-dark border-t-transparent rounded-full animate-spin" />
              <span className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                uploading...
              </span>
            </>
          ) : (
            <>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
              </svg>
              <span className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                add images ({remainingSlots} available)
              </span>
            </>
          )}
        </button>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileSelect}
        className="hidden"
        disabled={disabled || isUploading}
      />

      {/* Caption Edit Modal */}
      {editingCaptionIndex !== null && createPortal(
        <div data-editor-layer className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4" onClick={handleCancelCaption}>
          <div 
            className="bg-surface-light dark:bg-surface-dark rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in" 
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-title-large text-on-surface-light dark:text-on-surface-dark">edit caption</h3>
            <div className="space-y-2">
              <div className="relative">
                <textarea
                  value={captionInput}
                  onChange={(e) => {
                    if (e.target.value.length <= 350) {
                      setCaptionInput(e.target.value);
                    }
                  }}
                  placeholder="add a caption (optional, max 350 characters)"
                  className="w-full px-4 py-3 text-body-medium rounded-xl bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark border border-outline-light dark:border-outline-dark focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark resize-none overflow-y-auto"
                  style={{ 
                    height: '120px',
                    minHeight: '120px',
                    maxHeight: '120px'
                  }}
                  autoFocus
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                  {captionInput.length} / 350
                </span>
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={handleCancelCaption}
                className="px-4 py-2 text-body-medium rounded-full bg-surface-container-high-light dark:bg-surface-container-high-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-highest-light dark:hover:bg-surface-container-highest-dark transition-colors"
              >
                cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCaption}
                className="px-4 py-2 text-body-medium rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity"
              >
                save
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ImageUploader;

