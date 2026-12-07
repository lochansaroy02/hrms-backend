const jwtSecret = process.env.JWT_SECRET;
console.log(jwtSecret)
if (!jwtSecret) {
    throw new Error("JWT_SECRET environment variable is not set.");
}

export const JWT_SECRET: string = jwtSecret;
export const JWT_EXPIRES_IN = "7d";

// Comma-separated list of frontend origins allowed to call the API,
// e.g. CORS_ORIGINS="https://hrms.example.com,http://localhost:3000"
export const ALLOWED_ORIGINS: string[] = (process.env.CORS_ORIGINS ?? "http://localhost:3000")
    .split(",")
    // Browsers send the origin without a trailing slash, so drop any.
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
