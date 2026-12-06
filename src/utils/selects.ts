// Never send password hashes back to clients.
export const omitPassword = { password: true } as const;
