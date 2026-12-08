/** Shown when a table is missing or the database is not connected. */
export function SetupNotice() {
  return (
    <p role="alert" className="panel mb-4 border-marigold bg-marigold/20 p-4 text-sm font-medium">
      This data is not ready yet. Run <code>supabase/migrations/202612080001_trackers.sql</code> in the Supabase SQL editor, then run the fetch jobs.
    </p>
  );
}
