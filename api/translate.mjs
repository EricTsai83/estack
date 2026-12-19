import { handleTranslation } from "../tools/estack-studio/plugin/translate.mjs";

export default function handler(req, res) {
  return handleTranslation(req, res, process.cwd(), process.env.GEMINI_API_KEY);
}
