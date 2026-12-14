// Phase 3 of moving Lead Radar and BeeBird into the CRM: once STAFF_MOVED_TO is set
// (the CRM's address, e.g. https://crm.brandtomandbrandter.com), the staff area here is
// switched off: pages forward to the CRM, the staff API refuses, BeeBird stops sending
// and the 9 am email stops. The news reader and the CRM's lead feed keep running.
import { redirect } from 'next/navigation';

export const movedTo = () => (process.env.STAFF_MOVED_TO || '').replace(/\/+$/, '');

/** On a staff page: forwards to the same screen in the CRM, if the staff area has moved */
export function forwardIfMoved(crmPath) {
    const base = movedTo();
    if (base) redirect(`${base}${crmPath}`);
}
