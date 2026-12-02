// Staff pages: private, kept out of search engines and link previews
export const metadata = {
    title: 'Staff | Brandtom & Brandter',
    robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export const dynamic = 'force-dynamic';

export default function StaffLayout({ children }) {
    return children;
}
