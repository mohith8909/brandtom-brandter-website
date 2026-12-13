/*
 * Lead Radar → CRM. When a lead moves on (contacted, in talks, won, not a fit),
 * the agency CRM gets a matching deal in its "New business" pipeline, so the
 * Business Development pipeline, campaigns and the Operations board stay in one
 * place. Server only.
 *
 * Settings (GoDaddy › My Apps › Settings › Secrets):
 *   CRM_URL      the CRM's address, e.g. https://crm.brandtomandbrandter.com
 *   CRM_API_KEY  a CRM API key with the "deals:write" scope
 *                (CRM › Settings › API keys › New key)
 *
 * Without both settings nothing is sent. A failed send is logged and never
 * blocks the Lead Radar. The CRM keeps one deal per lead (by its key) and never
 * moves a deal back to an earlier stage.
 */

const SYNCED = new Set(['contacted', 'talks', 'won', 'nofit']);

export const crmReady = () => Boolean(process.env.CRM_URL && process.env.CRM_API_KEY);

/** Sends one lead to the CRM. Resolves to the CRM's answer, or null when not set up. */
export async function syncLeadToCrm(state) {
    if (!crmReady() || !state || !SYNCED.has(state.status)) return null;
    let contact = null;
    try {
        // Imported here: the BeeBird store itself imports the pipeline module.
        const { getLead } = await import('@/lib/beebird/store');
        contact = (await getLead(state.key))?.contact || null;
    } catch { /* no BeeBird record for this lead */ }

    const url = `${process.env.CRM_URL.replace(/\/+$/, '')}/api/v1/leads`;
    const body = {
        ref: state.key,
        company: state.company || state.key,
        status: state.status,
        value: state.value ?? null,
        currency: 'INR',
        ownerEmail: state.owner || null,
        nextStep: state.nextStep || null,
        contactName: contact?.name || null,
        email: contact?.email || null,
    };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.CRM_API_KEY}` },
            body: JSON.stringify(body),
            signal: ctrl.signal,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) console.error('[crm] lead sync refused', res.status, data?.error?.message || '');
        return data;
    } catch (err) {
        console.error('[crm] lead sync failed', err?.message || err);
        return null;
    } finally {
        clearTimeout(timer);
    }
}
