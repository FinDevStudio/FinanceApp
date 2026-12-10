/** Admin is marked in app_metadata, which only the server's secret key can write. Signing up can never set it. */
export const isAdminUser = (user: { app_metadata?: Record<string, unknown> } | null | undefined) => user?.app_metadata?.role === "admin";
