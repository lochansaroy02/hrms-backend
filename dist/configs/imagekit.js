var _a, _b, _c, _d;
// ImageKit credentials (https://imagekit.io/dashboard/developer/api-keys).
// The private key must stay on the server; the browser only ever receives
// short-lived upload signatures created with it.
export const IMAGEKIT = {
    publicKey: (_a = process.env.IMAGEKIT_PUBLIC_KEY) !== null && _a !== void 0 ? _a : "",
    privateKey: (_b = process.env.IMAGEKIT_PRIVATE_KEY) !== null && _b !== void 0 ? _b : "",
    urlEndpoint: (_c = process.env.IMAGEKIT_URL_ENDPOINT) !== null && _c !== void 0 ? _c : "",
    // Folder employee photos are uploaded into.
    employeePhotoFolder: (_d = process.env.IMAGEKIT_EMPLOYEE_FOLDER) !== null && _d !== void 0 ? _d : "/hrms/employees",
};
export const isImageKitConfigured = () => Boolean(IMAGEKIT.publicKey && IMAGEKIT.privateKey && IMAGEKIT.urlEndpoint);
//# sourceMappingURL=imagekit.js.map