import { handleHealth, type ApiRequestLike, type ApiResponseLike } from "../server/examService.ts";

export default function handler(req: ApiRequestLike, res: ApiResponseLike) {
  handleHealth(req, res);
}
