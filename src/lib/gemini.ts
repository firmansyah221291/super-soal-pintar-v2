import { ExamInput, ExamResult, GeminiModelId, GeminiPlan } from "../types";

export const USER_GEMINI_KEY_STORAGE = "user_gemini_api_key";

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

export function getDefaultModelForPlan(plan: GeminiPlan): GeminiModelId {
  return plan === "paid" ? "gemini-4-neon" : "gemini-4-hydrogen";
}

export function isGemini4Model(model: GeminiModelId): boolean {
  return model.startsWith("gemini-4-");
}

export function getStoredUserApiKey(): string {
  if (typeof window === "undefined") return "";
  return (localStorage.getItem(USER_GEMINI_KEY_STORAGE) || "").trim();
}

export interface ApiRequestError extends Error {
  code?: string;
  status?: number;
}

async function parseApiResponsePayload(response: Response): Promise<{
  data: any;
  rawText: string;
}> {
  const rawText = await response.text();
  if (!rawText) return { data: null, rawText: "" };
  try {
    return { data: JSON.parse(rawText), rawText };
  } catch {
    return { data: null, rawText };
  }
}

function getHttpFallbackErrorMessage(
  status: number,
  context: "generate" | "verify",
  rawText?: string
): string {
  if (status === 404 || status === 405) {
    return "Endpoint API server (/api/gemini) belum tersedia di deployment ini. Pastikan konfigurasi serverless function / server aktif.";
  }
  if (status === 413) {
    return "Ukuran data permintaan terlalu besar untuk dikirim ke server. Coba kurangi teks referensi materi.";
  }
  if (status === 504 || status === 502) {
    return "Waktu proses AI di server habis atau terputus (Timeout). Coba kurangi jumlah soal per paket lalu ulangi lagi.";
  }
  const cleanSnippet =
    rawText && !rawText.trim().startsWith("<")
      ? rawText.trim().replace(/\s+/g, " ").slice(0, 140)
      : "";
  if (cleanSnippet) {
    return `Server error (HTTP ${status}): ${cleanSnippet}`;
  }
  return context === "verify"
    ? `Gagal memverifikasi koneksi AI di server (HTTP ${status}).`
    : `Gagal menyusun paket soal di server (HTTP ${status}). Silakan coba lagi.`;
}

export async function verifyGeminiConnection(
  plan: GeminiPlan = "free",
  model?: GeminiModelId
): Promise<{ ok: boolean; message: string; suggestedPlan?: GeminiPlan; code?: string }> {
  const targetModel = model || getDefaultModelForPlan(plan);
  const userApiKey = getStoredUserApiKey() || undefined;

  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (userApiKey) {
      headers["x-gemini-api-key"] = userApiKey;
    }

    const response = await fetch("/api/gemini/verify", {
      method: "POST",
      headers,
      body: JSON.stringify({ plan, model: targetModel, userApiKey }),
    });

    const { data, rawText } = await parseApiResponsePayload(response);

    return {
      ok: Boolean(response.ok && data?.ok),
      message:
        data?.message ||
        data?.error ||
        (response.ok
          ? `Terhubung ke server AI menggunakan ${targetModel}.`
          : getHttpFallbackErrorMessage(response.status, "verify", rawText)),
      suggestedPlan: data?.suggestedPlan,
      code: data?.code,
    };
  } catch {
    return {
      ok: false,
      message: "Tidak dapat menghubungi server aplikasi. Silakan coba beberapa saat lagi.",
    };
  }
}

export async function generateExam(
  input: ExamInput,
  options?: { plan?: GeminiPlan; model?: GeminiModelId }
): Promise<ExamResult> {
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

  if (!GEMINI_MODELS.some((m) => m.id === selectedModel)) {
    selectedModel = getDefaultModelForPlan(plan);
  }

  const userApiKey = getStoredUserApiKey() || undefined;

  // Exclude base64 kop logos from the API request payload to avoid serverless body size limits
  const inputForServer: ExamInput = input.kopHeader
    ? {
        ...input,
        kopHeader: {
          ...input.kopHeader,
          leftLogo: undefined,
          rightLogo: undefined,
        },
      }
    : input;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (userApiKey) {
    headers["x-gemini-api-key"] = userApiKey;
  }

  const response = await fetch("/api/gemini/generate", {
    method: "POST",
    headers,
    body: JSON.stringify({
      input: inputForServer,
      plan,
      model: selectedModel,
      userApiKey,
    }),
  });

  const { data: payload, rawText } = await parseApiResponsePayload(response);

  if (!response.ok || !payload) {
    const err: ApiRequestError = new Error(
      payload?.error ||
        payload?.message ||
        getHttpFallbackErrorMessage(response.status, "generate", rawText)
    );
    err.code = payload?.code;
    err.status = response.status;
    throw err;
  }

  const result = payload as ExamResult;
  if (input.kopHeader) {
    result.input = {
      ...result.input,
      kopHeader: {
        ...result.input?.kopHeader,
        ...input.kopHeader,
      },
    };
  }

  return result;
}
