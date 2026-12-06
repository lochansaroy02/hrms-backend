var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import crypto from "crypto";
import { IMAGEKIT, isImageKitConfigured } from "../configs/imagekit.js";
import { canAccessUser } from "../middlewares/authMiddleware.js";
import prisma from "../utils/prisma.js";
/**
 * Saves an employee's Aadhaar and selfie image URLs, and optionally their
 * profile photo URL. POST /photo/create
 * Body: { userId, aadharUrl, selfieUrl, photoUrl? }
 */
export const addPhoto = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const { userId, aadharUrl, selfieUrl, photoUrl } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
        if (!userId || !aadharUrl || !selfieUrl) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: userId, aadharUrl, or selfieUrl",
            });
        }
        const user = yield prisma.user.findUnique({
            where: { id: String(userId) },
            select: { id: true, adminId: true },
        });
        if (!user || !canAccessUser(req.auth, user)) {
            return res.status(404).json({ success: false, message: "User not found." });
        }
        const [photo] = yield prisma.$transaction([
            prisma.photos.create({
                data: {
                    userId: user.id,
                    aadharUrl: String(aadharUrl),
                    selfieUrl: String(selfieUrl),
                },
            }),
            ...(photoUrl
                ? [prisma.user.update({ where: { id: user.id }, data: { photoUrl: String(photoUrl) } })]
                : []),
        ]);
        return res.status(201).json({
            success: true,
            message: "Photos saved successfully.",
            data: photo,
        });
    }
    catch (error) {
        console.error("Error saving photo(s):", error);
        res.status(500).json({
            success: false,
            message: "Internal Server Error during photo save.",
        });
    }
});
/**
 * Short-lived signature that lets the browser upload one file straight to
 * ImageKit without seeing the private key. GET /photo/imagekit-auth (admin only)
 * See https://imagekit.io/docs/api-reference/upload-file/upload-file#how-to-implement-client-side-file-upload
 */
export const getImageKitAuth = (_req, res) => {
    if (!isImageKitConfigured()) {
        return res.status(503).json({
            success: false,
            message: "Photo uploads are not configured on the server (ImageKit keys missing).",
        });
    }
    const token = crypto.randomUUID();
    // Unix seconds; ImageKit requires it to be less than 1 hour ahead.
    const expire = Math.floor(Date.now() / 1000) + 30 * 60;
    const signature = crypto
        .createHmac("sha1", IMAGEKIT.privateKey)
        .update(token + expire)
        .digest("hex");
    // Never cache: each token can only be used once.
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
        token,
        expire,
        signature,
        publicKey: IMAGEKIT.publicKey,
        urlEndpoint: IMAGEKIT.urlEndpoint,
        folder: IMAGEKIT.employeePhotoFolder,
    });
};
//# sourceMappingURL=photoController.js.map