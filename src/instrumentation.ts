/** Next.js calls this once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.LOCAL_SCHEDULER === "on") {
      const { startScheduler } = await import("@/lib/jobs/scheduler");
      startScheduler();
    }
  }
}
