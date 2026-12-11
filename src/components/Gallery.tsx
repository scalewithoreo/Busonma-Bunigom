import { useState, useEffect, useCallback, useMemo, useRef, FC } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Maximize2, Sparkles } from 'lucide-react';
import { GalleryPhoto } from '../types';
import { useWedding } from '../context/WeddingContext';

export const Gallery: FC = () => {
  const { wedding } = useWedding();
  const allPhotos: GalleryPhoto[] = wedding.gallery;

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allPhotos.map(p => p.category).filter(Boolean))) as string[];
    return unique;
  }, [allPhotos]);

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setSelectedCategory('All');
    setActiveIndex(null);
  }, [wedding.id]);

  const photos = useMemo(() => {
    if (selectedCategory === 'All' || categories.length === 0) return allPhotos;
    return allPhotos.filter(p => p.category === selectedCategory);
  }, [allPhotos, selectedCategory, categories.length]);

  const handleNext = useCallback(() => {
    if (activeIndex !== null && photos.length > 0) {
      setActiveIndex((activeIndex + 1) % photos.length);
    }
  }, [activeIndex, photos.length]);

  const handlePrev = useCallback(() => {
    if (activeIndex !== null && photos.length > 0) {
      setActiveIndex((activeIndex - 1 + photos.length) % photos.length);
    }
  }, [activeIndex, photos.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeIndex === null) return;
      if (e.key === 'Escape') setActiveIndex(null);
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, handleNext, handlePrev]);

  const getSpanClass = (photo: GalleryPhoto, index: number) => {
    if (categories.length > 0) {
      if (photo.featured) return 'sm:col-span-2 lg:col-span-2';
      return 'col-span-1';
    }
    if (photos.length === 5) {
      if (index === 0) return 'sm:col-span-2 lg:col-span-2';
      return 'col-span-1';
    }
    if (index === 3 || index === 6) return 'sm:col-span-2 lg:col-span-2';
    if (index === 2) return 'sm:col-span-2 lg:col-span-1';
    return 'col-span-1';
  };

  return (
    <section id="gallery" className="py-16 sm:py-28 px-4 sm:px-6 bg-brand-ivory relative">
      <div className="max-w-6xl mx-auto">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-7 sm:mb-12">
          <motion.p
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-[11px] sm:text-xs uppercase tracking-[0.25em] sm:tracking-[0.3em] font-sans font-semibold text-brand-goldDark mb-2.5 sm:mb-3"
          >
            Memories in the Making
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="font-serif text-4xl sm:text-6xl text-brand-espresso font-normal"
          >
            Moments of Us
          </motion.h2>
          <p className="font-serif italic text-brand-muted text-[16px] sm:text-lg mt-2">
            A glimpse into our love and laughter
          </p>
        </div>

        {/* Sleek Single-Row Editorial Chapter Filter Bar */}
        {categories.length > 1 && (
          <div className="flex justify-center mb-8 sm:mb-12">
            <div className="inline-flex items-center gap-1 p-1 sm:p-1.5 rounded-full bg-white/90 border border-brand-sand/70 shadow-sm max-w-full overflow-x-auto no-scrollbar">
              {['All', ...categories].map((cat) => {
                const count = cat === 'All' ? allPhotos.length : allPhotos.filter(p => p.category === cat).length;
                const isActive = selectedCategory === cat;
                const shortLabel = cat === 'All' ? 'All' : cat === 'The Proposal' ? 'Proposal' : cat;
                const fullLabel = cat === 'All' ? 'All Moments' : cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setActiveIndex(null);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-5 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-sans font-bold uppercase tracking-[0.06em] sm:tracking-[0.16em] whitespace-nowrap shrink-0 transition-all ${
                      isActive
                        ? 'bg-brand-espresso text-brand-goldLight shadow-sm'
                        : 'text-brand-muted hover:text-brand-espresso hover:bg-brand-sand/25'
                    }`}
                  >
                    {cat === 'The Proposal' && <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-brand-gold shrink-0" />}
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{fullLabel}</span>
                    <span className={`text-[9px] sm:text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-brand-gold/25 text-brand-goldLight' : 'bg-brand-sand/40 text-brand-muted'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Desktop Masonry / Bento Style Photo Grid */}
        <motion.div
          layout
          className="hidden sm:grid grid-cols-2 lg:grid-cols-3 gap-6 grid-flow-dense"
        >
          <AnimatePresence mode="popLayout">
            {photos.map((photo, index) => {
              const spanClass = getSpanClass(photo, index);
              const posClass = photo.objectPosition || 'object-center';
              return (
                <motion.div
                  layout
                  key={photo.id}
                  initial={{ opacity: 0, y: 24, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.45, delay: Math.min(index * 0.05, 0.35) }}
                  onClick={() => setActiveIndex(index)}
                  className={`group relative overflow-hidden rounded-3xl cursor-pointer bg-brand-sand/30 border border-brand-sand/60 shadow-sm hover:shadow-xl transition-all duration-500 h-[430px] ${spanClass}`}
                >
                  <img
                    src={photo.src}
                    alt={photo.alt}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover ${posClass} group-hover:scale-105 transition-transform duration-700 ease-out`}
                  />

                  {/* Subtle gradient overlay on hover */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                  {/* Chapter pill + editorial caption on hover */}
                  <div className="absolute bottom-5 left-5 right-16 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 pointer-events-none">
                    {photo.category && (
                      <span className="inline-block mb-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-sans font-bold uppercase tracking-[0.2em] bg-white/15 backdrop-blur-md text-brand-goldLight border border-white/20">
                        {photo.category}
                      </span>
                    )}
                    <p className="font-serif italic text-base text-white leading-snug drop-shadow-sm line-clamp-2">
                      {photo.caption}
                    </p>
                  </div>

                  {/* Subtle expand icon in bottom-right corner on hover */}
                  <div className="absolute bottom-5 right-5 w-10 h-10 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center text-white border border-white/20 opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none group-hover:scale-105">
                    <Maximize2 className="w-4 h-4" />
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>

        {/* Mobile Editorial Bento Grid */}
        <div className="grid sm:hidden grid-cols-2 gap-3 grid-flow-dense">
          {photos.map((photo, index) => {
            const isWide = categories.length > 0 && photo.featured;
            const posClass = photo.objectPosition || 'object-center';
            return (
              <motion.div
                key={`${photo.id}-mobile-${index}`}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.25) }}
                onClick={() => setActiveIndex(index)}
                className={`relative overflow-hidden rounded-2xl cursor-pointer bg-brand-sand/30 border border-brand-sand/60 shadow-sm active:scale-[0.98] transition-transform ${
                  isWide ? 'col-span-2 aspect-[4/3]' : 'col-span-1 aspect-[3/4]'
                }`}
              >
                <img
                  src={photo.src}
                  alt={photo.alt}
                  loading="lazy"
                  decoding="async"
                  className={`w-full h-full object-cover ${posClass}`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                {photo.category && (
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[9px] font-sans font-bold uppercase tracking-wider bg-black/45 backdrop-blur-md text-brand-goldLight border border-white/15 pointer-events-none">
                    {photo.category}
                  </span>
                )}
                <div className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center text-white border border-white/20 pointer-events-none">
                  <Maximize2 className="w-3.5 h-3.5" />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Lightbox Modal (with touch swipe support on mobile) */}
      <AnimatePresence>
        {activeIndex !== null && photos[activeIndex] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActiveIndex(null)}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 45) {
                if (delta < 0) handleNext();
                else handlePrev();
              }
            }}
            className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          >
            {/* Close Button */}
            <button
              onClick={() => setActiveIndex(null)}
              className="absolute top-4 right-4 sm:top-6 sm:right-6 z-50 p-2.5 sm:p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Close Lightbox"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            {/* Prev Button */}
            <button
              onClick={(e) => { e.stopPropagation(); handlePrev(); }}
              className="absolute left-2 sm:left-8 top-1/2 -translate-y-1/2 z-50 p-2 sm:p-3 rounded-full bg-black/45 sm:bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Previous image"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            {/* Next Button */}
            <button
              onClick={(e) => { e.stopPropagation(); handleNext(); }}
              className="absolute right-2 sm:right-8 top-1/2 -translate-y-1/2 z-50 p-2 sm:p-3 rounded-full bg-black/45 sm:bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Next image"
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            {/* Active Image Content */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl w-full max-h-[85vh] flex flex-col items-center justify-center"
            >
              <motion.img
                key={photos[activeIndex].src}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.3 }}
                src={photos[activeIndex].src}
                alt={photos[activeIndex].alt}
                className="max-w-full max-h-[68vh] sm:max-h-[72vh] object-contain rounded-2xl shadow-2xl"
              />
              <div className="text-center mt-4 px-4">
                {photos[activeIndex].category && (
                  <p className="text-[10px] uppercase tracking-[0.25em] text-brand-goldLight/90 font-sans font-bold mb-1">
                    {photos[activeIndex].category}
                  </p>
                )}
                <p className="font-serif italic text-base sm:text-xl text-brand-cream">
                  {photos[activeIndex].caption}
                </p>
                <p className="text-[11px] sm:text-xs uppercase tracking-widest text-brand-gold mt-1 font-sans">
                  {activeIndex + 1} of {photos.length}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
