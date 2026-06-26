import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { TaskImage } from '../types';

interface ImageGalleryProps {
  images: TaskImage[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
}

const ImageGallery: React.FC<ImageGalleryProps> = ({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const imagesContainerRef = useRef<HTMLDivElement>(null);

  // Normalize images once - must be defined before any useEffect that uses it
  // Handle legacy formats (string URLs or objects) for backward compatibility
  const normalizedImages = React.useMemo(() => {
    return images.map((img: TaskImage | string | { url?: string; caption?: string }) => {
      // Handle different formats
      if (typeof img === 'string') {
        // Could be JSON string or plain URL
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
            // Not valid JSON, treat as URL
          }
        }
        return { url: img, caption: '' };
      }
      if (img && typeof img === 'object') {
        // Check if url is a JSON string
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

  // Update current index when initialIndex changes
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex);
    }
  }, [initialIndex, isOpen]);

  const handlePrevious = useCallback(() => {
    if (isTransitioning) return;
    setIsTransitioning(true);
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : normalizedImages.length - 1));
    setTimeout(() => setIsTransitioning(false), 300);
  }, [isTransitioning, normalizedImages.length]);

  const handleNext = useCallback(() => {
    if (isTransitioning) return;
    setIsTransitioning(true);
    setCurrentIndex((prev) => (prev < normalizedImages.length - 1 ? prev + 1 : 0));
    setTimeout(() => setIsTransitioning(false), 300);
  }, [isTransitioning, normalizedImages.length]);

  // Handle keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        handlePrevious();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentIndex, normalizedImages.length, handlePrevious, handleNext, onClose]);

  // Prevent body scroll when gallery is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      // Prevent scrolling on mobile
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
    } else {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
    };
  }, [isOpen]);

  // Swipe handlers with animation
  const minSwipeDistance = 50;
  const imageContainerRef = useRef<HTMLDivElement>(null);

  // Use native event listeners with { passive: false } to allow preventDefault
  useEffect(() => {
    const container = imageContainerRef.current;
    if (!container || !isOpen) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault(); // Prevent background scroll
      setTouchEnd(null);
      setTouchStart(e.targetTouches[0].clientX);
      setSwipeOffset(0);
      if (imagesContainerRef.current) {
        imagesContainerRef.current.style.transition = 'none';
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault(); // Prevent background scroll
      if (touchStart === null) return;
      const currentX = e.targetTouches[0].clientX;
      const diff = currentX - touchStart;
      setSwipeOffset(diff);
      setTouchEnd(currentX);
      
      // Update transform in real-time
      if (imagesContainerRef.current) {
        imagesContainerRef.current.style.transform = `translateX(${diff}px)`;
      }
    };

    const onTouchEnd = () => {
      if (touchStart === null || touchEnd === null || isTransitioning) {
        setSwipeOffset(0);
        if (imagesContainerRef.current) {
          imagesContainerRef.current.style.transform = 'translateX(0)';
          imagesContainerRef.current.style.transition = 'transform 0.3s ease-out';
        }
        return;
      }
      
      const distance = touchStart - touchEnd;
      const isLeftSwipe = distance > minSwipeDistance;
      const isRightSwipe = distance < -minSwipeDistance;

      // Reset transform
      if (imagesContainerRef.current) {
        imagesContainerRef.current.style.transition = 'transform 0.3s ease-out';
        imagesContainerRef.current.style.transform = 'translateX(0)';
      }
      setSwipeOffset(0);

      if (isLeftSwipe) {
        handleNext();
      } else if (isRightSwipe) {
        handlePrevious();
      }
    };

    // Add event listeners with { passive: false }
    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: false });

    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
    };
  }, [isOpen, touchStart, touchEnd, isTransitioning, handleNext, handlePrevious]);

  if (!isOpen || normalizedImages.length === 0) return null;

  const currentImage = normalizedImages[currentIndex >= normalizedImages.length ? 0 : currentIndex];
  const currentCaption = currentImage?.caption || '';

  return createPortal(
    <>
      <style>{`
        /* Hide navigation buttons on touch devices, show only on devices with mouse */
        .nav-button {
          display: none;
        }
        @media (hover: hover) and (pointer: fine) {
          .nav-button {
            display: block;
          }
        }
      `}</style>
      <div
        ref={containerRef}
        className="fixed inset-0 z-[9999] bg-black flex items-center justify-center"
        onClick={onClose}
        style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
      >
      {/* Close button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute top-4 right-4 z-10 p-3 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all duration-200 backdrop-blur-sm"
        style={{ WebkitTapHighlightColor: 'transparent' }}
        aria-label="Close gallery"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>

      {/* Previous button - only visible on devices with mouse */}
      {normalizedImages.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePrevious();
          }}
          className="nav-button absolute left-4 top-1/2 -translate-y-1/2 z-20 p-4 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors duration-200 backdrop-blur-sm"
          style={{ WebkitTapHighlightColor: 'transparent' }}
          aria-label="Previous image"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
      )}

      {/* Image container */}
      <div
        ref={imageContainerRef}
        className="relative w-full h-full flex flex-col items-center justify-center pt-20 pb-32 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        style={{ touchAction: 'pan-x' }}
      >
        <div className="flex-1 flex items-center justify-center w-full max-h-full mb-4 relative overflow-hidden" style={{ width: '100%', height: '100%' }}>
          {/* Previous image (slides in from left during right swipe) */}
          {normalizedImages.length > 1 && swipeOffset > 0 && (
            <div
              className="absolute w-full h-full flex items-center justify-center px-4 md:px-8"
              style={{
                transform: `translateX(calc(-100% + ${swipeOffset}px))`,
                transition: 'none',
              }}
            >
              <img
                src={normalizedImages[currentIndex > 0 ? currentIndex - 1 : normalizedImages.length - 1].url}
                alt={`Previous image`}
                className="max-w-full max-h-full object-contain rounded-2xl"
                draggable={false}
              />
            </div>
          )}

          {/* Current image */}
          <div
            className="absolute w-full h-full flex items-center justify-center px-4 md:px-8"
            style={{
              transform: `translateX(${swipeOffset}px)`,
              transition: swipeOffset === 0 && !isTransitioning ? 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
            }}
          >
            <img
              ref={imageRef}
              src={currentImage.url}
              alt={`Gallery image ${currentIndex + 1} of ${normalizedImages.length}`}
              className="max-w-full max-h-full object-contain rounded-2xl"
              draggable={false}
              loading="eager"
            />
          </div>

          {/* Next image (slides in from right during left swipe) */}
          {normalizedImages.length > 1 && swipeOffset < 0 && (
            <div
              className="absolute w-full h-full flex items-center justify-center px-4 md:px-8"
              style={{
                transform: `translateX(calc(100% + ${swipeOffset}px))`,
                transition: 'none',
              }}
            >
              <img
                src={normalizedImages[currentIndex < normalizedImages.length - 1 ? currentIndex + 1 : 0].url}
                alt={`Next image`}
                className="max-w-full max-h-full object-contain rounded-2xl"
                draggable={false}
              />
            </div>
          )}
        </div>
      </div>

      {/* Caption - Fixed size container with scroll, positioned above dots */}
      <div className="absolute bottom-16 left-1/2 -translate-x-1/2 w-full max-w-3xl px-4 z-10" style={{ height: currentCaption ? '140px' : '0', transition: 'height 0.2s ease-out' }}>
        {currentCaption && (
          <div className="user-text bg-surface-container-high-light dark:bg-surface-container-high-dark backdrop-blur-md rounded-xl px-6 py-4 text-on-surface-light dark:text-on-surface-dark text-body-medium leading-relaxed shadow-lg border border-outline-light dark:border-outline-dark h-full overflow-y-auto" style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(0,0,0,0.2) transparent' }}>
              <style>{`
                .overflow-y-auto::-webkit-scrollbar {
                  width: 6px;
                }
                .overflow-y-auto::-webkit-scrollbar-track {
                  background: transparent;
                }
                .overflow-y-auto::-webkit-scrollbar-thumb {
                  background: rgba(0,0,0,0.2);
                  border-radius: 3px;
                }
                .overflow-y-auto::-webkit-scrollbar-thumb:hover {
                  background: rgba(0,0,0,0.3);
                }
                .dark .overflow-y-auto::-webkit-scrollbar-thumb {
                  background: rgba(255,255,255,0.2);
                }
                .dark .overflow-y-auto::-webkit-scrollbar-thumb:hover {
                  background: rgba(255,255,255,0.3);
                }
              `}</style>
            {currentCaption}
          </div>
        )}
      </div>

      {/* Next button - only visible on devices with mouse */}
      {normalizedImages.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleNext();
          }}
          className="nav-button absolute right-4 top-1/2 -translate-y-1/2 z-20 p-4 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors duration-200 backdrop-blur-sm"
          style={{ WebkitTapHighlightColor: 'transparent' }}
          aria-label="Next image"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      )}

      {/* Dots indicator - at the very bottom */}
      {normalizedImages.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-4 py-2 rounded-full bg-black/60 backdrop-blur-sm">
          {normalizedImages.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (!isTransitioning) {
                  setIsTransitioning(true);
                  setCurrentIndex(index);
                  setTimeout(() => setIsTransitioning(false), 300);
                }
              }}
              className={`transition-all duration-200 rounded-full ${
                index === currentIndex
                  ? 'w-2 h-2 bg-white'
                  : 'w-1.5 h-1.5 bg-white/50 hover:bg-white/75'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
              aria-label={`Go to image ${index + 1}`}
            />
          ))}
        </div>
      )}

    </div>
    </>,
    document.body
  );
};

export default ImageGallery;

