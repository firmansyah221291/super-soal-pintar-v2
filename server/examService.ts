import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type { ExamInput, ExamResult, GeminiModelId, GeminiPlan } from "../src/types.ts";

const ALLOWED_PLANS: ReadonlySet<GeminiPlan> = new Set(["free", "paid"]);
const ALLOWED_MODELS: ReadonlySet<GeminiModelId> = new Set([
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-4-neon",
  "gemini-4-argon",
  "gemini-4-carbon",
]);

export type ApiRequestLike = IncomingMessage & {
  body?: unknown;
  headers: IncomingMessage["headers"];
  method?: string;
};

export type ApiResponseLike = ServerResponse & {
  status?: (code: number) => ApiResponseLike;
  json?: (body: unknown) => void;
};

export function sendJson(res: ApiResponseLike, status: number, payload: unknown): void {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req: ApiRequestLike): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      return req.body as Record<string, unknown>;
    }
    const text = Buffer.isBuffer(req.body)
      ? req.body.toString("utf8")
      : typeof req.body === "string"
        ? req.body
        : "";
    if (!text.trim()) return {};
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      throw new Error("VALIDATION_ERROR: Body permintaan JSON tidak valid.");
    }
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new Error("VALIDATION_ERROR: Body permintaan JSON tidak valid.");
  }
}

export function getDefaultModelForPlan(plan: GeminiPlan): GeminiModelId {
  return plan === "paid" ? "gemini-4-neon" : "gemini-4-hydrogen";
}

function isGemini4Model(model: string): boolean {
  return model.startsWith("gemini-4-");
}

export function getServerApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
}

function extractUserApiKey(req: ApiRequestLike, body: Record<string, unknown>): string {
  const fromBody = typeof body.userApiKey === "string" ? body.userApiKey.trim() : "";
  const headerVal = req.headers["x-gemini-api-key"];
  const fromHeader =
    typeof headerVal === "string"
      ? headerVal.trim()
      : Array.isArray(headerVal)
        ? (headerVal[0] || "").trim()
        : "";
  return (fromBody || fromHeader).slice(0, 300);
}

function getGeminiClient(userProvidedKey?: string): GoogleGenAI {
  const clientKey = typeof userProvidedKey === "string" ? userProvidedKey.trim().slice(0, 300) : "";
  const serverKey = getServerApiKey();
  const apiKey = clientKey || serverKey;
  if (!apiKey) {
    throw new Error("SERVER_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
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

function sanitizeText(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function formatExamDateServer(dateStr?: string): string {
  if (!dateStr) return "-";
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const [, year, month, day] = match;
    return `${day}/${month}/${year}`;
  }
  return dateStr;
}

function validateAndNormalizeInput(raw: unknown): ExamInput {
  if (!raw || typeof raw !== "object") {
    throw new Error("VALIDATION_ERROR: Data konfigurasi soal tidak valid.");
  }

  const obj = raw as Record<string, unknown>;
  const subject = sanitizeText(obj.subject, 200);
  const topic = sanitizeText(obj.topic, 300);
  const examDate = sanitizeText(obj.examDate, 40);
  const teacherName = sanitizeText(obj.teacherName, 200);
  const schoolName = sanitizeText(obj.schoolName, 200);
  const schoolLevel = sanitizeText(obj.schoolLevel, 60);
  const className = sanitizeText(obj.className, 60);
  const phase = sanitizeText(obj.phase, 60);

  if (!subject || !topic || (!examDate && !teacherName) || !schoolName) {
    throw new Error(
      "VALIDATION_ERROR: Tanggal pelaksanaan ujian, nama sekolah, mata pelajaran, dan topik wajib diisi."
    );
  }

  const rawConfigs = Array.isArray(obj.questionConfigs) ? obj.questionConfigs : [];
  if (rawConfigs.length === 0 || rawConfigs.length > 20) {
    throw new Error("VALIDATION_ERROR: Konfigurasi bentuk soal harus berisi minimal 1 tipe.");
  }

  const questionConfigs = rawConfigs.map((c: unknown) => {
    const item = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const count = Math.min(50, Math.max(1, Number(item.count) || 1));
    const type = sanitizeText(item.type, 60) || "pilihan ganda";
    return { type: type as ExamInput["questionConfigs"][number]["type"], count };
  });

  const totalQuestions = questionConfigs.reduce((acc, q) => acc + q.count, 0);
  if (totalQuestions < 1 || totalQuestions > 100) {
    throw new Error("VALIDATION_ERROR: Total soal harus antara 1 hingga 100 butir.");
  }

  const rawDiff = (obj.difficulty && typeof obj.difficulty === "object"
    ? obj.difficulty
    : {}) as Record<string, unknown>;

  const rawCog = Array.isArray(obj.cognitiveLevels) ? obj.cognitiveLevels : ["c1", "c2", "c3"];
  const cognitiveLevels = rawCog
    .map((l) => sanitizeText(l, 10))
    .filter((l) => ["c1", "c2", "c3", "c4", "c5", "c6"].includes(l));

  return {
    ...(obj as unknown as ExamInput),
    curriculum: (sanitizeText(obj.curriculum, 80) || "kurikulum merdeka") as ExamInput["curriculum"],
    examDate: examDate || "",
    teacherName: teacherName || undefined,
    schoolName,
    schoolLevel: schoolLevel || "SMA",
    className: className || "X",
    phase: phase || "E",
    subject,
    topic,
    referenceType:
      obj.referenceType === "pdf" || obj.referenceType === "text" ? obj.referenceType : "none",
    referenceContent: sanitizeText(obj.referenceContent, 15000),
    questionConfigs,
    difficulty: {
      mudah: Math.min(100, Math.max(0, Number(rawDiff.mudah) ?? 30)),
      sedang: Math.min(100, Math.max(0, Number(rawDiff.sedang) ?? 40)),
      sulit: Math.min(100, Math.max(0, Number(rawDiff.sulit) ?? 30)),
    },
    cognitiveLevels: (cognitiveLevels.length > 0
      ? cognitiveLevels
      : ["c1", "c2", "c3"]) as ExamInput["cognitiveLevels"],
  };
}

function resolvePlanAndModel(planInput: unknown, modelInput: unknown): {
  plan: GeminiPlan;
  model: GeminiModelId;
} {
  const plan: GeminiPlan =
    typeof planInput === "string" && ALLOWED_PLANS.has(planInput as GeminiPlan)
      ? (planInput as GeminiPlan)
      : "free";

  const model: GeminiModelId =
    typeof modelInput === "string" && ALLOWED_MODELS.has(modelInput as GeminiModelId)
      ? (modelInput as GeminiModelId)
      : getDefaultModelForPlan(plan);

  return { plan, model };
}

function isRetryableModelError(error: unknown): {
  isQuotaOrRate: boolean;
  isNotFoundOrUnsupported: boolean;
} {
  const msg = error instanceof Error ? error.message : String(error || "");
  const lower = msg.toLowerCase();
  const isQuotaOrRate =
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("overloaded");
  const isNotFoundOrUnsupported =
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    lower.includes("not found") ||
    lower.includes("is not supported for generatecontent");

  return { isQuotaOrRate, isNotFoundOrUnsupported };
}

function buildFallbackCandidates(selectedModel: GeminiModelId, plan: GeminiPlan): string[] {
  const candidates =
    plan === "paid"
      ? [selectedModel, "gemini-4-neon", "gemini-4-hydrogen", "gemini-2.5-pro", "gemini-2.5-flash"]
      : [selectedModel, "gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"];

  return Array.from(new Set(candidates));
}

function getErrorStatusAndCode(error: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const rawMessage = error instanceof Error ? error.message : String(error || "");
  const lower = rawMessage.toLowerCase();

  if (rawMessage === "SERVER_API_KEY_MISSING") {
    return {
      status: 503,
      code: "SERVER_API_KEY_MISSING",
      message:
        "API Key Gemini belum diatur. Masukkan Kode Akses Pribadi (Gemini API Key) di menu Pengaturan, atau atur GEMINI_API_KEY di server.",
    };
  }
  if (rawMessage.startsWith("VALIDATION_ERROR:")) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: rawMessage.replace("VALIDATION_ERROR:", "").trim(),
    };
  }
  if (rawMessage.includes("429") || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "Kuota permintaan Gemini sedang penuh (429 RESOURCE_EXHAUSTED). Coba beberapa saat lagi atau pilih model Free Plan yang lebih ringan.",
    };
  }
  if (
    rawMessage.includes("API_KEY_INVALID") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    rawMessage.includes("401") ||
    rawMessage.includes("403") ||
    rawMessage.includes("PERMISSION_DENIED")
  ) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "API Key / Kode Akses Pribadi ditolak atau belum memiliki akses ke model ini. Periksa kembali key di menu Pengaturan atau GEMINI_API_KEY server.",
    };
  }
  if (rawMessage.includes("404") || rawMessage.includes("NOT_FOUND")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: "Model Gemini yang dipilih tidak tersedia untuk API Key Anda. Silakan coba pilih model lain.",
    };
  }
  return {
    status: 500,
    code: "GENERATION_FAILED",
    message: rawMessage
      ? `Gagal memproses permintaan AI di server: ${rawMessage.slice(0, 180)}`
      : "Gagal memproses permintaan AI di server. Silakan coba lagi.",
  };
}

export function handleHealth(_req: ApiRequestLike, res: ApiResponseLike): void {
  sendJson(res, 200, {
    ok: true,
    configured: Boolean(getServerApiKey()),
  });
}

export async function handleVerify(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  if (req.method && req.method.toUpperCase() !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
    const { plan, model: selectedModel } = resolvePlanAndModel(body.plan, body.model);
    const ai = getGeminiClient(extractUserApiKey(req, body));

    const candidates = buildFallbackCandidates(selectedModel, plan);
    let lastError: unknown;
    let verifiedModel = selectedModel as string;
    let verifiedText: string | undefined;

    for (const candidate of candidates) {
      try {
        const config = isGemini4Model(candidate)
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : undefined;
        const response = await ai.models.generateContent({
          model: candidate,
          contents: "Balas hanya dengan kata: OK",
          config,
        });
        verifiedModel = candidate;
        verifiedText = response?.text;
        break;
      } catch (err) {
        lastError = err;
        const { isQuotaOrRate, isNotFoundOrUnsupported } = isRetryableModelError(err);
        if (!isQuotaOrRate && !isNotFoundOrUnsupported) {
          throw err;
        }
      }
    }

    if (verifiedText) {
      sendJson(res, 200, {
        ok: true,
        model: verifiedModel,
        message: `Terhubung ke server AI menggunakan ${verifiedModel} (${plan === "paid" ? "Langganan / Paid" : "Free Plan"}).`,
      });
      return;
    }

    if (lastError) {
      throw lastError;
    }

    sendJson(res, 502, {
      ok: false,
      message: "Koneksi berhasil tetapi model tidak mengembalikan respons.",
    });
  } catch (error) {
    const { status, code, message } = getErrorStatusAndCode(error);
    const { plan } = resolvePlanAndModel(body.plan, body.model);

    if (plan === "paid" && (code === "RESOURCE_EXHAUSTED" || code === "PERMISSION_DENIED")) {
      sendJson(res, status, {
        ok: false,
        code,
        suggestedPlan: "free",
        message:
          "API Key tidak memiliki kuota/billing aktif untuk model Langganan. Gunakan mode Free Plan (Gemini 4 Hydrogen / 3.1 Flash Lite).",
      });
      return;
    }

    sendJson(res, status, {
      ok: false,
      code,
      message,
    });
  }
}

export async function handleGenerateExam(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  if (req.method && req.method.toUpperCase() !== "POST") {
    sendJson(res, 405, { code: "METHOD_NOT_ALLOWED", error: "Method not allowed" });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const input = validateAndNormalizeInput(body.input);
    const { plan, model: selectedModel } = resolvePlanAndModel(
      body.plan ?? input.aiConfig?.plan,
      body.model ?? input.aiConfig?.model
    );

    const ai = getGeminiClient(extractUserApiKey(req, body));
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
    - Tanggal Pelaksanaan Ujian: ${input.examDate ? formatExamDateServer(input.examDate) : input.teacherName || "-"}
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
    - OPSI PILIHAN GANDA: Pada array "options", tulis isi jawaban secara langsung tanpa awalan huruf A/B/C/D atau a/b/c/d karena sistem otomatis memberi label huruf kecil (a., b., c., d., dst).
    - KISI-KISI: Sertakan Kompetensi Dasar / Capaian Pembelajaran spesifik, Materi, Indikator Soal operasional, dan Level Kognitif (c1-c6).
    - RUBRIK: Untuk soal Uraian/Esai buatlah beberapa kriteria skor analitik per nomor soal (noSoal). Untuk pilihan ganda sertakan kriteria penskoran ketepatan jawaban.
    - KARTU SOAL (PENTING): Harus berisi informasi lengkap untuk setiap nomor soal (${totalQuestions} item). Field "soal" wajib memuat teks soal yang utuh (termasuk opsi huruf kecil a, b, c, d bila pilihan ganda) agar kartu soal dapat berdiri sendiri sebagai dokumen arsip.
    - KUNCI JAWABAN (PENTING): Harus ada untuk SETIAP nomor soal (1 sampai ${totalQuestions}). Untuk pilihan ganda gunakan huruf kecil (a, b, c, d, atau e). Field "penjelasan" wajib berisi pembahasan yang mendalam, logis, dan edukatif.
    - BAHASA: Bahasa Indonesia formal, baku, dan sesuai kaidah penulisan soal pendidikan di Indonesia.
  `;

    const callModel = async (modelToUse: string) => {
      const config: Record<string, unknown> = {
        systemInstruction:
          "Anda adalah pakar asesmen pendidikan Indonesia. Selalu keluarkan JSON valid sesuai skema dengan jumlah item lengkap tanpa memotong array.",
        responseMimeType: "application/json",
        responseSchema: createResponseSchema(),
      };

      if (isGemini4Model(modelToUse)) {
        config.thinkingConfig = {
          thinkingLevel: plan === "paid" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        };
      }

      return ai.models.generateContent({
        model: modelToUse,
        contents: prompt,
        config,
      });
    };

    const candidates = buildFallbackCandidates(selectedModel, plan);
    let usedModel: string = selectedModel;
    let response;
    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      try {
        usedModel = candidate;
        response = await callModel(candidate);
        lastError = undefined;
        break;
      } catch (err) {
        lastError = err;
        const { isQuotaOrRate, isNotFoundOrUnsupported } = isRetryableModelError(err);
        const hasNext = i < candidates.length - 1;
        if (hasNext && (isQuotaOrRate || isNotFoundOrUnsupported)) {
          continue;
        }
        throw err;
      }
    }

    if (lastError) {
      throw lastError;
    }

    if (!response || !response.text) {
      sendJson(res, 502, {
        code: "EMPTY_RESPONSE",
        error: "AI tidak memberikan respon teks. Silakan coba lagi.",
      });
      return;
    }

    let text = response.text.trim();
    if (text.startsWith("```")) {
      const match = text.match(/```(?:json)?\n?([\s\S]*?)\n?```/);
      if (match) {
        text = match[1].trim();
      }
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      sendJson(res, 502, {
        code: "INVALID_JSON",
        error: "Format respon AI tidak valid. Silakan coba generate ulang.",
      });
      return;
    }

    const normalizeLetterAnswer = (val: unknown): string => {
      if (typeof val !== "string") return "-";
      const trimmed = val.trim();
      if (/^[A-E]\.?$/i.test(trimmed)) return trimmed.charAt(0).toLowerCase();
      return trimmed
        .replace(/^\(([A-E])\)/, (_, ch) => `(${ch.toLowerCase()})`)
        .replace(/^([A-E])([.)]\s+)/, (_, ch, sep) => `${ch.toLowerCase()}${sep}`);
    };

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const questions = rawQuestions.map((q: Record<string, unknown>) => ({
      ...q,
      id: typeof q.id === "string" && q.id ? q.id : crypto.randomUUID(),
      options: Array.isArray(q.options)
        ? q.options.map((opt: unknown) =>
            typeof opt === "string"
              ? opt.replace(/^\s*(?:\([a-eA-E]\)\s*|[a-eA-E][.)]\s+)/, "").trim()
              : String(opt ?? "")
          )
        : undefined,
      correctAnswer: normalizeLetterAnswer(q.correctAnswer),
    })) as ExamResult["questions"];

    const rawKartu = Array.isArray(parsed.kartuSoal) ? parsed.kartuSoal : [];
    const rawKunci = Array.isArray(parsed.kunciJawaban) ? parsed.kunciJawaban : [];
    const rawKisi = Array.isArray(parsed.kisiKisi) ? parsed.kisiKisi : [];
    const rawRubrik = Array.isArray(parsed.rubrik) ? parsed.rubrik : [];

    const kisiKisi: ExamResult["kisiKisi"] = questions.map((q, idx) => {
      const existing =
        (rawKisi[idx] as Record<string, unknown> | undefined) ||
        (rawKisi.find((k: Record<string, unknown>) => k?.nomorSoal === idx + 1) as
          | Record<string, unknown>
          | undefined);
      return {
        no: idx + 1,
        kompetensiDasar:
          (existing?.kompetensiDasar as string) ||
          `Capaian Pembelajaran ${input.subject} - ${input.topic}`,
        materi: (existing?.materi as string) || input.topic,
        indikatorSoal:
          (existing?.indikatorSoal as string) ||
          `Disajikan permasalahan mengenai ${input.topic}, siswa dapat menentukan jawaban yang tepat.`,
        levelKognitif: (existing?.levelKognitif as string) || q.cognitiveLevel || "c2",
        bentukSoal: (existing?.bentukSoal as string) || q.type || "Pilihan Ganda",
        nomorSoal: idx + 1,
      };
    });

    const kartuSoal: ExamResult["kartuSoal"] = questions.map((q, idx) => {
      const existing = rawKartu[idx] as Record<string, unknown> | undefined;
      const formattedOptions =
        Array.isArray(q.options) && q.options.length > 0
          ? "\n" +
            q.options
              .map((o: string, i: number) => `${String.fromCharCode(97 + i)}. ${o}`)
              .join("\n")
          : "";
      return {
        kompetensiDasar:
          (existing?.kompetensiDasar as string) ||
          kisiKisi[idx]?.kompetensiDasar ||
          input.topic,
        materi: (existing?.materi as string) || kisiKisi[idx]?.materi || input.topic,
        indikatorSoal:
          (existing?.indikatorSoal as string) || kisiKisi[idx]?.indikatorSoal || "-",
        levelKognitif: (existing?.levelKognitif as string) || q.cognitiveLevel || "c2",
        soal: (existing?.soal as string) || `${q.text}${formattedOptions}`,
        kunciJawaban: normalizeLetterAnswer(existing?.kunciJawaban ?? q.correctAnswer),
      };
    });

    const kunciJawaban: ExamResult["kunciJawaban"] = questions.map((q, idx) => {
      const existing =
        (rawKunci[idx] as Record<string, unknown> | undefined) ||
        (rawKunci.find((k: Record<string, unknown>) => k?.no === idx + 1) as
          | Record<string, unknown>
          | undefined);
      return {
        no: idx + 1,
        jawaban: normalizeLetterAnswer(existing?.jawaban ?? q.correctAnswer),
        penjelasan:
          (existing?.penjelasan as string) ||
          q.explanation ||
          `Jawaban yang tepat adalah ${q.correctAnswer} sesuai konsep ${input.topic}.`,
      };
    });

    const rubrik: ExamResult["rubrik"] =
      rawRubrik.length > 0
        ? (rawRubrik as ExamResult["rubrik"])
        : questions.map((_, idx) => ({
            noSoal: idx + 1,
            aspek: "Ketepatan Jawaban",
            kriteria: "Menjawab dengan benar dan sesuai konsep materi",
            skor: 1,
          }));

    const result: ExamResult = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      input: {
        ...input,
        aiConfig: { plan, model: selectedModel },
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

    sendJson(res, 200, result);
  } catch (error) {
    const { status, code, message } = getErrorStatusAndCode(error);
    console.error("Server /api/gemini/generate error:", code, error);
    sendJson(res, status, {
      code,
      error: message,
    });
  }
}
