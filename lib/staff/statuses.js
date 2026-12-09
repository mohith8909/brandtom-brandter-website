// Where a lead stands with us. Shared by the server and the Lead Radar page.
export const STATUSES = [
    { id: 'new', label: 'New' },
    { id: 'contacted', label: 'Contacted' },
    { id: 'talks', label: 'In talks' },
    { id: 'won', label: 'Won' },
    { id: 'nofit', label: 'Not a fit' },
];
export const STATUS_IDS = STATUSES.map((s) => s.id);
export const statusLabel = (id) => (STATUSES.find((s) => s.id === id) || STATUSES[0]).label;
// Still being worked on (shown by default)
export const isOpen = (id) => id !== 'won' && id !== 'nofit';

export const NOTE_MAX = 2000;
// A deal's next step (BeeBird), and the largest deal value accepted, in rupees (₹1,000 crore)
export const NEXT_STEP_MAX = 200;
export const DEAL_VALUE_MAX = 10_000_000_000;
// Lead keys are made by companyKey(): letters and digits only
export const okKey = (k) => typeof k === 'string' && /^[\p{L}\p{N}]{1,100}$/u.test(k);
