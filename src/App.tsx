import React, { useState, useEffect } from "react";
import Sidebar from "./components/Sidebar";
import ExamForm from "./components/ExamForm";
import ExamPreview from "./components/ExamPreview";
import {
  generateExam,
  GEMINI_MODELS,
  getDefaultModelForPlan,
  getStoredUserApiKey,
  USER_GEMINI_KEY_STORAGE,
  verifyGeminiConnection
} from "./lib/gemini";
import { ExamInput, ExamResult, GeminiModelId, GeminiPlan } from "./types";
import { cn } from "./lib/utils";
import {
  History,
  ArrowRight,
  CheckCircle2,
  Github,
  Mail,
  Globe,
  MessageSquare,
  Trash2,
  Search,
  AlertCircle,
  X,
  SlidersHorizontal,
  FileText,
  GraduationCap,
  Sparkles,
  ShieldCheck
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

import heroTeacherImg from "./assets/images/hero_teacher_workspace_1796002439227.jpg";
import studentsLearningImg from "./assets/images/feature_students_learning_1796002435169.jpg";
import teacherGradingImg from "./assets/images/feature_teacher_grading_1796002434738.jpg";
import emptyClassroomImg from "./assets/images/empty_state_classroom_1796002436601.jpg";

interface ToastMessage {
  id: string;
  message: string;
  type: "success" | "error";
}

function IllustrationFrame({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        className={cn(
          "bg-gradient-to-br from-green-50 via-slate-50 to-orange-50 flex flex-col items-center justify-center p-8 text-center border border-slate-200",
          className
        )}
      >
        <GraduationCap className="w-12 h-12 text-green-600 mb-3" />
        <p className="text-sm font-medium text-slate-700 max-w-xs">{alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}

const EXAM_HISTORY_KEY = "exam_history";
const ACTIVE_EXAM_ID_KEY = "active_exam_id";

function loadSavedHistory(): ExamResult[] {
  try {
    const raw = localStorage.getItem(EXAM_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ExamResult =>
        Boolean(item && typeof item === "object" && item.id && item.input && Array.isArray(item.questions))
    );
  } catch {
    return [];
  }
}

function saveHistorySafely(items: ExamResult[]): boolean {
  const trySave = (candidate: ExamResult[]) => {
    localStorage.setItem(EXAM_HISTORY_KEY, JSON.stringify(candidate));
    return true;
  };

  try {
    return trySave(items);
  } catch {
    // Fallback 1: compact older entries (keep full data on the newest 3 exams)
    try {
      const compacted = items.map((item, idx) =>
        idx < 3
          ? item
          : {
              ...item,
              input: {
                ...item.input,
                referenceContent: item.input.referenceContent?.slice(0, 1500) || "",
                kopHeader: item.input.kopHeader
                  ? { ...item.input.kopHeader, leftLogo: undefined, rightLogo: undefined }
                  : undefined,
              },
            }
      );
      return trySave(compacted);
    } catch {
      // Fallback 2: trim oldest entries until storage quota succeeds
      for (let limit = Math.min(items.length - 1, 20); limit >= 1; limit--) {
        try {
          const trimmed = items.slice(0, limit).map((item, idx) =>
            idx === 0
              ? item
              : {
                  ...item,
                  input: {
                    ...item.input,
                    referenceContent: "",
                    kopHeader: item.input.kopHeader
                      ? { ...item.input.kopHeader, leftLogo: undefined, rightLogo: undefined }
                      : undefined,
                  },
                }
          );
          return trySave(trimmed);
        } catch {
          // keep reducing
        }
      }
      return false;
    }
  }
}

export default function App() {
  const [currentView, setCurrentView] = useState("home");
  const [isLoading, setIsLoading] = useState(false);
  const [history, setHistory] = useState<ExamResult[]>(() => loadSavedHistory());
  const [examResult, setExamResult] = useState<ExamResult | null>(() => {
    const initialHistory = loadSavedHistory();
    if (initialHistory.length === 0) return null;
    try {
      const activeId = localStorage.getItem(ACTIVE_EXAM_ID_KEY);
      if (activeId) {
        const matched = initialHistory.find((item) => item.id === activeId);
        if (matched) return matched;
      }
    } catch {
      // ignore storage errors
    }
    return initialHistory[0];
  });
  const [historySearch, setHistorySearch] = useState("");
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [accessCodeInput, setAccessCodeInput] = useState(() => getStoredUserApiKey());
  const [hasAccessCode, setHasAccessCode] = useState(() => Boolean(getStoredUserApiKey()));
  const [aiPlan, setAiPlan] = useState<GeminiPlan>(() => {
    const saved = localStorage.getItem("gemini_plan");
    return saved === "paid" ? "paid" : "free";
  });
  const [aiModel, setAiModel] = useState<GeminiModelId>(() => {
    const savedModel = localStorage.getItem("gemini_model") as GeminiModelId | null;
    const savedPlan = localStorage.getItem("gemini_plan") === "paid" ? "paid" : "free";
    if (savedModel && GEMINI_MODELS.some((m) => m.id === savedModel)) {
      return savedModel;
    }
    return getDefaultModelForPlan(savedPlan);
  });
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyVerifyStatus, setKeyVerifyStatus] = useState<{
    ok: boolean;
    message: string;
    suggestedPlan?: GeminiPlan;
  } | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [devAvatarError, setDevAvatarError] = useState(false);

  const notify = (message: string, type: "success" | "error" = "success") => {
    const id = crypto.randomUUID();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  };

  const handleChangeAiPlan = (plan: GeminiPlan) => {
    setAiPlan(plan);
    localStorage.setItem("gemini_plan", plan);
    const matching = GEMINI_MODELS.some((m) => m.id === aiModel && m.plan === plan);
    if (!matching) {
      const nextModel = getDefaultModelForPlan(plan);
      setAiModel(nextModel);
      localStorage.setItem("gemini_model", nextModel);
    }
    setKeyVerifyStatus(null);
  };

  const handleChangeAiModel = (model: GeminiModelId) => {
    setAiModel(model);
    localStorage.setItem("gemini_model", model);
    setKeyVerifyStatus(null);
  };

  const openSettingsModal = () => {
    setAccessCodeInput(getStoredUserApiKey());
    setShowSettingsModal(true);
  };

  const handleNavigate = (view: string) => {
    if (view === "settings") {
      openSettingsModal();
      return;
    }
    setCurrentView(view);
  };

  // Persist history to localStorage whenever it changes
  useEffect(() => {
    saveHistorySafely(history);
  }, [history]);

  // Persist active exam ID so Hasil Soal remains available across reloads
  useEffect(() => {
    try {
      if (examResult?.id) {
        localStorage.setItem(ACTIVE_EXAM_ID_KEY, examResult.id);
      } else {
        localStorage.removeItem(ACTIVE_EXAM_ID_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [examResult?.id]);

  const handleSaveAccessCode = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = accessCodeInput.trim();
    if (trimmed) {
      localStorage.setItem(USER_GEMINI_KEY_STORAGE, trimmed);
      setHasAccessCode(true);
      setKeyVerifyStatus(null);
      setShowSettingsModal(false);
      notify("Kode Akses Pribadi berhasil disimpan.", "success");
    } else {
      localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
      setHasAccessCode(false);
      setKeyVerifyStatus(null);
      setShowSettingsModal(false);
      notify("Kode Akses Pribadi dihapus dari penyimpanan browser.", "success");
    }
  };

  const handleVerifyConnection = async () => {
    setIsTestingKey(true);
    setKeyVerifyStatus(null);
    try {
      const res = await verifyGeminiConnection(aiPlan, aiModel);
      setKeyVerifyStatus(res);
      notify(res.message, res.ok ? "success" : "error");
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleGenerate = async (input: ExamInput) => {
    setIsLoading(true);
    try {
      const activePlan = input.aiConfig?.plan || aiPlan;
      const activeModel = input.aiConfig?.model || aiModel;
      const result = await generateExam(input, {
        plan: activePlan,
        model: activeModel,
      });
      setExamResult(result);
      setHistory((prev) => {
        const next = [result, ...prev.filter((item) => item.id !== result.id)];
        saveHistorySafely(next);
        return next;
      });
      setCurrentView("preview");
      notify(
        `Berhasil menyusun ${result.questions.length} soal dengan ${result.aiMeta?.model || activeModel}.`,
        "success"
      );
    } catch (error: any) {
      console.error("Generation failed:", error);
      const errorMsg = error?.message || "";
      const errorCode = error?.code || "";
      if (
        errorCode === "RESOURCE_EXHAUSTED" ||
        errorMsg.includes("429") ||
        errorMsg.includes("RESOURCE_EXHAUSTED")
      ) {
        setShowQuotaModal(true);
      } else if (
        errorCode === "SERVER_API_KEY_MISSING" ||
        errorCode === "PERMISSION_DENIED" ||
        errorMsg.includes("API_KEY_INVALID") ||
        errorMsg.includes("403")
      ) {
        notify(
          errorMsg ||
            "Koneksi AI ditolak. Periksa Kode Akses Pribadi di Pengaturan atau GEMINI_API_KEY di server.",
          "error"
        );
      } else {
        notify(errorMsg || "Gagal membuat soal. Silakan coba lagi.", "error");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateExamResult = (updated: ExamResult) => {
    setExamResult(updated);
    setHistory((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      const next = exists
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...prev];
      saveHistorySafely(next);
      return next;
    });
  };

  const handleDeleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const remaining = history.filter((item) => item.id !== id);
    setHistory(remaining);
    saveHistorySafely(remaining);
    if (examResult?.id === id) {
      setExamResult(remaining[0] || null);
    }
    notify("Riwayat soal dihapus.", "success");
  };

  const filteredHistory = history.filter((item) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    const subject = (item.input?.subject || "").toLowerCase();
    const topic = (item.input?.topic || "").toLowerCase();
    const className = (item.input?.className || "").toLowerCase();
    return subject.includes(q) || topic.includes(q) || className.includes(q);
  });

  const renderView = () => {
    switch (currentView) {
      case "home":
        return (
          <div className="space-y-16 lg:space-y-24">
            {/* Hero Split Section */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch pt-2">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <p className="text-xs sm:text-sm font-semibold text-green-700 tracking-wide">
                  Kurikulum Merdeka <span aria-hidden="true">·</span> K13{" "}
                  <span aria-hidden="true">·</span> Taksonomi Bloom C1–C6
                </p>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold text-slate-900 leading-[1.1] tracking-tight text-balance">
                  Susun Naskah Ujian & Administrasi Guru Lebih Terstruktur
                </h1>

                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  Super Soal Pintar membantu guru menyusun soal ujian bermutu lengkap
                  dengan kisi-kisi, rubrik penilaian, kartu soal arsip, dan kunci
                  pembahasan dalam satu alur kerja yang siap dicetak.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setCurrentView("generate")}
                    className="inline-flex items-center gap-2 px-6 py-3.5 bg-green-600 text-white rounded-xl font-semibold text-sm sm:text-base hover:bg-green-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Mulai Buat Soal</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentView("guide")}
                    className="inline-flex items-center gap-2 px-6 py-3.5 bg-white text-slate-700 border border-slate-300 rounded-xl font-semibold text-sm sm:text-base hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Pelajari Panduan</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[300px] sm:min-h-[380px] rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <IllustrationFrame
                    src={heroTeacherImg}
                    alt="Ilustrasi guru Indonesia sedang menyusun naskah soal ujian dengan laptop dan buku materi di ruang kerja kelas"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Full-Width 4-Column Capability Strip */}
            <section
              aria-label="Kelengkapan dokumen ujian"
              className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
            >
              {[
                {
                  num: "01.",
                  title: "8 Bentuk Soal",
                  desc: "Pilihan ganda, kompleks, menjodohkan, benar/salah, isian hingga esai.",
                },
                {
                  num: "02.",
                  title: "Kisi-Kisi Otomatis",
                  desc: "Pemetaan KD/CP, indikator soal operasional, dan level kognitif.",
                },
                {
                  num: "03.",
                  title: "Rubrik & Kartu Soal",
                  desc: "Standar arsip guru lengkap dengan butir soal dan pedoman skor.",
                },
                {
                  num: "04.",
                  title: "Ekspor Siap Cetak",
                  desc: "Unduh dokumen format PDF A4, Word (.docx), atau cetak langsung.",
                },
              ].map((item) => (
                <div key={item.num} className="p-6 space-y-2">
                  <span className="font-mono text-xs font-semibold text-orange-600 tabular-nums">
                    {item.num}
                  </span>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </section>

            {/* Editorial Showcase 1: Teacher Grading & Complete Administration */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="aspect-4/3 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <IllustrationFrame
                    src={teacherGradingImg}
                    alt="Ilustrasi guru memeriksa kartu soal, kisi-kisi, dan kunci jawaban ujian"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="lg:col-span-6 order-1 lg:order-2 space-y-5">
                <p className="text-xs font-semibold text-orange-600 tracking-wide">
                  Administrasi Ujian Terintegrasi
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
                  Satu Kali Generate untuk Seluruh Perangkat Evaluasi
                </h2>
                <p className="text-base text-slate-600 leading-relaxed">
                  Tidak perlu menyusun dokumen pendukung secara terpisah. Setiap butir
                  soal langsung terhubung 1:1 dengan tabel kisi-kisi, rubrik penskoran,
                  kartu soal formal, serta kunci jawaban lengkap dengan pembahasannya.
                </p>
                <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-6">
                  <div>
                    <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                      5 Dokumen
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sinkron otomatis per nomor soal
                    </p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-bold text-slate-900">
                      Edit Langsung
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ubah teks, opsi, kunci & gambar soal
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Editorial Showcase 2: Student Learning & Curriculum Adaptation */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-semibold text-green-700 tracking-wide">
                  Adaptif Kurikulum & Materi Ajar
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
                  Soal Kontekstual Sesuai Tingkat Kemampuan Siswa
                </h2>
                <p className="text-base text-slate-600 leading-relaxed">
                  Atur proporsi tingkat kesulitan (Mudah, Sedang, Sulit) serta sebaran
                  level kognitif Bloom dari C1 hingga C6. Anda juga dapat melampirkan
                  catatan atau materi ajar agar soal tetap selaras dengan bahasan kelas.
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2 text-sm text-slate-700">
                  <button
                    type="button"
                    onClick={() => setCurrentView("generate")}
                    className="inline-flex items-center gap-1.5 font-semibold text-green-700 hover:text-green-800 transition-colors"
                  >
                    <span>Coba Konfigurasi Soal</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentView("about")}
                    className="font-medium text-slate-600 hover:text-slate-900 transition-colors"
                  >
                    Tentang Pengembang
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="aspect-4/3 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <IllustrationFrame
                    src={studentsLearningImg}
                    alt="Ilustrasi siswa berdiskusi dan belajar bersama di perpustakaan sekolah modern"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Quick Resume from History if available */}
            {history.length > 0 && (
              <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Arsip Soal Terakhir
                    </h2>
                    <p className="text-xs text-slate-500">
                      Lanjutkan mengedit atau mengekspor paket soal yang baru dibuat
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentView("history")}
                    className="text-xs font-semibold text-green-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Lihat Semua ({history.length})
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {history.slice(0, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setExamResult(item);
                        setCurrentView("preview");
                      }}
                      className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-green-700 truncate">
                          {item.input.subject} — {item.input.topic}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Kelas {item.input.className} · {item.questions.length} Soal ·{" "}
                          {new Date(item.timestamp).toLocaleDateString("id-ID", {
                            dateStyle: "medium",
                          })}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-green-600 shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        );

      case "generate":
        return (
          <div className="space-y-8">
            <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-orange-600 mb-1">
                  Workspace Penyusunan Soal
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Konfigurasi Paket Soal Ujian
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Lengkapi identitas sekolah, materi ajar, dan distribusi soal di bawah ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurrentView("guide")}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Butuh petunjuk? Lihat Panduan
              </button>
            </div>
            <ExamForm
              onSubmit={handleGenerate}
              isLoading={isLoading}
              aiPlan={aiPlan}
              aiModel={aiModel}
              onChangeAiPlan={handleChangeAiPlan}
              onChangeAiModel={handleChangeAiModel}
              onOpenSettings={openSettingsModal}
            />
          </div>
        );

      case "preview":
      case "kunci":
        return examResult ? (
          <div className="space-y-6">
            <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
              <div>
                <p className="text-xs font-semibold text-green-700 mb-1">
                  Pratinjau & Editor Dokumen
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {examResult.input.subject} — {examResult.input.topic}
                </h1>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {examResult.input.schoolName} · Kelas {examResult.input.className} ·{" "}
                  {examResult.questions.length} Butir Soal
                  {examResult.aiMeta?.model ? ` · ${examResult.aiMeta.model}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurrentView("generate")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <PlusIcon /> Buat Paket Baru
              </button>
            </div>
            <ExamPreview
              result={examResult}
              onUpdate={handleUpdateExamResult}
              initialTab={currentView === "kunci" ? "kunci" : "soal"}
              onNotify={notify}
            />
          </div>
        ) : (
          <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-6">
            <div className="max-w-sm mx-auto aspect-4/3 rounded-xl overflow-hidden border border-slate-100">
              <IllustrationFrame
                src={emptyClassroomImg}
                alt="Meja belajar guru yang rapi menunggu soal baru dibuat"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Belum Ada Paket Soal yang Dibuka
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Buat paket soal baru terlebih dahulu atau pilih salah satu arsip dari
                halaman Riwayat Soal.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setCurrentView("generate")}
                className="px-5 py-2.5 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 transition-colors"
              >
                Buat Soal Sekarang
              </button>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCurrentView("history")}
                  className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors"
                >
                  Buka Riwayat ({history.length})
                </button>
              )}
            </div>
          </div>
        );

      case "history":
        return (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Riwayat Paket Soal
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Semua naskah ujian yang tersimpan secara lokal di perangkat Anda
                </p>
              </div>
              {history.length > 0 && (
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Cari mapel atau topik..."
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-orange-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 outline-none text-sm"
                  />
                </div>
              )}
            </div>

            {history.length === 0 ? (
              <div className="bg-white p-8 sm:p-12 rounded-2xl border border-slate-200 text-center space-y-6">
                <div className="max-w-xs mx-auto aspect-4/3 rounded-xl overflow-hidden border border-slate-100">
                  <IllustrationFrame
                    src={emptyClassroomImg}
                    alt="Belum ada riwayat paket soal"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Belum Ada Riwayat Pembuatan Soal
                  </h2>
                  <p className="text-sm text-slate-500">
                    Soal yang berhasil dibuat akan tersimpan otomatis di sini agar
                    mudah diakses kembali.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentView("generate")}
                  className="bg-green-600 text-white px-6 py-2.5 rounded-xl text-sm font-semibold hover:bg-green-700 transition-colors"
                >
                  Buat Soal Pertama
                </button>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-3">
                <History className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-600">
                  Tidak ada riwayat yang cocok dengan kata kunci "{historySearch}".
                </p>
                <button
                  type="button"
                  onClick={() => setHistorySearch("")}
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  Tampilkan semua riwayat
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {filteredHistory.map((item) => {
                  const isActive = examResult?.id === item.id;
                  const subject = item.input?.subject || "Mata Pelajaran";
                  const topic = item.input?.topic || "Paket Soal";
                  const className = item.input?.className || "-";
                  const questionCount = item.questions?.length || 0;
                  return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setExamResult(item);
                      setCurrentView("preview");
                    }}
                    className={cn(
                      "p-5 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-4 group",
                      isActive && "bg-green-50/40"
                    )}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-11 h-11 bg-green-50 border border-green-200 rounded-xl flex items-center justify-center text-green-700 font-display font-bold text-lg shrink-0">
                        {subject.charAt(0).toUpperCase() || "S"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-slate-900 group-hover:text-green-700 transition-colors truncate">
                            {subject} — {topic}
                          </h3>
                          {isActive && (
                            <span className="text-[11px] font-semibold text-green-700 shrink-0">
                              · Aktif
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                          {new Date(item.timestamp).toLocaleDateString("id-ID", {
                            dateStyle: "long",
                          })}{" "}
                          · Kelas {className} · {questionCount} Soal
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleDeleteHistoryItem(item.id, e)}
                        aria-label="Hapus riwayat"
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-green-600 transition-colors" />
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        );

      case "guide":
        return (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-8">
              <div className="border-b border-slate-100 pb-4">
                <p className="text-xs font-semibold text-orange-600 mb-1">
                  Panduan Langkah demi Langkah
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Cara Menggunakan Super Soal Pintar
                </h1>
              </div>

              <div className="space-y-6">
                {[
                  {
                    step: "01",
                    title: "Pilih Kurikulum & Identitas",
                    desc: "Masukkan tanggal ujian, sekolah, jenjang, kelas/fase, mata pelajaran, dan topik materi sesuai kebutuhan.",
                  },
                  {
                    step: "02",
                    title: "Input Materi Referensi",
                    desc: "Lampirkan file materi (.txt, .md, .pdf) atau tempelkan ringkasan bab agar soal tetap selaras dengan modul ajar Anda.",
                  },
                  {
                    step: "03",
                    title: "Atur Konfigurasi & Level Kognitif",
                    desc: "Tentukan bentuk soal (Pilihan Ganda, Uraian, Menjodohkan, dll), persentase kesulitan, dan level Taksonomi Bloom C1–C6.",
                  },
                  {
                    step: "04",
                    title: "Generate & Sunting Hasil",
                    desc: "Setelah paket soal selesai disusun, Anda dapat mengedit teks soal, pilihan jawaban, kunci, pembahasan, atau menambahkan gambar pendukung.",
                  },
                  {
                    step: "05",
                    title: "Ekspor ke PDF, Word, atau Cetak",
                    desc: "Pilih tab Naskah Soal, Kisi-kisi, Rubrik, Kartu Soal, atau Kunci Jawaban lalu unduh sebagai PDF A4 maupun Word (.docx).",
                  },
                ].map((item) => (
                  <div key={item.step} className="flex gap-4">
                    <div className="w-9 h-9 bg-orange-50 border border-orange-200 text-orange-700 rounded-xl flex items-center justify-center font-mono text-xs font-bold shrink-0 tabular-nums">
                      {item.step}
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display font-bold text-slate-900 text-base">
                        {item.title}
                      </h2>
                      <p className="text-slate-600 text-sm leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCurrentView("generate")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 transition-colors"
                >
                  <span>Mulai Susun Soal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="aspect-4/3 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <IllustrationFrame
                  src={teacherGradingImg}
                  alt="Guru memeriksa kelengkapan dokumen soal ujian"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="bg-white p-6 rounded-2xl border border-orange-200 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 bg-orange-50 border border-orange-200 text-orange-600 rounded-xl flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-orange-600 uppercase tracking-wide">
                      Pengaturan Perangkat
                    </p>
                    <h3 className="font-display font-bold text-slate-900 text-base">
                      Cara Mendapatkan Kode Akses Pribadi (AI Studio)
                    </h3>
                  </div>
                </div>

                <ol className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-decimal list-inside">
                  <li>
                    Buka{" "}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-green-700 underline underline-offset-2 hover:text-green-800"
                    >
                      Google AI Studio (aistudio.google.com/apikey)
                    </a>{" "}
                    dan masuk dengan akun Google Anda.
                  </li>
                  <li>
                    Klik tombol <span className="font-semibold text-slate-800">Create API key</span>,
                    pilih proyek jika diminta, lalu salin kode API Key yang dihasilkan.
                  </li>
                  <li>
                    Buka menu <span className="font-semibold text-slate-800">Pengaturan</span> pada
                    aplikasi ini, tempelkan API Key ke kolom{" "}
                    <span className="font-semibold text-slate-800">Kode Akses Pribadi</span>, lalu
                    klik <span className="font-semibold text-slate-800">Simpan</span>.
                  </li>
                  <li>
                    Kode akses disimpan secara pribadi di browser perangkat masing-masing sehingga
                    setiap pengguna dapat memakai kuota AI Studio miliknya sendiri.
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={openSettingsModal}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded-xl text-xs font-semibold hover:bg-orange-600 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Buka Pengaturan Kode Akses</span>
                </button>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2">
                <h3 className="font-display font-bold text-slate-900 text-base">
                  Tip Penyusunan Soal Optimal
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Untuk jumlah soal yang banyak (misal 20–40 butir), disarankan membagi
                  berdasarkan tipe soal per sesi agar pembahasan dan kartu soal tetap
                  tercetak utuh tanpa terpotong.
                </p>
              </div>
            </div>
          </div>
        );

      case "about":
        return (
          <div className="max-w-3xl mx-auto bg-white p-8 sm:p-10 rounded-2xl border border-slate-200 text-center space-y-8">
            <div className="relative inline-block">
              <div className="w-32 h-32 rounded-full p-1 bg-gradient-to-br from-green-600 to-orange-500 mx-auto">
                <div className="w-full h-full bg-white rounded-full flex items-center justify-center overflow-hidden">
                  {devAvatarError ? (
                    <span className="font-display text-2xl font-bold text-slate-700">
                      AF
                    </span>
                  ) : (
                    <img
                      src="https://image2url.com/r2/default/images/1775197487227-910f3183-7451-40ab-941b-30bfa2bddd75.png"
                      alt="Achmad Firmansyah — Pengembang Super Soal Pintar"
                      referrerPolicy="no-referrer"
                      onError={() => setDevAvatarError(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-green-700">
                Informasi Pengembang
              </p>
              <h1 className="font-display text-3xl font-bold text-slate-900">
                Achmad Firmansyah
              </h1>
              <p className="text-sm font-medium text-orange-600">
                Fullstack Developer & EdTech Builder
              </p>
              <p className="text-sm sm:text-base text-slate-600 max-w-md mx-auto pt-2 leading-relaxed">
                Berdedikasi menciptakan perangkat teknologi pendidikan yang membantu guru
                di Indonesia menyusun administrasi evaluasi secara efektif.
              </p>
            </div>

            <div className="flex justify-center gap-3">
              {[
                { icon: Github, link: "#", label: "GitHub" },
                { icon: Globe, link: "#", label: "Website" },
                { icon: Mail, link: "mailto:achmad@example.com", label: "Email" },
                { icon: MessageSquare, link: "#", label: "Pesan" },
              ].map((social, i) => (
                <a
                  key={i}
                  href={social.link}
                  aria-label={social.label}
                  className="p-3 bg-white border border-slate-200 rounded-xl text-slate-600 hover:border-orange-400 hover:text-orange-600 transition-colors"
                >
                  <social.icon className="w-5 h-5" />
                </a>
              ))}
            </div>

            <div className="bg-green-50 p-6 rounded-xl border border-green-200">
              <p className="text-sm text-green-900 font-medium italic leading-relaxed">
                "Teknologi bukan untuk menggantikan guru, tetapi memberdayakan guru agar
                memiliki lebih banyak waktu untuk hal terpenting: mendidik."
              </p>
            </div>
          </div>
        );

      case "settings":
        return (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-6">
              <div className="border-b border-slate-100 pb-4 flex items-center gap-3">
                <div className="w-9 h-9 bg-orange-50 text-orange-600 rounded-lg flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Pengaturan Model & Layanan AI
                  </h1>
                  <p className="text-xs text-slate-500">
                    Pilih paket dan model Gemini terbaru yang dijalankan langsung melalui server aplikasi
                  </p>
                </div>
              </div>

              {/* Plan Selection */}
              <div className="space-y-3">
                <label className="block text-sm font-semibold text-slate-800">
                  1. Pilih Paket Model Gemini
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleChangeAiPlan("free")}
                    className={cn(
                      "p-4 rounded-xl border text-left transition-colors space-y-1",
                      aiPlan === "free"
                        ? "border-green-600 bg-green-50/60"
                        : "border-slate-200 bg-white hover:border-orange-300"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-slate-900 text-sm">
                        Free Plan (Gratis)
                      </span>
                      {aiPlan === "free" && (
                        <CheckCircle2 className="w-4 h-4 text-green-600" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Menggunakan Gemini 4 Hydrogen atau Gemini 3.1 Flash Lite untuk pembuatan paket soal yang cepat dan hemat kuota.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChangeAiPlan("paid")}
                    className={cn(
                      "p-4 rounded-xl border text-left transition-colors space-y-1",
                      aiPlan === "paid"
                        ? "border-orange-500 bg-orange-50/50"
                        : "border-slate-200 bg-white hover:border-orange-300"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-slate-900 text-sm">
                        Langganan / Paid Plan
                      </span>
                      {aiPlan === "paid" && (
                        <CheckCircle2 className="w-4 h-4 text-orange-600" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Membuka Gemini 4 Neon, Argon & Carbon dengan penalaran mendalam untuk soal STEM dan HOTS (memerlukan billing aktif pada Secrets server).
                    </p>
                  </button>
                </div>
              </div>

              {/* Model Selection */}
              <div className="space-y-3">
                <label className="block text-sm font-semibold text-slate-800">
                  2. Pilih Model AI Default
                </label>
                <div className="space-y-2">
                  {GEMINI_MODELS.filter((m) => m.plan === aiPlan).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleChangeAiModel(m.id)}
                      className={cn(
                        "w-full p-3.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-3",
                        aiModel === m.id
                          ? "border-green-600 bg-green-50/40"
                          : "border-slate-200 bg-white hover:border-orange-300"
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                          <span className="font-semibold text-sm text-slate-900">
                            {m.name}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            · {m.badge}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{m.description}</p>
                      </div>
                      {aiModel === m.id && (
                        <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status & Verification */}
              <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      3. Kode Akses Pribadi & Uji Koneksi
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Kelola Kode Akses Pribadi Anda dan pastikan model dapat terhubung.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={openSettingsModal}
                      className="px-4 py-2.5 bg-orange-500 text-white rounded-xl font-semibold hover:bg-orange-600 transition-colors text-sm whitespace-nowrap shrink-0"
                    >
                      Atur Kode Akses
                    </button>
                    <button
                      type="button"
                      disabled={isTestingKey}
                      onClick={handleVerifyConnection}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-white border border-orange-300 hover:border-orange-500 text-slate-800 rounded-xl font-semibold hover:bg-orange-50/40 disabled:opacity-60 transition-colors text-sm whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-4 h-4 text-green-600" />
                      <span>{isTestingKey ? "Menguji..." : "Uji Koneksi"}</span>
                    </button>
                  </div>
                </div>

                {keyVerifyStatus && (
                  <div
                    className={cn(
                      "p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2",
                      keyVerifyStatus.ok
                        ? "bg-green-50 border-green-200 text-green-900"
                        : "bg-red-50 border-red-200 text-red-900"
                    )}
                  >
                    <span>{keyVerifyStatus.message}</span>
                    {keyVerifyStatus.suggestedPlan === "free" && (
                      <button
                        type="button"
                        onClick={() => handleChangeAiPlan("free")}
                        className="px-3 py-1.5 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-700 whitespace-nowrap shrink-0"
                      >
                        Pindah ke Free Plan
                      </button>
                    )}
                  </div>
                )}

                {!keyVerifyStatus && (
                  <div
                    className={cn(
                      "flex items-center gap-2 text-xs font-semibold rounded-lg px-3 py-2 border",
                      hasAccessCode
                        ? "text-green-700 bg-green-50 border-green-200"
                        : "text-orange-800 bg-orange-50 border-orange-200"
                    )}
                  >
                    {hasAccessCode ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {hasAccessCode
                        ? `Kode Akses Pribadi tersimpan (${aiPlan === "paid" ? "Langganan" : "Free Plan"} · ${aiModel}).`
                        : "Kode Akses Pribadi belum diisi. Klik Atur Kode Akses untuk memasukkannya."}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-green-100 selection:text-green-900">
      <Sidebar onNavigate={handleNavigate} currentView={currentView} />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
          >
            {renderView()}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-slate-200 bg-white print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>@supersoalpintar2026 — Achmad Firmansyah</p>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setCurrentView("kunci")}
              className="hover:text-slate-900 transition-colors"
            >
              Kunci Jawaban
            </button>
            <button
              type="button"
              onClick={() => setCurrentView("guide")}
              className="hover:text-slate-900 transition-colors"
            >
              Petunjuk
            </button>
            <button
              type="button"
              onClick={openSettingsModal}
              className="hover:text-slate-900 transition-colors"
            >
              Pengaturan AI
            </button>
            <button
              type="button"
              onClick={() => setCurrentView("about")}
              className="hover:text-slate-900 transition-colors"
            >
              Info Pengembang
            </button>
          </div>
        </div>
      </footer>

      {/* In-App Toast Notification (replaces window.alert) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.16 }}
            className="fixed bottom-5 right-5 z-50 max-w-sm print:hidden"
          >
            <div
              className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium",
                toast.type === "error"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : "bg-white border-slate-200 text-slate-900"
              )}
            >
              {toast.type === "error" ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
              )}
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Tutup notifikasi"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quota Exhausted Modal (replaces window.confirm) */}
      <AnimatePresence>
        {showQuotaModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-xl"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Kuota Permintaan AI Sedang Penuh
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {aiPlan === "paid"
                      ? "Model berbayar memerlukan Kode Akses Pribadi dengan kuota/billing aktif, atau Anda dapat beralih ke Free Plan."
                      : "Batas permintaan sementara tercapai. Silakan coba beberapa saat lagi atau perbarui Kode Akses Pribadi Anda di Pengaturan."}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuotaModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (aiPlan === "paid") {
                      handleChangeAiPlan("free");
                    } else {
                      handleChangeAiModel("gemini-3.1-flash-lite");
                    }
                    setShowQuotaModal(false);
                    openSettingsModal();
                  }}
                  className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-colors"
                >
                  {aiPlan === "paid" ? "Gunakan Free Plan" : "Buka Pengaturan"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Simple Settings Modal for Kode Akses Pribadi */}
      <AnimatePresence>
        {showSettingsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSettingsModal(false)}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          >
            <motion.form
              onSubmit={handleSaveAccessCode}
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Pengaturan (Settings)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  aria-label="Tutup pengaturan"
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="kode-akses-pribadi"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Kode Akses Pribadi
                </label>
                <input
                  id="kode-akses-pribadi"
                  type="password"
                  autoFocus
                  value={accessCodeInput}
                  onChange={(e) => setAccessCodeInput(e.target.value)}
                  placeholder="Masukkan Kode Akses Pribadi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-orange-300 text-slate-900 placeholder:text-slate-400 hover:border-orange-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 outline-none transition-colors text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-colors"
                >
                  Simpan
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PlusIcon() {
  return <FileText className="w-3.5 h-3.5" />;
}
