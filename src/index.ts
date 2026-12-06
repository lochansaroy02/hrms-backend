import cors, { CorsOptions } from "cors";
import express, { Request, Response } from "express";
import { ALLOWED_ORIGINS } from "./configs/constant.js";

// Routes
import adminRoutes from "./routes/adminRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import captchaRoutes from "./routes/captchaRoutes.js";
import photosRoutes from "./routes/photosRoutes.js";
import userRoutes from "./routes/userRoutes.js";

const app = express();
app.use(express.json());

// In development, accept the frontend from localhost, 127.0.0.1 or a LAN
// address (the "Network:" URL Next.js prints) on any port.
const isProduction = process.env.NODE_ENV === "production" || !!process.env.VERCEL;
const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;

// Allowed origins come from the CORS_ORIGINS env var (see configs/constant.ts).
const corsOptions: CorsOptions = {
    origin: (origin, callback) => {
        if (!origin || ALLOWED_ORIGINS.includes(origin) || (!isProduction && DEV_ORIGIN.test(origin))) {
            callback(null, true);
        } else {
            // Refuse without throwing: the browser blocks the request because
            // no Access-Control-Allow-Origin header is sent, instead of a 500.
            console.warn(`CORS blocked: ${origin}`);
            callback(null, false);
        }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
};

// ✅ Apply CORS globally (fixes path-to-regexp error)
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));// Allow preflight for all routes

// --- Routes ---
app.use("/admin", adminRoutes);
app.use("/auth", authRoutes);
app.use("/captcha", captchaRoutes);
app.use("/photo", photosRoutes);
app.use("/user", userRoutes);

// Health check
app.get("/", (req: Request, res: Response) => {
    res.json({ message: "HRMS API is running" });
});

// Local dev only
if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
    const port = process.env.PORT || 8080;
    app.listen(port, () => {
        console.log(`🚀 Server running locally on port ${port}`);
    });
}

export default app;
