import { handleGenerateExam, type ApiRequestLike, type ApiResponseLike } from "../../server/examService.ts";

export default async function handler(req: ApiRequestLike, res: ApiResponseLike) {
  await handleGenerateExam(req, res);
}
