import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { TaskImage } from '../types';

interface ImagePreviewProps {
  images: TaskImage[];
  isOpen: boolean;
  onClose: () => void;
  initialIndex?: number; // Initial image index to display
  onSelectImage?: (index: number) => void; // Оставляем для обратной совместимости, но не используем
}

const ImagePreview: React.FC<ImagePreviewProps> = ({
  images,
  isOpen,
  onClose,
  initialIndex = 0,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [needsExpansion, setNeedsExpansion] = useState(false);
  const descriptionRef = React.useRef<HTMLDivElement>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const imageContainerRef = React.useRef<HTMLDivElement>(null);
  const touchStartX = React.useRef<number>(0);
  const touchStartY = React.useRef<number>(0);
  const isSwiping = React.useRef<boolean>(false);

  // Normalize images - handle legacy formats (string URLs or objects) for backward compatibility
  const normalizedImages = React.useMemo(() => {
    return images.map((img: TaskImage | string | { url?: string; caption?: string }) => {
      if (typeof img === 'string') {
        if (img.startsWith('{') || img.startsWith('[')) {
          try {
            const parsed = JSON.parse(img);
            if (parsed && typeof parsed === 'object' && parsed.url) {
              return { url: parsed.url, caption: parsed.caption || '' };
            }
            if (typeof parsed === 'string') {
              return { url: parsed, caption: '' };
            }
          } catch (e) {
            // Not valid JSON
          }
        }
        return { url: img, caption: '' };
      }
      if (img && typeof img === 'object') {
        const urlValue = img.url || '';
        if (typeof urlValue === 'string' && (urlValue.startsWith('{') || urlValue.startsWith('['))) {
          try {
            const parsed = JSON.parse(urlValue);
            if (parsed && typeof parsed === 'object' && parsed.url) {
              return { url: parsed.url, caption: parsed.caption || img.caption || '' };
            }
          } catch (e) {
            // Not valid JSON
          }
        }
        return { url: urlValue || '', caption: img.caption || '' };
      }
      return { url: '', caption: '' };
    }).filter((img: TaskImage) => img.url);
  }, [images]);

  // Reset selected index and description state when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setSelectedIndex(initialIndex);
      setIsDescriptionExpanded(false);
      
      // Add history entry for Android back button
      window.history.pushState({ imagePreviewOpen: true }, '');
    }
  }, [isOpen, initialIndex]);

  // Handle Android back button gesture
  React.useEffect(() => {
    const handlePopState = (_event: PopStateEvent) => {
      if (isOpen) {
        onClose();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, onClose]);

  // Reset description expanded state when image changes
  React.useEffect(() => {
    setIsDescriptionExpanded(false);
    setNeedsExpansion(false);
  }, [selectedIndex]);

          // Check if description exceeds 2 lines
  React.useEffect(() => {
    if (descriptionRef.current) {
      const checkNeedsExpansion = () => {
        if (descriptionRef.current) {
          // Temporarily remove max-height to measure full height
          const originalMaxHeight = descriptionRef.current.style.maxHeight;
          descriptionRef.current.style.maxHeight = 'none';
          const fullHeight = descriptionRef.current.scrollHeight;
          descriptionRef.current.style.maxHeight = originalMaxHeight;
          
          setNeedsExpansion(fullHeight > 60); // 2 lines + padding = 60px
        }
      };
      
      // Check after a short delay to ensure DOM is ready
      const timeoutId = setTimeout(checkNeedsExpansion, 100);
      
      // Also observe resize
      const resizeObserver = new ResizeObserver(checkNeedsExpansion);
      resizeObserver.observe(descriptionRef.current);
      
      return () => {
        clearTimeout(timeoutId);
        resizeObserver.disconnect();
      };
    }
  }, [selectedIndex, isOpen, normalizedImages]);

  // Scroll to description when expanded
  React.useEffect(() => {
    if (isDescriptionExpanded && descriptionRef.current && scrollContainerRef.current) {
      // Scroll to make description visible
      setTimeout(() => {
        if (descriptionRef.current && scrollContainerRef.current) {
          const descriptionTop = descriptionRef.current.getBoundingClientRect().top;
          const scrollContainerTop = scrollContainerRef.current.getBoundingClientRect().top;
          const scrollOffset = descriptionTop - scrollContainerTop + scrollContainerRef.current.scrollTop - 20; // 20px offset for better visibility
          scrollContainerRef.current.scrollTo({
            top: scrollOffset,
            behavior: 'smooth'
          });
        }
      }, 100);
    }
  }, [isDescriptionExpanded]);

  // Handle swipe gestures for image navigation
  const handleTouchStart = (e: React.TouchEvent) => {
    if (normalizedImages.length <= 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    isSwiping.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (normalizedImages.length <= 1) return;
    const touchX = e.touches[0].clientX;
    const touchY = e.touches[0].clientY;
    const deltaX = Math.abs(touchX - touchStartX.current);
    const deltaY = Math.abs(touchY - touchStartY.current);
    
    // Only start swiping if horizontal movement is greater than vertical
    if (deltaX > deltaY && deltaX > 10) {
      isSwiping.current = true;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (normalizedImages.length <= 1 || !isSwiping.current) return;
    
    const touchEndX = e.changedTouches[0].clientX;
    const deltaX = touchEndX - touchStartX.current;
    const minSwipeDistance = 50; // Minimum distance for swipe
    
    if (Math.abs(deltaX) > minSwipeDistance) {
      if (deltaX > 0 && selectedIndex > 0) {
        // Swipe right - previous image
        setSelectedIndex(selectedIndex - 1);
      } else if (deltaX < 0 && selectedIndex < normalizedImages.length - 1) {
        // Swipe left - next image
        setSelectedIndex(selectedIndex + 1);
      }
    }
    
    isSwiping.current = false;
  };

  if (!isOpen || normalizedImages.length === 0) return null;

  const currentImage = normalizedImages[selectedIndex];
  // Create array with all images and their indices for thumbnails
  const allImagesWithIndices = normalizedImages
    .map((img, index) => ({ image: img, originalIndex: index }));

  return createPortal(
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9998] p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface-light dark:bg-surface-dark rounded-2xl shadow-xl w-full h-full max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with close button */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 flex-shrink-0">
          <h2 className="text-title-large text-on-surface-light dark:text-on-surface-dark">
            Attachments ({normalizedImages.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
            style={{ WebkitTapHighlightColor: 'transparent' }}
            aria-label="Close"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6 text-on-surface-light dark:text-on-surface-dark"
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

        {/* Content area with adaptive layout */}
        <div className="flex-1 overflow-hidden flex flex-col px-6 min-h-0">
          {/* Scrollable area for image and description */}
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto min-h-0 scroll-container" style={{ scrollbarWidth: 'none' }}>
            {/* Main image - stretched to full width */}
            <div 
              ref={imageContainerRef}
              className="w-full mb-4 touch-none"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              <img
                src={currentImage.url}
                alt={`Image ${selectedIndex + 1}`}
                className="w-full h-auto rounded-xl select-none"
                draggable={false}
              />
            </div>

            {/* Caption - expandable description block */}
            {currentImage.caption && (
                <div 
                  className="flex-shrink-0 relative bg-surface-container-high-light dark:bg-surface-container-high-dark rounded-xl mb-4 cursor-pointer"
                  onClick={() => needsExpansion && setIsDescriptionExpanded(!isDescriptionExpanded)}
                >
                  <div
                    ref={descriptionRef}
                    className={`py-3 transition-all duration-300 description-text ${
                      isDescriptionExpanded 
                        ? 'overflow-visible px-4 pr-10' 
                        : 'overflow-hidden max-h-[60px] px-4 pr-10'
                    }`}
                    style={{ 
                      maxHeight: isDescriptionExpanded ? 'none' : '60px' // 2 lines (24px line-height * 2) + padding (12px top + 12px bottom = 24px)
                    }}
                  >
                    <p className={`user-text text-body-medium text-on-surface-light dark:text-on-surface-dark whitespace-pre-line mb-0 ${
                      isDescriptionExpanded ? '' : 'line-clamp-2'
                    }`}>
                      {currentImage.caption}
                    </p>
                  </div>
                  {/* Expand arrow button */}
                  {needsExpansion && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsDescriptionExpanded(!isDescriptionExpanded);
                      }}
                      className="absolute top-1/2 right-2 -translate-y-1/2 p-1 rounded-full hover:bg-surface-container-light dark:hover:bg-surface-container-dark transition-colors"
                      style={{ WebkitTapHighlightColor: 'transparent' }}
                      aria-label={isDescriptionExpanded ? "Collapse description" : "Expand description"}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className={`h-5 w-5 text-on-surface-light dark:text-on-surface-dark transition-transform duration-300 ${
                          isDescriptionExpanded ? 'rotate-180' : ''
                        }`}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  )}
                  <style>{`
                    .description-text {
                      word-wrap: break-word;
                      overflow-wrap: break-word;
                      word-break: break-word;
                    }
                    .description-text .line-clamp-2 {
                      display: -webkit-box;
                      -webkit-line-clamp: 2;
                      -webkit-box-orient: vertical;
                      overflow: hidden;
                      text-overflow: ellipsis;
                    }
                    .scroll-container {
                      scrollbar-width: none; /* Firefox */
                      -ms-overflow-style: none; /* IE and Edge */
                    }
                    .scroll-container::-webkit-scrollbar {
                      display: none; /* Chrome, Safari, Opera */
                    }
                  `}</style>
                </div>
            )}
          </div>

          {/* Thumbnails - always visible at bottom, fixed height, centered, fixed bottom padding equal to description px-4 */}
          {allImagesWithIndices.length > 1 && (
            <div className="flex-shrink-0 flex gap-3 overflow-x-auto justify-center items-center px-0 pb-4" style={{ scrollbarWidth: 'thin', minHeight: '88px' }}>
              {allImagesWithIndices.map(({ image, originalIndex }) => {
                const isSelected = originalIndex === selectedIndex;
                return (
                  <div
                    key={originalIndex}
                    className={`relative flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden bg-surface-container-light dark:bg-surface-container-dark cursor-pointer group hover:scale-105 transition-transform duration-200 border-2 ${
                      isSelected 
                        ? 'border-primary-light dark:border-primary-dark' 
                        : 'border-transparent hover:border-primary-light dark:hover:border-primary-dark'
                    }`}
                    onClick={() => setSelectedIndex(originalIndex)}
                  >
                    <img
                      src={image.url}
                      alt={`Thumbnail ${originalIndex + 1}`}
                      className="w-full h-full object-cover"
                      draggable={false}
                    />
                    {isSelected && (
                      <div className="absolute inset-0 bg-primary-light/20 dark:bg-primary-dark/20" />
                    )}
                    {!isSelected && (
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ImagePreview;
