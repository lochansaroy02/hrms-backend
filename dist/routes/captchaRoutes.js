import express from "express";
import { getCaptcha, getCaptchaAudio } from "../utils/captcha.js";
const router = express.Router();
router.get("/", getCaptcha);
router.post("/audio", getCaptchaAudio);
export default router;
//# sourceMappingURL=captchaRoutes.js.map