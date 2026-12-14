import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import StaffBar from '@/components/Staff/StaffBar';
import { authConfig, readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import styles from '@/components/Staff/Staff.module.css';
import { forwardIfMoved } from '@/lib/staff/moved';

export const metadata = { title: 'Staff sign-in | Brandtom & Brandter' };

const MESSAGES = {
    not_staff: 'That account isn’t a Brandtom & Brandter work account. Sign in with your @brandtomandbrandter.com Microsoft account.',
    cancelled: 'Sign-in was cancelled.',
    expired: 'That sign-in took too long or was opened twice. Please try again.',
    microsoft: 'Microsoft couldn’t complete the sign-in. Please try again, or ask your admin to check the app setup.',
    setup: 'Staff sign-in isn’t switched on yet. Your admin needs to add the Microsoft sign-in settings to the server.',
};

export default async function StaffLogin({ searchParams }) {
    forwardIfMoved('/lead-radar');
    const jar = await cookies();
    if (readSession(jar.get(SESSION_COOKIE)?.value)) redirect('/staff/radar');
    const sp = await searchParams;
    const cfg = authConfig();
    const error = MESSAGES[sp?.error] || null;

    return (
        <main id="main-content" className={styles.main}>
            <StaffBar />
            <section className={styles.login}>
                <div className={styles.loginCard}>
                    <span className={styles.lock} aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
                    </span>
                    <p className={styles.eyebrow}>Staff only</p>
                    <h1 className={styles.loginTitle}>Brandtom &amp; Brandter team</h1>
                    <p className={styles.loginText}>
                        Sign in with your work Microsoft account to open the Lead Radar: companies showing signs they need a marketing or advertising agency.
                    </p>

                    {sp?.signed_out && <p className={styles.ok} role="status">You’re signed out.</p>}
                    {error && <p className={styles.err} role="alert">{error}</p>}

                    {(cfg.ready || !cfg.devLogin) && (
                        <a href="/api/staff/login" className={styles.msButton} data-transition="manual">
                            <svg width="20" height="20" viewBox="0 0 21 21" aria-hidden="true">
                                <rect x="1" y="1" width="9" height="9" fill="#f25022" /><rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                                <rect x="1" y="11" width="9" height="9" fill="#00a4ef" /><rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                            </svg>
                            Sign in with Microsoft
                        </a>
                    )}
                    {cfg.devLogin && (
                        <a href="/api/staff/login?dev=1" className={styles.devButton} data-transition="manual">
                            Test sign-in (this computer only)
                        </a>
                    )}

                    <p className={styles.small}>Only @brandtomandbrandter.com accounts can sign in. This page isn’t listed on the website or in search engines.</p>
                </div>
            </section>
        </main>
    );
}
