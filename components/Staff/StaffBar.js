import Image from 'next/image';
import Link from 'next/link';
import styles from './Staff.module.css';

/*
 * The staff pages' own top bar: a work tool, not the public site's header
 * (no "Let's Talk", phone or menu). Shows who is signed in, with sign out.
 */
export default function StaffBar({ user }) {
    return (
        <header className={styles.staffBar}>
            <div className={styles.staffBarIn}>
                <Link href="/" className={styles.barLogo} aria-label="Brandtom & Brandter website">
                    <Image src="/assets/opt/brandtom-logo.webp" alt="Brandtom & Brandter" width={140} height={45} priority />
                </Link>
                <span className={styles.barTool}>{user ? 'Lead Radar' : 'Staff'}</span>
                {user && (
                    <form action="/api/staff/logout" method="post" className={styles.barUser}>
                        <span className={styles.barName} title={user.email}>
                            <span className={styles.barAvatar} aria-hidden="true">{String(user.name || user.email)[0].toUpperCase()}</span>
                            <span className={styles.barNameText}>{user.name}</span>
                        </span>
                        <button type="submit" className={styles.barSignOut}>Sign out</button>
                    </form>
                )}
            </div>
        </header>
    );
}
