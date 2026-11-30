import React, { useState } from "react";
import {
  Menu,
  X,
  BookOpen,
  History,
  Settings,
  Info,
  Home,
  Layout,
  FileText,
  CheckCircle2,
  ArrowRight,
  User
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "../lib/utils";

interface SidebarProps {
  onNavigate: (view: string) => void;
  currentView: string;
}

export default function Sidebar({ onNavigate, currentView }: SidebarProps) {
  const [isOpen, setIsOpen] = useState(false);

  const desktopLinks = [
    { id: "home", label: "Beranda" },
    { id: "preview", label: "Hasil Soal" },
    { id: "history", label: "Riwayat" },
    { id: "guide", label: "Panduan" },
    { id: "settings", label: "Pengaturan" },
  ];

  const mobileMenuItems = [
    { id: "home", label: "Beranda", icon: Home },
    { id: "generate", label: "Buat Soal", icon: Layout },
    { id: "preview", label: "Hasil Soal", icon: FileText },
    { id: "kunci", label: "Kunci Jawaban", icon: CheckCircle2 },
    { id: "history", label: "Riwayat Soal", icon: History },
    { id: "guide", label: "Petunjuk Penggunaan", icon: BookOpen },
    { id: "settings", label: "Pengaturan API", icon: Settings },
    { id: "about", label: "Informasi Pengembang", icon: Info },
  ];

  const handleNav = (id: string) => {
    onNavigate(id);
    setIsOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <button
            type="button"
            onClick={() => handleNav("home")}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg py-1"
          >
            <span className="w-8 h-8 rounded-lg bg-green-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Super Soal <span className="text-orange-600">Pintar</span>
            </span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7"
          >
            {desktopLinks.map((link) => {
              const isActive =
                currentView === link.id ||
                (link.id === "preview" && currentView === "kunci");
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNav(link.id)}
                  className={cn(
                    "relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded",
                    isActive
                      ? "text-slate-900 font-semibold"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {link.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-green-600 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav("generate")}
              className={cn(
                "hidden md:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                currentView === "generate"
                  ? "bg-slate-900 text-white"
                  : "bg-green-600 text-white hover:bg-green-700"
              )}
            >
              <span>Buat Soal</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              aria-label={isOpen ? "Tutup menu" : "Buka menu"}
              className="md:hidden p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40 md:hidden print:hidden"
          />
        )}
      </AnimatePresence>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", damping: 26, stiffness: 260 }}
            className="fixed top-0 left-0 h-full w-72 bg-white border-r border-slate-200 z-50 flex flex-col md:hidden print:hidden"
          >
            <div className="px-5 h-16 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center text-white">
                  <BookOpen className="w-4 h-4" />
                </span>
                <span className="font-display text-base font-bold text-slate-900">
                  Super Soal <span className="text-orange-600">Pintar</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup navigasi"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-4 space-y-1">
              {mobileMenuItems.map((item) => {
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={cn(
                      "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors",
                      isActive
                        ? "bg-green-50 text-green-700 font-semibold"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                    )}
                  >
                    <item.icon
                      className={cn(
                        "w-4 h-4 shrink-0",
                        isActive ? "text-green-600" : "text-slate-400"
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-200 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-orange-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    Achmad Firmansyah
                  </p>
                  <p className="text-xs text-slate-500 truncate">Pengembang</p>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
