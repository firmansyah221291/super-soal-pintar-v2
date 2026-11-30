import { handleVerify, type ApiRequestLike, type ApiResponseLike } from "../../server/examService.ts";

export default async function handler(req: ApiRequestLike, res: ApiResponseLike) {
  await handleVerify(req, res);
}
