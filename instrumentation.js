// Runs once when the server starts: begins the Lead Radar's morning email check
export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { startDigest } = await import('./lib/staff/digest');
        startDigest();
    }
}
