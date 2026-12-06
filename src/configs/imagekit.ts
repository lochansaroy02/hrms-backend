// ImageKit credentials (https://imagekit.io/dashboard/developer/api-keys).
// The private key must stay on the server; the browser only ever receives
// short-lived upload signatures created with it.
export const IMAGEKIT = {
    publicKey: process.env.IMAGEKIT_PUBLIC_KEY ?? "",
    privateKey: process.env.IMAGEKIT_PRIVATE_KEY ?? "",
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT ?? "",
    // Folder employee photos are uploaded into.
    employeePhotoFolder: process.env.IMAGEKIT_EMPLOYEE_FOLDER ?? "/hrms/employees",
};

export const isImageKitConfigured = () =>
    Boolean(IMAGEKIT.publicKey && IMAGEKIT.privateKey && IMAGEKIT.urlEndpoint);
