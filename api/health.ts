import type { IncomingMessage, ServerResponse } from "node:http";

type ApiRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

type ApiResponse = ServerResponse & {
  status?: (code: number) => ApiResponse;
  json?: (body: unknown) => void;
};

function sendJson(res: ApiResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default function handler(_req: ApiRequest, res: ApiResponse): void {
  try {
    const configured = Boolean((process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim());
    sendJson(res, 200, {
      ok: true,
      configured,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || "Unknown error");
    sendJson(res, 500, { ok: false, error: msg });
  }
}
