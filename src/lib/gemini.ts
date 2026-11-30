import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { ExamInput, ExamResult, GeminiModelId, GeminiPlan } from "../types";

export interface GeminiModelOption {
  id: GeminiModelId;
  name: string;
  plan: GeminiPlan;
  badge: string;
  description: string;
}

export const GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen (Flash)",
    plan: "free",
    badge: "Gratis · Rekomendasi",
    description: "Model Gemini 4 cepat & akurat untuk berbagai mata pelajaran dan paket soal.",
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash Lite",
    plan: "free",
    badge: "Gratis · Hemat Kuota",
    description: "Super ringan dan efisien untuk jumlah soal banyak pada kuota gratis.",
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon (Pro)",
    plan: "paid",
    badge: "Langganan · STEM & HOTS",
    description: "Model pro Gemini 4 dengan penalaran tinggi untuk Matematika, Sains, dan HOTS C4–C6.",
  },
  {
    id: "gemini-4-argon",
    name: "Gemini 4 Argon",
    plan: "paid",
    badge: "Langganan · Seimbang",
    description: "Performa tinggi dan konsisten untuk naskah ujian lintas kurikulum.",
  },
  {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    plan: "paid",
    badge: "Langganan · Penalaran Mendalam",
    description: "Kedalaman analisis maksimal untuk soal olimpiade, studi kasus, dan esai kompleks.",
  },
];

const defaultApiKey =
  (typeof process !== "undefined" ? process.env.GEMINI_API_KEY || process.env.API_KEY : "") ||
  import.meta.env.VITE_GEMINI_API_KEY ||
  import.meta.env.VITE_API_KEY ||
  "";

export function resolveApiKey(customApiKey?: string): string {
  const storedKey =
    typeof window !== "undefined" ? localStorage.getItem("gemini_api_key") || "" : "";
  return (customApiKey || storedKey || defaultApiKey || "").trim();
}

export function getDefaultModelForPlan(plan: GeminiPlan): GeminiModelId {
  return plan === "paid" ? "gemini-4-neon" : "gemini-4-hydrogen";
}

export function isGemini4Model(model: GeminiModelId): boolean {
  return model.startsWith("gemini-4-");
}

function createResponseSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            type: { type: Type.STRING },
            text: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            correctAnswer: { type: Type.STRING },
            explanation: { type: Type.STRING },
            cognitiveLevel: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          required: ["text", "correctAnswer", "cognitiveLevel", "difficulty", "type"],
        },
      },
      kisiKisi: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            no: { type: Type.INTEGER },
            kompetensiDasar: { type: Type.STRING },
            materi: { type: Type.STRING },
            indikatorSoal: { type: Type.STRING },
            levelKognitif: { type: Type.STRING },
            bentukSoal: { type: Type.STRING },
            nomorSoal: { type: Type.INTEGER },
          },
          required: [
            "no",
            "kompetensiDasar",
            "materi",
            "indikatorSoal",
            "levelKognitif",
            "bentukSoal",
            "nomorSoal",
          ],
        },
      },
      rubrik: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            noSoal: { type: Type.INTEGER },
            aspek: { type: Type.STRING },
            kriteria: { type: Type.STRING },
            skor: { type: Type.INTEGER },
          },
          required: ["noSoal", "aspek", "kriteria", "skor"],
        },
      },
      kartuSoal: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            kompetensiDasar: { type: Type.STRING },
            materi: { type: Type.STRING },
            indikatorSoal: { type: Type.STRING },
            levelKognitif: { type: Type.STRING },
            soal: { type: Type.STRING },
            kunciJawaban: { type: Type.STRING },
          },
          required: [
            "kompetensiDasar",
            "materi",
            "indikatorSoal",
            "levelKognitif",
            "soal",
            "kunciJawaban",
          ],
        },
      },
      kunciJawaban: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            no: { type: Type.INTEGER },
            jawaban: { type: Type.STRING },
            penjelasan: { type: Type.STRING },
          },
          required: ["no", "jawaban", "penjelasan"],
        },
      },
    },
    required: ["questions", "kisiKisi", "rubrik", "kartuSoal", "kunciJawaban"],
  };
}

export async function verifyGeminiApiKey(
  apiKeyInput?: string,
  plan: GeminiPlan = "free",
  model?: GeminiModelId
): Promise<{ ok: boolean; message: string; suggestedPlan?: GeminiPlan }> {
  const apiKey = resolveApiKey(apiKeyInput);
  if (!apiKey) {
    return {
      ok: false,
      message: "API Key belum diisi. Masukkan API Key Gemini terlebih dahulu.",
    };
  }

  const targetModel = model || getDefaultModelForPlan(plan);
  const genAI = new GoogleGenAI({ apiKey });

  try {
    const config: any = isGemini4Model(targetModel)
      ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
      : undefined;

    const response = await genAI.models.generateContent({
      model: targetModel,
      contents: "Balas hanya dengan kata: OK",
      config,
    });

    if (response?.text) {
      return {
        ok: true,
        message: `Terhubung ke ${targetModel} (${plan === "paid" ? "Langganan / Paid" : "Free Plan"}).`,
      };
    }

    return {
      ok: false,
      message: "Koneksi berhasil tetapi model tidak mengembalikan respons.",
    };
  } catch (error: any) {
    const msg = error?.message || "";
    if (plan === "paid" && (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("403"))) {
      return {
        ok: false,
        suggestedPlan: "free",
        message:
          "API Key ini tidak memiliki kuota/billing aktif untuk model Langganan. Gunakan mode Free Plan (Gemini 4 Hydrogen / 3.1 Flash Lite).",
      };
    }
    if (msg.includes("API_KEY_INVALID") || msg.includes("400") || msg.includes("403")) {
      return {
        ok: false,
        message: "API Key tidak valid atau ditolak. Periksa kembali kunci Gemini Anda.",
      };
    }
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
      return {
        ok: false,
        message: "Kuota API Key ini sedang penuh (429 RESOURCE_EXHAUSTED). Coba beberapa saat lagi atau gunakan key lain.",
      };
    }
    return {
      ok: false,
      message: msg || "Gagal memverifikasi API Key.",
    };
  }
}

export async function generateExam(
  input: ExamInput,
  options?: { customApiKey?: string; plan?: GeminiPlan; model?: GeminiModelId }
): Promise<ExamResult> {
  const apiKey = resolveApiKey(options?.customApiKey);
  if (!apiKey) {
    throw new Error(
      "API Key Gemini belum dikonfigurasi. Silakan masukkan API Key di menu Pengaturan API."
    );
  }

  const storedPlan =
    typeof window !== "undefined"
      ? (localStorage.getItem("gemini_plan") as GeminiPlan | null)
      : null;
  const storedModel =
    typeof window !== "undefined"
      ? (localStorage.getItem("gemini_model") as GeminiModelId | null)
      : null;

  const plan: GeminiPlan = options?.plan || input.aiConfig?.plan || storedPlan || "free";
  let selectedModel: GeminiModelId =
    options?.model ||
    input.aiConfig?.model ||
    storedModel ||
    getDefaultModelForPlan(plan);

  // Ensure selectedModel aligns with plan if caller passed mismatched defaults
  const modelMeta = GEMINI_MODELS.find((m) => m.id === selectedModel);
  if (!modelMeta) {
    selectedModel = getDefaultModelForPlan(plan);
  }

  const genAI = new GoogleGenAI({ apiKey });
  const totalQuestions = input.questionConfigs.reduce((acc, q) => acc + q.count, 0);

  const prompt = `
    Anda adalah asisten ahli pembuat soal ujian sekolah di Indonesia yang sangat teliti dan profesional.
    Tugas Anda adalah membuat paket dokumen ujian lengkap yang terdiri dari:
    1. Soal Ujian (questions)
    2. Kisi-kisi Soal (kisiKisi)
    3. Rubrik Penilaian (rubrik)
    4. Kartu Soal (kartuSoal)
    5. Kunci Jawaban & Pembahasan (kunciJawaban)

    Gunakan data berikut sebagai acuan:
    - Kurikulum: ${input.curriculum}
    - Guru: ${input.teacherName}
    - Sekolah: ${input.schoolName}
    - Jenjang: ${input.schoolLevel}
    - Kelas: ${input.className}
    - Fase: ${input.phase}
    - Mata Pelajaran: ${input.subject}
    - Topik: ${input.topic}
    - Referensi Materi: ${input.referenceContent || "Gunakan pengetahuan umum sesuai topik dan jenjang"}
    - Konfigurasi Soal: ${JSON.stringify(input.questionConfigs)} (Total tepat ${totalQuestions} butir soal)
    - Tingkat Kesulitan: Mudah (${input.difficulty.mudah}%), Sedang (${input.difficulty.sedang}%), Sulit (${input.difficulty.sulit}%)
    - Level Kognitif: ${input.cognitiveLevels.join(", ")}

    INSTRUKSI KHUSUS (WAJIB DIPATUHI):
    - JUMLAH SOAL: Harus tepat ${totalQuestions} butir soal sesuai Konfigurasi Soal.
    - KORELASI 1:1: Setiap 1 soal di "questions" HARUS memiliki pasangan data yang lengkap di semua dokumen pendukung (kisiKisi, rubrik, kartuSoal, kunciJawaban).
    - INDEXING: Gunakan nomor urut yang sama (1, 2, 3, ..., ${totalQuestions}) di semua array dokumen.
    - KISI-KISI: Sertakan Kompetensi Dasar / Capaian Pembelajaran spesifik, Materi, Indikator Soal operasional, dan Level Kognitif (c1-c6).
    - RUBRIK: Untuk soal Uraian/Esai buatlah beberapa kriteria skor analitik per nomor soal (noSoal). Untuk pilihan ganda sertakan kriteria penskoran ketepatan jawaban.
    - KARTU SOAL (PENTING): Harus berisi informasi lengkap untuk setiap nomor soal (${totalQuestions} item). Field "soal" wajib memuat teks soal yang utuh (termasuk opsi A, B, C, D bila pilihan ganda) agar kartu soal dapat berdiri sendiri sebagai dokumen arsip.
    - KUNCI JAWABAN (PENTING): Harus ada untuk SETIAP nomor soal (1 sampai ${totalQuestions}). Field "penjelasan" wajib berisi pembahasan yang mendalam, logis, dan edukatif.
    - BAHASA: Bahasa Indonesia formal, baku, dan sesuai kaidah penulisan soal pendidikan di Indonesia.
  `;

  const callModel = async (modelToUse: GeminiModelId) => {
    const config: any = {
      systemInstruction:
        "Anda adalah pakar asesmen pendidikan Indonesia. Selalu keluarkan JSON valid sesuai skema dengan jumlah item lengkap tanpa memotong array.",
      responseMimeType: "application/json",
      responseSchema: createResponseSchema(),
    };

    if (isGemini4Model(modelToUse)) {
      config.thinkingConfig = {
        thinkingLevel: plan === "paid" ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
      };
    }

    return genAI.models.generateContent({
      model: modelToUse,
      contents: prompt,
      config,
    });
  };

  let usedModel = selectedModel;
  let response;

  try {
    response = await callModel(selectedModel);
  } catch (primaryError: any) {
    const msg = primaryError?.message || "";
    const isQuotaOrRateError =
      msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("503");

    // Automatic graceful fallback for Free Plan to lightweight Gemini 3.1 Flash Lite
    if (isQuotaOrRateError && selectedModel === "gemini-4-hydrogen") {
      try {
        usedModel = "gemini-3.1-flash-lite";
        response = await callModel("gemini-3.1-flash-lite");
      } catch (fallbackError) {
        console.error("Error in generateExam fallback:", fallbackError);
        throw fallbackError;
      }
    } else {
      console.error("Error in generateExam:", primaryError);
      throw primaryError;
    }
  }

  if (!response || !response.text) {
    throw new Error("AI tidak memberikan respon teks.");
  }

  let text = response.text.trim();
  if (text.startsWith("```")) {
    const match = text.match(/```(?:json)?\n?([\s\S]*?)\n?```/);
    if (match) {
      text = match[1].trim();
    }
  }

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch (parseError) {
    console.error("Failed to parse AI response as JSON:", text);
    throw new Error("Format respon AI tidak valid. Silakan coba generate ulang.");
  }

  const rawQuestions: any[] = Array.isArray(parsed.questions) ? parsed.questions : [];
  const questions = rawQuestions.map((q) => ({
    ...q,
    id: q.id || crypto.randomUUID(),
  }));

  // Guarantee 1:1 completeness for Kartu Soal & Kunci Jawaban even if model skips an index
  const rawKartu: any[] = Array.isArray(parsed.kartuSoal) ? parsed.kartuSoal : [];
  const rawKunci: any[] = Array.isArray(parsed.kunciJawaban) ? parsed.kunciJawaban : [];
  const rawKisi: any[] = Array.isArray(parsed.kisiKisi) ? parsed.kisiKisi : [];
  const rawRubrik: any[] = Array.isArray(parsed.rubrik) ? parsed.rubrik : [];

  const kisiKisi = questions.map((q, idx) => {
    const existing = rawKisi[idx] || rawKisi.find((k) => k.nomorSoal === idx + 1);
    return {
      no: idx + 1,
      kompetensiDasar: existing?.kompetensiDasar || `Capaian Pembelajaran ${input.subject} - ${input.topic}`,
      materi: existing?.materi || input.topic,
      indikatorSoal: existing?.indikatorSoal || `Disajikan permasalahan mengenai ${input.topic}, siswa dapat menentukan jawaban yang tepat.`,
      levelKognitif: existing?.levelKognitif || q.cognitiveLevel || "c2",
      bentukSoal: existing?.bentukSoal || q.type || "Pilihan Ganda",
      nomorSoal: idx + 1,
    };
  });

  const kartuSoal = questions.map((q, idx) => {
    const existing = rawKartu[idx];
    const formattedOptions =
      Array.isArray(q.options) && q.options.length > 0
        ? "\n" + q.options.map((o: string, i: number) => `${String.fromCharCode(65 + i)}. ${o}`).join("\n")
        : "";
    return {
      kompetensiDasar: existing?.kompetensiDasar || kisiKisi[idx]?.kompetensiDasar || input.topic,
      materi: existing?.materi || kisiKisi[idx]?.materi || input.topic,
      indikatorSoal: existing?.indikatorSoal || kisiKisi[idx]?.indikatorSoal || "-",
      levelKognitif: existing?.levelKognitif || q.cognitiveLevel || "c2",
      soal: existing?.soal || `${q.text}${formattedOptions}`,
      kunciJawaban: existing?.kunciJawaban || q.correctAnswer || "-",
    };
  });

  const kunciJawaban = questions.map((q, idx) => {
    const existing = rawKunci[idx] || rawKunci.find((k) => k.no === idx + 1);
    return {
      no: idx + 1,
      jawaban: existing?.jawaban || q.correctAnswer || "-",
      penjelasan:
        existing?.penjelasan ||
        q.explanation ||
        `Jawaban yang tepat adalah ${q.correctAnswer} sesuai konsep ${input.topic}.`,
    };
  });

  const rubrik =
    rawRubrik.length > 0
      ? rawRubrik
      : questions.map((_, idx) => ({
          noSoal: idx + 1,
          aspek: "Ketepatan Jawaban",
          kriteria: "Menjawab dengan benar dan sesuai konsep materi",
          skor: 1,
        }));

  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    input: {
      ...input,
      aiConfig: { plan, model: usedModel },
    },
    questions,
    kisiKisi,
    rubrik,
    kartuSoal,
    kunciJawaban,
    aiMeta: {
      plan,
      model: usedModel,
    },
  };
}
