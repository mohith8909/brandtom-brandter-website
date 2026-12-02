// Runs once when the server starts: begins collecting news and leads in the background
// (so the Lead Radar is current even when nobody has opened the site since a restart),
// and the Lead Radar's morning email check
export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { startCollecting } = await import('./lib/news/store');
        startCollecting();
        const { startDigest } = await import('./lib/staff/digest');
        startDigest();
    }
}
