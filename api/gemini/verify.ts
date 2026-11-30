import type { IncomingMessage, ServerResponse } from "node:http";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

type GeminiPlan = "free" | "paid";
type GeminiModelId =
  | "gemini-4-hydrogen"
  | "gemini-3.1-flash-lite"
  | "gemini-4-neon"
  | "gemini-4-argon"
  | "gemini-4-carbon";

type ApiRequest = IncomingMessage & {
  body?: unknown;
  headers: IncomingMessage["headers"];
  method?: string;
};

type ApiResponse = ServerResponse & {
  status?: (code: number) => ApiResponse;
  json?: (body: unknown) => void;
};

const ALLOWED_PLANS = new Set<GeminiPlan>(["free", "paid"]);
const ALLOWED_MODELS = new Set<GeminiModelId>([
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-4-neon",
  "gemini-4-argon",
  "gemini-4-carbon",
]);

function sendJson(res: ApiResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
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
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
}

function getDefaultModelForPlan(plan: GeminiPlan): GeminiModelId {
  return plan === "paid" ? "gemini-4-neon" : "gemini-4-hydrogen";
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

function extractUserApiKey(req: ApiRequest, body: Record<string, unknown>): string {
  const fromBody = typeof body.userApiKey === "string" ? body.userApiKey.trim() : "";
  const headerVal = req.headers?.["x-gemini-api-key"];
  const fromHeader =
    typeof headerVal === "string"
      ? headerVal.trim()
      : Array.isArray(headerVal)
        ? (headerVal[0] || "").trim()
        : "";
  return (fromBody || fromHeader).slice(0, 300);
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
      message: "Model Gemini yang dipilih tidak tersedia untuk API Key Anda. Silakan pilih model lain.",
    };
  }
  return {
    status: 500,
    code: "VERIFICATION_FAILED",
    message: rawMessage
      ? `Gagal memverifikasi koneksi AI: ${rawMessage.slice(0, 180)}`
      : "Gagal memverifikasi koneksi AI di server.",
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method.toUpperCase() !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
    const { plan, model: selectedModel } = resolvePlanAndModel(body.plan, body.model);
    const userKey = extractUserApiKey(req, body);
    const serverKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
    const apiKey = userKey || serverKey;

    if (!apiKey) {
      throw new Error("SERVER_API_KEY_MISSING");
    }

    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const candidates = Array.from(
      new Set(
        plan === "paid"
          ? [selectedModel, "gemini-4-neon", "gemini-4-hydrogen", "gemini-2.5-pro", "gemini-2.5-flash"]
          : [selectedModel, "gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"]
      )
    );

    let lastError: unknown;
    let verifiedModel = selectedModel as string;
    let verifiedText: string | undefined;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      try {
        const config = candidate.startsWith("gemini-4-")
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : undefined;
        const response = await ai.models.generateContent({
          model: candidate,
          contents: "Balas hanya dengan kata: OK",
          config,
        });
        verifiedModel = candidate;
        verifiedText = response?.text;
        lastError = undefined;
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err || "");
        const lower = msg.toLowerCase();
        const retryable =
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("503") ||
          msg.includes("404") ||
          msg.includes("NOT_FOUND") ||
          lower.includes("not found") ||
          lower.includes("not supported");
        if (!retryable || i === candidates.length - 1) {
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
    const { plan } = resolvePlanAndModel(body?.plan, body?.model);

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
