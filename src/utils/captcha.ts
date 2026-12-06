import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import svgCaptcha from "svg-captcha";
import { JWT_SECRET } from "../configs/constant.js";

/**
 * Stateless captcha: the answer travels inside a short-lived signed token,
 * encrypted so the client cannot read it. Works on serverless hosts because
 * nothing has to be stored between the "get captcha" and "login" requests.
 */

const CAPTCHA_TTL_SECONDS = 5 * 60;

// Separate keys from the login JWT secret, so a captcha token can never be
// used as a login token and vice versa.
const SIGN_KEY = crypto.createHash("sha256").update(`${JWT_SECRET}:captcha-sign`).digest();
const ENC_KEY = crypto.createHash("sha256").update(`${JWT_SECRET}:captcha-enc`).digest();

interface CaptchaPayload {
    c: string; // encrypted answer
    n: string; // nonce, so each token is accepted only once
}

const encrypt = (text: string): string => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", ENC_KEY, iv);
    const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
};

const decrypt = (value: string): string => {
    const buf = Buffer.from(value, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", ENC_KEY, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
};

const readToken = (token: unknown): (CaptchaPayload & { exp: number }) | null => {
    if (typeof token !== "string" || !token) return null;
    try {
        return jwt.verify(token, SIGN_KEY) as CaptchaPayload & { exp: number };
    } catch {
        return null;
    }
};

// Best-effort replay protection: tokens already used on this server instance.
const usedNonces = new Map<string, number>();
const markUsed = (nonce: string, exp: number): boolean => {
    const now = Date.now() / 1000;
    for (const [n, e] of usedNonces) if (e < now) usedNonces.delete(n);
    if (usedNonces.has(nonce)) return false;
    usedNonces.set(nonce, exp);
    return true;
};

/** GET /captcha → { token, svg } */
export const getCaptcha = (_req: Request, res: Response) => {
    const captcha = svgCaptcha.create({
        size: 6,
        noise: 3,
        ignoreChars: "0oO1iIlL",
        color: false,
        width: 150,
        height: 48,
        fontSize: 48,
    });

    const token = jwt.sign(
        { c: encrypt(captcha.text), n: crypto.randomUUID() } satisfies CaptchaPayload,
        SIGN_KEY,
        { expiresIn: CAPTCHA_TTL_SECONDS }
    );

    res.set("Cache-Control", "no-store");
    res.json({ token, svg: captcha.data });
};

/** POST /captcha/audio { token } → { text }, for the "listen" button. */
export const getCaptchaAudio = (req: Request, res: Response) => {
    const payload = readToken(req.body?.token);
    if (!payload) {
        return res.status(400).json({ message: "Captcha expired. Please refresh it." });
    }
    res.set("Cache-Control", "no-store");
    res.json({ text: decrypt(payload.c) });
};

/**
 * Login guard: needs `captchaToken` and `captcha` in the body. Each token is
 * single-use, so the client must fetch a new captcha after every attempt.
 */
export const requireCaptcha = (req: Request, res: Response, next: NextFunction) => {
    const { captchaToken, captcha } = req.body ?? {};
    if (!captchaToken || typeof captcha !== "string" || !captcha.trim()) {
        return res.status(400).json({ message: "Please enter the captcha." });
    }

    const payload = readToken(captchaToken);
    if (!payload) {
        return res.status(400).json({ message: "Captcha expired. Please try again." });
    }
    if (!markUsed(payload.n, payload.exp)) {
        return res.status(400).json({ message: "Captcha already used. Please try again." });
    }

    const expected = decrypt(payload.c).toLowerCase();
    const given = typeof captcha === "string" ? captcha.trim().toLowerCase() : "";
    const ok =
        given.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));

    if (!ok) {
        return res.status(400).json({ message: "Incorrect captcha. Please try again." });
    }
    next();
};
