import styles from './GlassIcons.module.css';

/*
 * Glass Icons (adapted from React Bits, MIT + Commons Clause), drawn with CSS only:
 * a tilted colour plate behind a frosted glass tile. On hover or keyboard focus the
 * plate swings out and the label shows below. Touch screens get the resting look;
 * reduced motion drops the movement.
 *
 * items: [{ href, label, icon: <svg/>, color }]
 */
export default function GlassIcons({ items, className = '' }) {
    return (
        <ul className={`${styles.icons} ${className}`}>
            {items.map((it) => (
                <li key={it.label}>
                    <a
                        href={it.href}
                        className={styles.icon}
                        style={{ '--plate': it.color }}
                        aria-label={it.label}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span className={styles.plate} aria-hidden="true" />
                        <span className={styles.glass} aria-hidden="true">{it.icon}</span>
                        <span className={styles.label} aria-hidden="true">{it.label}</span>
                    </a>
                </li>
            ))}
        </ul>
    );
}
