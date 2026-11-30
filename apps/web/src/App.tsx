import { Routes, Route, Link, useLocation, Navigate } from 'react-router-dom';
import { Home, Users, Calendar, WalletCards, User, Bell, LogOut, Croissant, BarChart2, Sun, Moon, FileHeart, Activity } from 'lucide-react';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import Events from './pages/Events';
import Team from './pages/Team';
import Treasury from './pages/Treasury';
import Pastes from './pages/Pastes';
import Stats from './pages/Stats';
import Scout from './pages/Scout';
import Certificates from './pages/Certificates';
import Profile from './pages/Profile';
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import CookiePolicy from './pages/CookiePolicy';
import Support from './pages/Support';
import Guides from './pages/Guides';
import DataDeletion from './pages/DataDeletion';
import FacebookCallback from './pages/FacebookCallback';
import GoogleCallback from './pages/GoogleCallback';
import Footer from './components/Footer';
import VolleyLogo from './components/VolleyLogo';
import { useAuthStore } from './store/authStore';
import { useThemeStore } from './store/useThemeStore';
import { api } from './lib/api';
import { useEffect, useState, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((state) => state.token);
  if (!token) {
    return <Navigate to="/login" />;
  }
  return <>{children}</>;
}

export default function App() {
  const { token, user, logout, setAuth } = useAuthStore();
  const location = useLocation();

  const { theme, toggleTheme } = useThemeStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(target)) {
        setDesktopMenuOpen(false);
      }
    };
    if (mobileMenuOpen || desktopMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [mobileMenuOpen, desktopMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setDesktopMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  // Keep user profile & team memberships synced with backend
  useEffect(() => {
    if (token) {
      api
        .get('/auth/me')
        .then((res) => {
          if (res.data) {
            setAuth(token, res.data);
          }
        })
        .catch(() => {});
    }
  }, [token, setAuth]);

  const isActive = (path: string) => location.pathname.startsWith(path);

  const getBackgroundImage = () => {
    if (location.pathname.startsWith('/treasury')) return '/backgrounds/office.jpg';
    if (location.pathname.startsWith('/stats')) return '/backgrounds/stats.jpg';
    if (location.pathname.startsWith('/team') || location.pathname.startsWith('/profile')) return '/backgrounds/locker_room.jpg';
    return '/backgrounds/court.jpg';
  };

  if (!token) {
    return (
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Landing />} />
        <Route path="/register" element={<Landing />} />
        <Route path="/auth/facebook/callback" element={<FacebookCallback />} />
        <Route path="/auth/google/callback" element={<GoogleCallback />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/cookie-policy" element={<CookiePolicy />} />
        <Route path="/data-deletion" element={<DataDeletion />} />
        <Route path="/support" element={<Support />} />
        <Route path="/guides" element={<Guides />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    );
  }

  // Mobile Bottom Nav Item
  const BottomNavItem = ({ to, icon: Icon, label }: { to: string, icon: any, label: string }) => {
    const active = isActive(to) && (to !== '/dashboard' || location.pathname === '/dashboard');
    return (
      <Link 
        to={to} 
        className={`flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors duration-200 ${
          active ? 'text-[#38BDF8]' : 'text-text-tertiary hover:text-text-secondary'
        }`}
      >
        <div className="relative flex flex-col items-center justify-center">
          <Icon className={`h-5 w-5 flex-shrink-0 ${active ? 'stroke-[2.5px]' : 'stroke-2'}`} />
          {active && (
            <motion.div 
              layoutId="bottom-nav-indicator"
              className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-[#38BDF8] rounded-full shadow-[0_0_10px_rgba(56,189,248,0.9)]"
            />
          )}
        </div>
        <span className="text-[10px] font-bold tracking-wide">{label}</span>
      </Link>
    );
  };

  return (
    <div className="min-h-screen flex flex-col text-text-primary overflow-hidden">
      
      {/* Ambient Animated Background */}
      <div className="ambient-bg-container">
        <motion.div 
          key={getBackgroundImage()}
          initial={{ opacity: 0 }}
          animate={{ opacity: theme === 'dark' ? 0.25 : 0.08 }}
          transition={{ duration: 1.5 }}
          className="absolute inset-0 z-0"
        >
          <img src={getBackgroundImage()} alt="Background" className="w-full h-full object-cover mix-blend-luminosity" />
        </motion.div>
        <div className="absolute inset-0 bg-gradient-to-b from-bg-primary/50 to-bg-primary z-0"></div>
        <div className="ambient-court-lines"></div>
        <div className="ambient-light-orb"></div>
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-[0.03] mix-blend-overlay"></div>
      </div>

      {/* Desktop Top Navbar */}
      <nav className="hidden md:flex items-center justify-between h-16 w-full bg-[#070B12]/90 backdrop-blur-md border-b border-white/[0.08] sticky top-0 z-40 px-6 transition-all shadow-md">
        <div className="flex items-center">
          <Link to="/dashboard" className="mr-8 transition-transform hover:scale-105">
            <VolleyLogo size="sm" />
          </Link>
          
          <div className="flex items-center space-x-1">
            <Link to="/dashboard" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/dashboard') && location.pathname === '/dashboard' ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <Home className="h-4 w-4 flex-shrink-0" /> <span>Home</span>
            </Link>
            <Link to="/events" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/events') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <Calendar className="h-4 w-4 flex-shrink-0" /> <span>Calendario</span>
            </Link>
            <Link to="/treasury" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/treasury') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <WalletCards className="h-4 w-4 flex-shrink-0" /> <span>Tax & Cassa</span>
            </Link>
            <Link to="/team" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/team') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <Users className="h-4 w-4 flex-shrink-0" /> <span>Squadra</span>
            </Link>
            <Link to="/pastes" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/pastes') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <Croissant className="h-4 w-4 flex-shrink-0" /> <span>Paste</span>
            </Link>
            <Link to="/stats" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/stats') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <BarChart2 className="h-4 w-4 flex-shrink-0" /> <span>Statistiche</span>
            </Link>
            <Link to="/scout" className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-sm font-semibold transition-all ${isActive('/scout') ? 'bg-[#0A4059]/25 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_14px_rgba(56,189,248,0.2)]' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <Activity className="h-4 w-4 flex-shrink-0" /> <span>Scoutman</span>
            </Link>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button onClick={toggleTheme} className="h-8 w-8 flex items-center justify-center text-text-secondary hover:text-text-primary rounded-full transition-colors hover:bg-surface border border-transparent hover:border-border">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          
          <button onClick={logout} className="h-8 w-8 flex items-center justify-center text-text-secondary hover:text-danger rounded-full transition-colors hover:bg-danger/10">
            <LogOut className="h-4 w-4" />
          </button>

          <div className="relative" ref={desktopMenuRef}>
            <button
              onClick={() => setDesktopMenuOpen((prev) => !prev)}
              className="flex items-center hover:bg-surface-hover rounded-xl py-1 px-2 transition-colors cursor-pointer border border-transparent hover:border-border ml-1"
              title="Menu Profilo e Logout"
            >
              <div className="h-8 w-8 rounded-full bg-[#0A4059] dark:bg-[#38BDF8]/20 border border-[#2A7EA2]/40 flex items-center justify-center text-sm font-bold text-[#38BDF8]">
                {(user?.name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
              </div>
              <div className="ml-2 overflow-hidden hidden lg:block text-left">
                <p className="text-sm font-medium text-text-primary truncate max-w-[100px]">{user?.name || 'Utente'}</p>
              </div>
            </button>

            <AnimatePresence>
              {desktopMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 w-64 bg-[#0F1726] border border-white/10 rounded-2xl shadow-2xl p-2 z-50 divide-y divide-white/10 backdrop-blur-xl"
                >
                  <div className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-[#38BDF8]/15 border border-[#2A7EA2]/40 text-[#38BDF8] flex items-center justify-center text-sm font-black shadow-inner shrink-0">
                        {(user?.name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#F8FAFC] truncate">{user?.name || 'Atleta'}</p>
                        <p className="text-[11px] text-text-tertiary truncate font-mono">{user?.email}</p>
                      </div>
                    </div>
                  </div>

                  <div className="py-1.5 space-y-0.5">
                    <Link
                      to="/profile"
                      onClick={() => setDesktopMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                    >
                      <User className="w-4 h-4 text-[#38BDF8]" />
                      <span>Il Mio Profilo</span>
                    </Link>
                    <Link
                      to="/team"
                      onClick={() => setDesktopMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                    >
                      <Users className="w-4 h-4 text-[#38BDF8]" />
                      <span>Rosa Squadra</span>
                    </Link>
                    <Link
                      to="/certificates"
                      onClick={() => setDesktopMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                    >
                      <FileHeart className="w-4 h-4 text-[#38BDF8]" />
                      <span>Certificati Medici</span>
                    </Link>
                  </div>

                  <div className="pt-1.5">
                    <button
                      onClick={() => {
                        setDesktopMenuOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-danger hover:bg-danger/10 transition-colors cursor-pointer text-left"
                    >
                      <LogOut className="w-4 h-4 text-danger shrink-0" />
                      <span>Esci dallo Spogliatoio (Logout)</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 relative min-h-screen pb-20 md:pb-0 overflow-y-auto">
        {/* TopBar (Mobile Header) */}
        <header className="md:hidden sticky top-0 z-30 h-14 bg-[#070B12]/90 backdrop-blur-md border-b border-white/[0.08] px-4 flex items-center justify-between shadow-sm">
          <Link to="/dashboard" className="flex items-center transition-transform hover:scale-105">
            <VolleyLogo size="sm" />
          </Link>
          <div className="flex items-center space-x-3">
            <button onClick={toggleTheme} className="h-8 w-8 rounded-full bg-surface border border-border flex items-center justify-center text-text-secondary active:scale-95 transition-transform">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button className="h-8 w-8 rounded-full bg-surface border border-border flex items-center justify-center text-text-secondary active:scale-95 transition-transform">
              <Bell className="h-4 w-4" />
            </button>
            {/* Avatar Profile Button with Logout Dropdown */}
            <div className="relative" ref={mobileMenuRef}>
              <button 
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-black active:scale-95 transition-all cursor-pointer border ${
                  mobileMenuOpen 
                    ? 'bg-[#38BDF8] text-[#070B12] border-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.5)]' 
                    : 'bg-[#0A4059] dark:bg-[#38BDF8]/20 border border-[#2A7EA2]/40 text-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.2)]'
                }`}
                title="Menu Profilo e Logout"
                aria-label="Profilo e Logout"
                aria-expanded={mobileMenuOpen}
              >
                {(user?.name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
              </button>

              <AnimatePresence>
                {mobileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-10 w-64 bg-[#0F1726] border border-white/10 rounded-2xl shadow-2xl p-2 z-50 divide-y divide-white/10 backdrop-blur-xl"
                  >
                    <div className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-[#38BDF8]/15 border border-[#2A7EA2]/40 text-[#38BDF8] flex items-center justify-center text-sm font-black shadow-inner shrink-0">
                          {(user?.name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[#F8FAFC] truncate">{user?.name || 'Atleta'}</p>
                          <p className="text-[11px] text-text-tertiary truncate font-mono">{user?.email}</p>
                        </div>
                      </div>
                    </div>

                    <div className="py-1.5 space-y-0.5">
                      <Link
                        to="/profile"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                      >
                        <User className="w-4 h-4 text-[#38BDF8]" />
                        <span>Il Mio Profilo</span>
                      </Link>
                      <Link
                        to="/team"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                      >
                        <Users className="w-4 h-4 text-[#38BDF8]" />
                        <span>Rosa Squadra</span>
                      </Link>
                      <Link
                        to="/certificates"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                      >
                        <FileHeart className="w-4 h-4 text-[#38BDF8]" />
                        <span>Certificati Medici</span>
                      </Link>
                      <Link
                        to="/scout"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-[#162238] transition-colors"
                      >
                        <Activity className="w-4 h-4 text-[#38BDF8]" />
                        <span>Scoutman & Match Analysis</span>
                      </Link>
                    </div>

                    <div className="pt-1.5">
                      <button
                        onClick={() => {
                          setMobileMenuOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-danger hover:bg-danger/10 transition-colors cursor-pointer text-left"
                      >
                        <LogOut className="w-4 h-4 text-danger shrink-0" />
                        <span>Esci dallo Spogliatoio (Logout)</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page Content with AnimatePresence */}
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, filter: 'blur(8px)', scale: 0.98 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(8px)', scale: 0.98 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="p-4 md:p-8 max-w-5xl mx-auto h-full"
          >
            <Routes>
              <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
              <Route path="/events" element={<ProtectedRoute><Events /></ProtectedRoute>} />
              <Route path="/team" element={<ProtectedRoute><Team /></ProtectedRoute>} />
              <Route path="/treasury" element={<ProtectedRoute><Treasury /></ProtectedRoute>} />
              <Route path="/pastes" element={<ProtectedRoute><Pastes /></ProtectedRoute>} />
              <Route path="/stats" element={<ProtectedRoute><Stats /></ProtectedRoute>} />
              <Route path="/scout" element={<ProtectedRoute><Scout /></ProtectedRoute>} />
              <Route path="/certificates" element={<ProtectedRoute><Certificates /></ProtectedRoute>} />
              <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
              <Route path="/auth/facebook/callback" element={<FacebookCallback />} />
        <Route path="/auth/google/callback" element={<GoogleCallback />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/cookie-policy" element={<CookiePolicy />} />
              <Route path="/data-deletion" element={<DataDeletion />} />
              <Route path="/support" element={<Support />} />
              <Route path="/guides" element={<Guides />} />
              <Route path="*" element={<Navigate to="/dashboard" />} />
            </Routes>
          </motion.div>
        </AnimatePresence>

        <Footer />
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 w-full h-16 bg-[#070B12]/95 backdrop-blur-lg border-t border-white/[0.08] z-50 px-2 pb-safe shadow-2xl">
        <div className="flex items-center justify-around h-full">
          <BottomNavItem to="/dashboard" icon={Home} label="Home" />
          <BottomNavItem to="/events" icon={Calendar} label="Eventi" />
          <BottomNavItem to="/treasury" icon={WalletCards} label="Cassa" />
          <BottomNavItem to="/team" icon={Users} label="Squadra" />
          <BottomNavItem to="/profile" icon={User} label="Profilo" />
        </div>
      </nav>

    </div>
  );
}
