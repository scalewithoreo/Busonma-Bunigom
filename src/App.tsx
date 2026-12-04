import { useState, useEffect } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { useWedding } from './context/WeddingContext';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { WarmWelcome } from './components/WarmWelcome';
import { OurStory } from './components/OurStory';
import { Countdown } from './components/Countdown';
import { EventDetails } from './components/EventDetails';
import { Programme } from './components/Programme';
import { Colours } from './components/Colours';
import { TravelAccommodations } from './components/TravelAccommodations';
import { GiftWishlist } from './components/GiftWishlist';
import { Gallery } from './components/Gallery';
import { QandA } from './components/QandA';
import { RsvpForm } from './components/RsvpForm';
import { Footer } from './components/Footer';
import { MusicPlayer } from './components/MusicPlayer';
import { Collaborate } from './components/Collaborate';
import { AdminPage } from './pages/AdminPage';
import { FloatingRSVP } from './components/FloatingRSVP';
import { EnvelopeIntro } from './components/EnvelopeIntro';
import { ToastContainer } from './components/Toast';
import { ToastMessage } from './types';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

export function App() {
  const { wedding } = useWedding();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    (window as any).lenis = lenis;

    function raf(time: number) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }

    const rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      delete (window as any).lenis;
    };
  }, []);

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const timer = setTimeout(() => {
        const element = document.getElementById(id);
        if (element) {
          if ((window as any).lenis) {
            (window as any).lenis.scrollTo(element);
          } else {
            element.scrollIntoView({ behavior: 'smooth' });
          }
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [location]);

  const addToast = (title: string, message?: string, type: 'success' | 'info' | 'error' = 'success') => {
    const newToast: ToastMessage = {
      id: String(Date.now()),
      title,
      message,
      type,
    };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== newToast.id));
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const scrollToRsvp = () => {
    const element = document.getElementById('rsvp');
    if (element) {
      if ((window as any).lenis) {
        (window as any).lenis.scrollTo(element, { offset: -50, duration: 1.5 });
      } else {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const isPublicMode = import.meta.env.VITE_SITE_MODE === 'public';
  const [isEnvelopeOpen, setIsEnvelopeOpen] = useState(wedding.theme.introStyle !== 'envelope');

  // If wedding switches or resets
  useEffect(() => {
    setIsEnvelopeOpen(wedding.theme.introStyle !== 'envelope');
  }, [wedding.theme.introStyle]);

  const homeView = (
    <>
      {wedding.theme.introStyle === 'envelope' && (
        <EnvelopeIntro 
          onComplete={() => setIsEnvelopeOpen(true)} 
        />
      )}
      <Navbar onOpenRsvp={scrollToRsvp} />
      <main className="overflow-x-hidden w-full max-w-[100vw]">
        <Hero onRsvpClick={scrollToRsvp} />
        <WarmWelcome />
        <OurStory />
        {!isPublicMode && <Countdown />}
        
        {!isPublicMode && (
          <>
            <EventDetails onNotify={addToast} />
            <Programme />
            <Colours />
            <TravelAccommodations onNotify={addToast} />
          </>
        )}
        
        {isPublicMode && <Collaborate onNotify={addToast} />}
        
        {!isPublicMode && isEnvelopeOpen && <FloatingRSVP onRSVPClick={scrollToRsvp} />}

        {/* Link to Wishlist Page */}
        <section id="wishlist" className="py-24 sm:py-32 px-4 sm:px-6 bg-brand-cream relative border-t border-brand-espresso/10">
          <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center gap-10 lg:gap-14 bg-white/60 backdrop-blur-sm p-6 sm:p-12 rounded-3xl border border-brand-sand/50 shadow-sm">
            {/* Couple Portrait Card */}
            <div className="w-full max-w-[280px] sm:max-w-xs shrink-0 rounded-2xl overflow-hidden shadow-2xl border-2 border-brand-gold/30 bg-brand-espresso group relative aspect-[3/4]">
              <img loading="lazy" decoding="async" 
                src={wedding.couple.wishlistImage} 
                alt={wedding.couple.wishlistAlt} 
                className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105" 
              />
            </div>
            {/* Wishlist Text & CTA */}
            <div className="text-center md:text-left flex flex-col items-center md:items-start flex-1">
              <p className="text-xs tracking-[0.3em] uppercase text-brand-goldDark font-semibold font-sans mb-3">
                Wedding Registry
              </p>
              <h2 className="text-4xl sm:text-5xl font-serif text-brand-espresso mb-5">
                Our Wishlist
              </h2>
              {wedding.couple.wishlistMessage && wedding.couple.wishlistMessage.length > 0 ? (
                <div className="space-y-3.5 mb-8 max-w-lg font-sans text-brand-muted text-sm sm:text-base leading-relaxed">
                  {wedding.couple.wishlistMessage.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className={idx === 0 ? 'font-serif italic text-lg sm:text-xl text-brand-espresso' : ''}
                    >
                      {paragraph}
                    </p>
                  ))}
                  {wedding.couple.wishlistSignature && wedding.couple.wishlistSignature.length > 0 && (
                    <div className="pt-2">
                      <p className="font-sans text-sm text-brand-muted">
                        {wedding.couple.wishlistSignature[0]}
                      </p>
                      {wedding.couple.wishlistSignature[1] && (
                        <p className="font-serif italic text-lg text-brand-espresso mt-0.5">
                          {wedding.couple.wishlistSignature[1]}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-sans text-brand-muted text-base sm:text-lg leading-relaxed mb-8 max-w-lg">
                  To help us start our new home together, we have handpicked items we need most. You can select any item to pay for it and bless our union directly.
                </p>
              )}
              <button
                onClick={() => {
                  window.scrollTo(0, 0);
                  navigate('/wishlist');
                }}
                className="inline-flex items-center justify-center px-8 py-4 rounded-full bg-brand-espresso text-brand-cream font-sans text-xs font-semibold tracking-widest uppercase hover:bg-brand-charcoal transition-all duration-300 shadow-xl hover:shadow-2xl hover:-translate-y-1"
              >
                View Curated Registry
              </button>
            </div>
          </div>
        </section>
        {!isPublicMode && (
          <>
            <QandA />
            <RsvpForm onNotify={addToast} />
          </>
        )}
        <Gallery />
      </main>
      <Footer />
    </>
  );

  const wishlistView = (
    <>
      <Navbar onOpenRsvp={() => navigate('/#rsvp')} />
      <main className="pt-20 overflow-x-hidden w-full max-w-[100vw]">
        <GiftWishlist onNotify={addToast} />
      </main>
      <Footer />
    </>
  );

  return (
    <div className="min-h-screen bg-brand-cream text-brand-espresso font-sans selection:bg-brand-primary selection:text-white">
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
      
      <Routes>
        <Route path="/" element={homeView} />
        <Route path="/main" element={homeView} />
        <Route path="/reception" element={homeView} />
        <Route path="/ceremony" element={homeView} />
        <Route path="/white-wedding" element={homeView} />
        <Route path="/wishlist" element={wishlistView} />
        <Route path="/admin" element={<AdminPage onNotify={addToast} />} />
        <Route path="/admin-01" element={<AdminPage onNotify={addToast} />} />
        <Route path="*" element={homeView} />
      </Routes>

      {!location.pathname.startsWith('/admin') && <MusicPlayer />}
    </div>
  );
}

export default App;
