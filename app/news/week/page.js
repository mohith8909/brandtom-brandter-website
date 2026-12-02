import { redirect } from 'next/navigation';
import { weekId } from '@/lib/news/store';

export const dynamic = 'force-dynamic';

// /news/week always opens the current week's roundup
export default function ThisWeek() {
    redirect(`/news/week/${weekId()}`);
}
