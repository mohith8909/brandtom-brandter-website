/*
 * The picture shown when a News page link is shared on WhatsApp, LinkedIn, X and so on
 * (1200 x 630). Drawn with next/og, so there is no image file to keep up to date.
 */
import { ImageResponse } from 'next/og';

export const ogSize = { width: 1200, height: 630 };

const SPECTRUM = 'linear-gradient(90deg, #FF3325 0%, #AE2A73 30%, #792784 50%, #00A3EA 72%, #8FD73A 100%)';
const HEX_COLORS = ['#FF3325', '#00A3EA', '#AE2A73', '#8FD73A', '#792784', '#3169C9', '#FF3325'];
// a small honeycomb on the right: centre plus six around it
const CELLS = [[0, 0], [1, 0], [-1, 0], [0.5, -0.87], [-0.5, -0.87], [0.5, 0.87], [-0.5, 0.87]];

function Honeycomb() {
    const r = 62, cx = 170, cy = 170;
    const hex = (x, y) => [0, 1, 2, 3, 4, 5].map((i) => {
        const a = (Math.PI / 180) * (60 * i - 30);
        return `${x + (r - 6) * Math.cos(a)},${y + (r - 6) * Math.sin(a)}`;
    }).join(' ');
    return (
        <svg width="340" height="340" viewBox="0 0 340 340">
            {CELLS.map(([q, s], i) => (
                <polygon key={i} points={hex(cx + q * r * 1.73, cy + s * r * 1.73)} fill={HEX_COLORS[i]} opacity={i === 0 ? 1 : 0.85} />
            ))}
        </svg>
    );
}

/** eyebrow: small label; title: big words; footer: line at the bottom */
export function ogCard({ eyebrow, title, footer }) {
    const long = title.length > 60;
    return new ImageResponse(
        (
            <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0A0A0F', color: '#fff', position: 'relative' }}>
                <div style={{ height: 14, width: '100%', background: SPECTRUM, display: 'flex' }} />
                <div style={{ display: 'flex', flex: 1, padding: '56px 70px 50px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', maxWidth: 740 }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ fontSize: 26, letterSpacing: 6, textTransform: 'uppercase', color: '#FF3325', fontWeight: 700, display: 'flex' }}>{eyebrow}</div>
                            <div style={{ marginTop: 26, fontSize: long ? 60 : title.length < 12 ? 170 : 96, fontWeight: 700, lineHeight: 1.04, letterSpacing: title.length < 12 ? -6 : -2, display: 'flex' }}>{title}</div>
                        </div>
                        <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.7)', display: 'flex' }}>{footer}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                        <Honeycomb />
                    </div>
                </div>
            </div>
        ),
        ogSize,
    );
}
