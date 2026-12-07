var _a;
const jwtSecret = process.env.JWT_SECRET;
console.log(jwtSecret);
if (!jwtSecret) {
    throw new Error("JWT_SECRET environment variable is not set.");
}
export const JWT_SECRET = jwtSecret;
export const JWT_EXPIRES_IN = "7d";
// Comma-separated list of frontend origins allowed to call the API,
// e.g. CORS_ORIGINS="https://hrms.example.com,http://localhost:3000"
export const ALLOWED_ORIGINS = ((_a = process.env.CORS_ORIGINS) !== null && _a !== void 0 ? _a : "http://localhost:3000")
    .split(",")
    // Browsers send the origin without a trailing slash, so drop any.
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
//# sourceMappingURL=constant.js.map