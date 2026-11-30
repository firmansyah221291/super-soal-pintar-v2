import React, { useState, useRef, useEffect } from "react";
import {
  Plus,
  Minus,
  Upload,
  BrainCircuit,
  School,
  BookOpen,
  BarChart3,
  ListChecks,
  FileCheck2,
  X,
  ArrowRight,
  Image as ImageIcon,
  FileBadge,
  Sparkles,
  KeyRound,
  RotateCcw,
  Calendar
} from "lucide-react";
import {
  ExamInput,
  Curriculum,
  QuestionType,
  CognitiveLevel,
  GeminiPlan,
  GeminiModelId,
  KopHeaderConfig
} from "../types";
import { GEMINI_MODELS, getDefaultModelForPlan } from "../lib/gemini";
import { cn, formatIndonesianDate, processLogoImage } from "../lib/utils";

interface ExamFormProps {
  onSubmit: (data: ExamInput) => void;
  isLoading: boolean;
  aiPlan: GeminiPlan;
  aiModel: GeminiModelId;
  onChangeAiPlan: (plan: GeminiPlan) => void;
  onChangeAiModel: (model: GeminiModelId) => void;
  onOpenSettings: () => void;
}

const COGNITIVE_LABELS: Record<CognitiveLevel, string> = {
  c1: "Mengingat",
  c2: "Memahami",
  c3: "Menerapkan",
  c4: "Menganalisis",
  c5: "Mengevaluasi",
  c6: "Mencipta",
};

const DEFAULT_KOP: KopHeaderConfig = {
  institutionName: "",
  schoolAddress: "",
  examTitle: "PENILAIAN AKHIR SEMESTER / SUMATIF",
  academicYear: "Tahun Pelajaran 2026/2027",
  examDuration: "90 Menit",
  leftLogo: "",
  rightLogo: "",
  showStudentIdentity: true,
  studentIdentityDefaults: {
    namaLengkap: "",
    nisn: "",
    kelas: "",
    nilai: "",
  },
};

export default function ExamForm({
  onSubmit,
  isLoading,
  aiPlan,
  aiModel,
  onChangeAiPlan,
  onChangeAiModel,
  onOpenSettings,
}: ExamFormProps) {
  const [formData, setFormData] = useState<ExamInput>(() => {
    let savedKop = DEFAULT_KOP;
    try {
      const raw = localStorage.getItem("kop_header_template");
      if (raw) {
        savedKop = { ...DEFAULT_KOP, ...JSON.parse(raw) };
      }
    } catch {
      savedKop = DEFAULT_KOP;
    }

    return {
      curriculum: "kurikulum merdeka",
      examDate: new Date().toISOString().slice(0, 10),
      schoolName: "",
      schoolLevel: "",
      className: "",
      phase: "",
      subject: "",
      topic: "",
      referenceType: "none",
      referenceContent: "",
      questionConfigs: [{ type: "pilihan ganda", count: 5 }],
      difficulty: { mudah: 30, sedang: 40, sulit: 30 },
      cognitiveLevels: ["c1", "c2", "c3"],
      kopHeader: savedKop,
    };
  });

  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [fileFeedback, setFileFeedback] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const leftLogoInputRef = useRef<HTMLInputElement>(null);
  const rightLogoInputRef = useRef<HTMLInputElement>(null);

  const kop = formData.kopHeader || DEFAULT_KOP;

  useEffect(() => {
    try {
      localStorage.setItem("kop_header_template", JSON.stringify(kop));
    } catch {
      // Ignore storage quota errors
    }
  }, [kop]);

  const updateKop = (patch: Partial<KopHeaderConfig>) => {
    setFormData((prev) => ({
      ...prev,
      kopHeader: {
        ...(prev.kopHeader || DEFAULT_KOP),
        ...patch,
      },
    }));
  };

  const handleLogoUpload = async (
    side: "leftLogo" | "rightLogo",
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const processedDataUrl = await processLogoImage(file, 320);
      updateKop({ [side]: processedDataUrl });
    } catch {
      // ignore invalid image
    }
  };

  const handleResetKop = () => {
    setFormData((prev) => ({
      ...prev,
      kopHeader: { ...DEFAULT_KOP },
    }));
    localStorage.removeItem("kop_header_template");
  };

  const curriculums: Curriculum[] = [
    "kurikulum merdeka",
    "kurikulum K13",
    "kurikulum berbasis cinta",
    "hybrid",
  ];
  const questionTypes: QuestionType[] = [
    "pilihan ganda",
    "benar/ salah",
    "mengurutkan",
    "pilihan ganda kompleks",
    "menjodohkan",
    "lebih dari satu pilihan",
    "isian singkat",
    "uraian/ esai",
  ];
  const cognitiveLevels: CognitiveLevel[] = ["c1", "c2", "c3", "c4", "c5", "c6"];

  const totalQuestions = formData.questionConfigs.reduce(
    (acc, curr) => acc + curr.count,
    0
  );

  const filteredModels = GEMINI_MODELS.filter((m) => m.plan === aiPlan);
  const activeModelMeta =
    GEMINI_MODELS.find((m) => m.id === aiModel) || filteredModels[0];

  const handleAddConfig = () => {
    setFormData({
      ...formData,
      questionConfigs: [
        ...formData.questionConfigs,
        { type: "pilihan ganda", count: 1 },
      ],
    });
  };

  const handleRemoveConfig = (index: number) => {
    if (formData.questionConfigs.length <= 1) return;
    const newConfigs = formData.questionConfigs.filter((_, i) => i !== index);
    setFormData({ ...formData, questionConfigs: newConfigs });
  };

  const updateConfig = (
    index: number,
    field: keyof typeof formData.questionConfigs[0],
    value: any
  ) => {
    const newConfigs = [...formData.questionConfigs];
    newConfigs[index] = { ...newConfigs[index], [field]: value };
    setFormData({ ...formData, questionConfigs: newConfigs });
  };

  const toggleCognitiveLevel = (level: CognitiveLevel) => {
    const current = formData.cognitiveLevels;
    if (current.includes(level)) {
      if (current.length === 1) return;
      setFormData({
        ...formData,
        cognitiveLevels: current.filter((l) => l !== level),
      });
    } else {
      setFormData({ ...formData, cognitiveLevels: [...current, level] });
    }
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setUploadedFileName(file.name);

    if (
      file.type === "text/plain" ||
      file.name.endsWith(".txt") ||
      file.name.endsWith(".md")
    ) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = (ev.target?.result as string) || "";
        setFormData((prev) => ({
          ...prev,
          referenceContent: text.slice(0, 12000),
        }));
        setFileFeedback(
          `Teks berhasil dimuat (${Math.min(text.length, 12000)} karakter).`
        );
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const raw = (ev.target?.result as string) || "";
        const printable = raw
          .replace(/[^\x20-\x7E\n\r]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const extracted =
          printable.length > 150
            ? printable.slice(0, 6000)
            : `Materi dari dokumen PDF: ${file.name}. Topik utama: ${
                formData.topic || "sesuai mata pelajaran"
              }.`;
        setFormData((prev) => ({ ...prev, referenceContent: extracted }));
        setFileFeedback(
          `File "${file.name}" dilampirkan. Anda juga dapat melengkapi catatan di tab Input Teks.`
        );
      };
      reader.readAsText(file);
    }
  };

  const inputBaseClass =
    "w-full px-3.5 py-2.5 rounded-xl bg-white border border-orange-300 text-slate-900 placeholder:text-slate-400 hover:border-orange-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 outline-none transition-colors text-sm";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          ...formData,
          aiConfig: { plan: aiPlan, model: aiModel },
        });
      }}
      className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pb-24 lg:pb-8"
    >
      {/* Left Column: Main Configuration Steps */}
      <div className="lg:col-span-8 space-y-6">
        {/* 01. Identitas & Kurikulum */}
        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-green-50 text-green-600 flex items-center justify-center shrink-0">
                <School className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  01. Identitas & Kurikulum
                </h2>
                <p className="text-xs text-slate-500">
                  Data sekolah, tanggal ujian, dan mata pelajaran
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Jenis Kurikulum
              </label>
              <select
                className={cn(inputBaseClass, "capitalize")}
                value={formData.curriculum}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    curriculum: e.target.value as Curriculum,
                  })
                }
              >
                {curriculums.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Tanggal Pelaksanaan Ujian
              </label>
              <div className="relative">
                <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="date"
                  required
                  className={cn(inputBaseClass, "pl-10")}
                  value={formData.examDate || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, examDate: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Nama Sekolah / Madrasah
              </label>
              <input
                required
                className={inputBaseClass}
                placeholder="Contoh: SMA Negeri 1 Jakarta"
                value={formData.schoolName}
                onChange={(e) =>
                  setFormData({ ...formData, schoolName: e.target.value })
                }
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Jenjang
                </label>
                <input
                  required
                  className={inputBaseClass}
                  placeholder="SMA"
                  value={formData.schoolLevel}
                  onChange={(e) =>
                    setFormData({ ...formData, schoolLevel: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Kelas
                </label>
                <input
                  required
                  className={inputBaseClass}
                  placeholder="XI"
                  value={formData.className}
                  onChange={(e) =>
                    setFormData({ ...formData, className: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Fase
                </label>
                <input
                  required
                  className={inputBaseClass}
                  placeholder="F"
                  value={formData.phase}
                  onChange={(e) =>
                    setFormData({ ...formData, phase: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Mata Pelajaran
              </label>
              <input
                required
                className={inputBaseClass}
                placeholder="Contoh: Matematika"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({ ...formData, subject: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Topik / Materi Pokok
              </label>
              <input
                required
                className={inputBaseClass}
                placeholder="Contoh: Trigonometri Dasar"
                value={formData.topic}
                onChange={(e) =>
                  setFormData({ ...formData, topic: e.target.value })
                }
              />
            </div>
          </div>
        </section>

        {/* 02. Menu Input Header Kop Soal & Logo Kiri/Kanan */}
        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                <FileBadge className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  02. Header Kop Soal & Logo Instansi
                </h2>
                <p className="text-xs text-slate-500">
                  Atur teks kop resmi dan unggah logo kiri (instansi) serta logo kanan (sekolah)
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetKop}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Kop</span>
            </button>
          </div>

          {/* Logo Uploaders: Kiri (Instansi) & Kanan (Sekolah) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Left Logo - Instansi / Dinas / Yayasan */}
            <div className="p-4 rounded-xl border border-orange-200 bg-orange-50/20 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Logo Kiri (Instansi / Dinas / Yayasan)
                </span>
                {kop.leftLogo && (
                  <button
                    type="button"
                    onClick={() => updateKop({ leftLogo: "" })}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    Hapus
                  </button>
                )}
              </div>

              <input
                ref={leftLogoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleLogoUpload("leftLogo", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {kop.leftLogo ? (
                    <img
                      src={kop.leftLogo}
                      alt="Logo Instansi Kiri"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => leftLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-orange-300 hover:border-orange-500 text-xs font-semibold text-slate-800 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-orange-600" />
                    <span>{kop.leftLogo ? "Ganti Logo Kiri" : "Upload Logo Kiri"}</span>
                  </button>
                  <p className="text-[11px] text-slate-500">
                    PNG transparan atau JPG (otomatis dioptimalkan).
                  </p>
                </div>
              </div>
            </div>

            {/* Right Logo - Sekolah */}
            <div className="p-4 rounded-xl border border-orange-200 bg-orange-50/20 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Logo Kanan (Logo Sekolah)
                </span>
                {kop.rightLogo && (
                  <button
                    type="button"
                    onClick={() => updateKop({ rightLogo: "" })}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    Hapus
                  </button>
                )}
              </div>

              <input
                ref={rightLogoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleLogoUpload("rightLogo", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {kop.rightLogo ? (
                    <img
                      src={kop.rightLogo}
                      alt="Logo Sekolah Kanan"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => rightLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-orange-300 hover:border-orange-500 text-xs font-semibold text-slate-800 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-orange-600" />
                    <span>{kop.rightLogo ? "Ganti Logo Kanan" : "Upload Logo Kanan"}</span>
                  </button>
                  <p className="text-[11px] text-slate-500">
                    Ditampilkan di sisi kanan atas kop naskah ujian.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Kop Header Text Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Nama Instansi Induk / Dinas / Yayasan (Baris Atas Kop)
              </label>
              <input
                className={inputBaseClass}
                placeholder="Contoh: PEMERINTAH PROVINSI DKI JAKARTA · DINAS PENDIDIKAN"
                value={kop.institutionName || ""}
                onChange={(e) => updateKop({ institutionName: e.target.value })}
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Alamat & Kontak Sekolah (Baris Bawah Nama Sekolah)
              </label>
              <input
                className={inputBaseClass}
                placeholder="Contoh: Jl. Pendidikan No. 10, Jakarta · Telp. (021) 555-0192 · Website: sman1.sch.id"
                value={kop.schoolAddress || ""}
                onChange={(e) => updateKop({ schoolAddress: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Judul Ujian pada Kop
              </label>
              <input
                className={inputBaseClass}
                placeholder="Contoh: PENILAIAN SUMATIF AKHIR SEMESTER"
                value={kop.examTitle || ""}
                onChange={(e) => updateKop({ examTitle: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Tahun Pelajaran
                </label>
                <input
                  className={inputBaseClass}
                  placeholder="2026/2027"
                  value={kop.academicYear || ""}
                  onChange={(e) => updateKop({ academicYear: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Alokasi Waktu
                </label>
                <input
                  className={inputBaseClass}
                  placeholder="90 Menit"
                  value={kop.examDuration || ""}
                  onChange={(e) => updateKop({ examDuration: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Tabel Identitas Ujian & Isian Siswa (Di Bawah Garis Kop) */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">
                  Tabel Identitas di Bawah Garis Header Kop
                </h3>
                <p className="text-xs text-slate-500">
                  Kolom <span className="font-semibold text-slate-700">Mata Pelajaran</span> &{" "}
                  <span className="font-semibold text-slate-700">Waktu Pengerjaan</span> terisi otomatis, berdampingan dengan isian identitas siswa.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
                <input
                  type="checkbox"
                  checked={kop.showStudentIdentity !== false}
                  onChange={(e) =>
                    updateKop({ showStudentIdentity: e.target.checked })
                  }
                  className="accent-green-600 w-4 h-4 rounded"
                />
                <span>Tampilkan Isian Identitas Siswa</span>
              </label>
            </div>

            {kop.showStudentIdentity !== false && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Nama Lengkap (Opsional)
                  </label>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-orange-300 focus:border-orange-500 outline-none text-xs"
                    placeholder="Kosongkan = garis isian"
                    value={kop.studentIdentityDefaults?.namaLengkap || ""}
                    onChange={(e) =>
                      updateKop({
                        studentIdentityDefaults: {
                          ...kop.studentIdentityDefaults,
                          namaLengkap: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    NISN / No. Absen (Opsional)
                  </label>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-orange-300 focus:border-orange-500 outline-none text-xs"
                    placeholder="Kosongkan = garis isian"
                    value={kop.studentIdentityDefaults?.nisn || ""}
                    onChange={(e) =>
                      updateKop({
                        studentIdentityDefaults: {
                          ...kop.studentIdentityDefaults,
                          nisn: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Kelas (Opsional)
                  </label>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-orange-300 focus:border-orange-500 outline-none text-xs"
                    placeholder="Kosongkan = garis isian"
                    value={kop.studentIdentityDefaults?.kelas || ""}
                    onChange={(e) =>
                      updateKop({
                        studentIdentityDefaults: {
                          ...kop.studentIdentityDefaults,
                          kelas: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Nilai (Opsional)
                  </label>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-orange-300 focus:border-orange-500 outline-none text-xs"
                    placeholder="Kosongkan = kotak nilai"
                    value={kop.studentIdentityDefaults?.nilai || ""}
                    onChange={(e) =>
                      updateKop({
                        studentIdentityDefaults: {
                          ...kop.studentIdentityDefaults,
                          nilai: e.target.value,
                        },
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>

          {/* Live Mini-Preview of Kop Soal & Tabel Identitas */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <p className="text-[11px] font-semibold text-slate-500">
              Pratinjau Tata Letak Kop Soal & Tabel Identitas
            </p>
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="grid grid-cols-[56px_1fr_56px] items-center gap-3 pb-3 border-b-4 border-double border-slate-900 text-center">
                <div className="h-14 flex items-center justify-center">
                  {kop.leftLogo ? (
                    <img
                      src={kop.leftLogo}
                      alt="Pratinjau logo kiri"
                      className="max-h-14 max-w-14 object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-300 border border-dashed border-slate-200 rounded px-1.5 py-2">
                      Logo Kiri
                    </span>
                  )}
                </div>

                <div className="min-w-0 space-y-0.5">
                  {kop.institutionName && (
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700 truncate">
                      {kop.institutionName}
                    </p>
                  )}
                  <p className="text-sm font-extrabold uppercase text-slate-900 truncate">
                    {formData.schoolName || "NAMA SEKOLAH / MADRASAH"}
                  </p>
                  {kop.schoolAddress && (
                    <p className="text-[10px] text-slate-500 truncate">
                      {kop.schoolAddress}
                    </p>
                  )}
                  <p className="text-xs font-bold uppercase text-slate-900 pt-0.5 truncate">
                    {kop.examTitle || "UJIAN AKHIR SEMESTER / PENILAIAN HARIAN"}
                  </p>
                  <p className="text-[10px] italic text-slate-600 truncate">
                    {kop.academicYear || "Tahun Pelajaran 2026/2027"}
                  </p>
                </div>

                <div className="h-14 flex items-center justify-center">
                  {kop.rightLogo ? (
                    <img
                      src={kop.rightLogo}
                      alt="Pratinjau logo kanan"
                      className="max-h-14 max-w-14 object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-300 border border-dashed border-slate-200 rounded px-1.5 py-2">
                      Logo Kanan
                    </span>
                  )}
                </div>
              </div>

              {/* Mini-preview bordered table under header line */}
              <table className="w-full border-collapse border border-slate-800 text-[10px] sm:text-[11px]">
                <tbody>
                  <tr>
                    <td className="border border-slate-800 px-2 py-1 w-1/2">
                      <span className="font-bold">Mata Pelajaran:</span>{" "}
                      {formData.subject || "— (otomatis)"}
                    </td>
                    {kop.showStudentIdentity !== false && (
                      <td className="border border-slate-800 px-2 py-1 w-1/2">
                        <span className="font-bold">Nama Lengkap:</span>{" "}
                        {kop.studentIdentityDefaults?.namaLengkap || ".............................."}
                      </td>
                    )}
                  </tr>
                  <tr>
                    <td className="border border-slate-800 px-2 py-1">
                      <span className="font-bold">Waktu Pengerjaan:</span>{" "}
                      {kop.examDuration || "90 Menit"}
                    </td>
                    {kop.showStudentIdentity !== false && (
                      <td className="border border-slate-800 px-2 py-1">
                        <span className="font-bold">NISN / No. Absen:</span>{" "}
                        {kop.studentIdentityDefaults?.nisn || ".............................."}
                      </td>
                    )}
                  </tr>
                  <tr>
                    <td className="border border-slate-800 px-2 py-1">
                      <span className="font-bold">Tanggal Ujian:</span>{" "}
                      {formData.examDate
                        ? formatIndonesianDate(formData.examDate)
                        : "— (otomatis)"}
                    </td>
                    {kop.showStudentIdentity !== false && (
                      <td className="border border-slate-800 px-2 py-1">
                        <span className="font-bold">Kelas:</span>{" "}
                        {kop.studentIdentityDefaults?.kelas || ".............................."}
                      </td>
                    )}
                  </tr>
                  <tr>
                    <td className="border border-slate-800 px-2 py-1">
                      <span className="font-bold">Kurikulum:</span>{" "}
                      <span className="capitalize">{formData.curriculum}</span>
                    </td>
                    {kop.showStudentIdentity !== false && (
                      <td className="border border-slate-800 px-2 py-1">
                        <span className="font-bold">Nilai:</span>{" "}
                        {kop.studentIdentityDefaults?.nilai || "[           ]"}
                      </td>
                    )}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 03. Materi Referensi */}
        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  03. Materi Referensi
                </h2>
                <p className="text-xs text-slate-500">
                  Opsional — lampirkan ringkasan ajar agar soal lebih kontekstual
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(["none", "pdf", "text"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() =>
                    setFormData({ ...formData, referenceType: type })
                  }
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0",
                    formData.referenceType === type
                      ? "bg-white text-slate-900 shadow-xs font-semibold"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {type === "none"
                    ? "Tanpa File"
                    : type === "pdf"
                    ? "Upload File"
                    : "Input Teks"}
                </button>
              ))}
            </div>
          </div>

          {formData.referenceType === "none" && (
            <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              Sistem akan menyusun soal berdasarkan standar capaian pembelajaran untuk topik{" "}
              <span className="font-semibold text-slate-700">
                {formData.topic || "yang Anda tentukan"}
              </span>
              .
            </p>
          )}

          {formData.referenceType === "text" && (
            <textarea
              className={cn(inputBaseClass, "h-36 resize-y leading-relaxed")}
              placeholder="Tempelkan materi ajar, rangkuman bab, atau kisi-kisi catatan guru di sini..."
              value={formData.referenceContent}
              onChange={(e) =>
                setFormData({ ...formData, referenceContent: e.target.value })
              }
            />
          )}

          {formData.referenceType === "pdf" && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0]);
                }}
                className="border-2 border-dashed border-orange-300 bg-orange-50/30 rounded-xl p-6 text-center hover:border-orange-500 hover:bg-orange-50/60 transition-colors cursor-pointer"
              >
                <Upload className="w-7 h-7 text-orange-500 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700">
                  Klik atau seret file PDF / TXT / MD ke area ini
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Ekstraksi teks otomatis untuk menjadi acuan penyusunan soal
                </p>
              </div>

              {uploadedFileName && (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-green-50 border border-green-200 rounded-xl text-xs text-green-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCheck2 className="w-4 h-4 text-green-600 shrink-0" />
                    <span className="font-semibold truncate">{uploadedFileName}</span>
                    {fileFeedback && (
                      <span className="text-green-700 hidden sm:inline truncate">
                        · {fileFeedback}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedFileName("");
                      setFileFeedback("");
                      setFormData({ ...formData, referenceContent: "" });
                    }}
                    className="p-1 text-green-700 hover:text-green-900 rounded"
                    aria-label="Hapus file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 04. Konfigurasi Tipe & Jumlah Soal */}
        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-green-50 text-green-600 flex items-center justify-center shrink-0">
                <ListChecks className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  04. Konfigurasi Tipe Soal
                </h2>
                <p className="text-xs text-slate-500">
                  Kombinasikan beberapa bentuk soal dalam satu paket ujian
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddConfig}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-green-600 text-white px-3.5 py-2 rounded-lg hover:bg-green-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Tipe
            </button>
          </div>

          <div className="space-y-3">
            {formData.questionConfigs.map((config, index) => (
              <div
                key={index}
                className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200"
              >
                <div className="flex-1 min-w-0">
                  <label className="sr-only">Bentuk Soal</label>
                  <select
                    className={cn(inputBaseClass, "capitalize")}
                    value={config.type}
                    onChange={(e) => updateConfig(index, "type", e.target.value)}
                  >
                    {questionTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-28">
                    <label className="sr-only">Jumlah Soal</label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      className={cn(
                        inputBaseClass,
                        "text-center font-mono tabular-nums font-semibold"
                      )}
                      value={config.count}
                      onChange={(e) =>
                        updateConfig(
                          index,
                          "count",
                          Math.max(1, parseInt(e.target.value) || 1)
                        )
                      }
                    />
                  </div>
                  <span className="text-xs text-slate-500 font-medium">butir</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveConfig(index)}
                    disabled={formData.questionConfigs.length <= 1}
                    className="p-2.5 text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent rounded-lg transition-colors"
                    title="Hapus baris tipe soal"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-600 font-medium">
              Total Keseluruhan Soal
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900">
              {totalQuestions} Butir Soal
            </span>
          </div>
        </section>
      </div>

      {/* Right Column: Calibration, Gemini Plan & Generate Deck */}
      <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
        {/* 05. Tingkat Kesulitan */}
        <section className="bg-white p-6 rounded-2xl border border-slate-200 space-y-5">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-orange-600 shrink-0" />
            <h2 className="font-display text-base font-bold text-slate-900">
              05. Tingkat Kesulitan
            </h2>
          </div>

          <div className="space-y-4">
            {(["mudah", "sedang", "sulit"] as const).map((level) => {
              const val = formData.difficulty[level];
              return (
                <div key={level} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="capitalize text-slate-700">{level}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {val}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-orange-500"
                    value={val}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        difficulty: {
                          ...formData.difficulty,
                          [level]: parseInt(e.target.value),
                        },
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* 06. Level Kognitif */}
        <section className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center gap-2.5">
            <BrainCircuit className="w-5 h-5 text-green-600 shrink-0" />
            <h2 className="font-display text-base font-bold text-slate-900">
              06. Level Kognitif (Bloom)
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {cognitiveLevels.map((level) => {
              const selected = formData.cognitiveLevels.includes(level);
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => toggleCognitiveLevel(level)}
                  className={cn(
                    "px-3 py-2.5 rounded-xl border text-left transition-colors",
                    selected
                      ? "bg-green-600 border-green-600 text-white"
                      : "bg-white border-orange-200 text-slate-700 hover:border-orange-400"
                  )}
                >
                  <span className="block text-xs font-bold uppercase tracking-wide">
                    {level}
                  </span>
                  <span
                    className={cn(
                      "block text-[11px] truncate",
                      selected ? "text-green-50" : "text-slate-500"
                    )}
                  >
                    {COGNITIVE_LABELS[level]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Gemini AI Plan & Model Selector + Generate Button */}
        <section className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-green-600 shrink-0" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Paket AI Gemini
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Atur Paket</span>
            </button>
          </div>

          {/* Plan Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                onChangeAiPlan("free");
                onChangeAiModel(getDefaultModelForPlan("free"));
              }}
              className={cn(
                "py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap",
                aiPlan === "free"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Free Plan
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeAiPlan("paid");
                onChangeAiModel(getDefaultModelForPlan("paid"));
              }}
              className={cn(
                "py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap",
                aiPlan === "paid"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Langganan (Paid)
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Model Gemini Aktif
            </label>
            <select
              className={inputBaseClass}
              value={aiModel}
              onChange={(e) => onChangeAiModel(e.target.value as GeminiModelId)}
            >
              {filteredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {activeModelMeta && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {activeModelMeta.description}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Total Soal</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {totalQuestions} Butir
              </span>
            </div>
            <div className="flex justify-between">
              <span>Dokumen Paket</span>
              <span className="font-semibold text-slate-900">5 Dokumen Lengkap</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className={cn(
              "hidden lg:flex w-full py-3.5 px-5 rounded-xl font-semibold text-sm text-white transition-colors items-center justify-center gap-2",
              isLoading
                ? "bg-slate-400 cursor-not-allowed"
                : "bg-green-600 hover:bg-green-700"
            )}
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Menyusun Paket Soal...</span>
              </>
            ) : (
              <>
                <span>Generate Soal Sekarang</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </section>
      </aside>

      {/* Mobile Sticky Submit Bar (<= 15% mobile height) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 p-3 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30">
        <button
          type="submit"
          disabled={isLoading}
          className={cn(
            "w-full py-3 px-4 rounded-xl font-semibold text-sm text-white transition-colors flex items-center justify-center gap-2",
            isLoading
              ? "bg-slate-400 cursor-not-allowed"
              : "bg-green-600 hover:bg-green-700"
          )}
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Menyusun Paket Soal...</span>
            </>
          ) : (
            <>
              <span>Generate {totalQuestions} Soal Sekarang</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
