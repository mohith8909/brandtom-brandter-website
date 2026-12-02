// The Lead Radar's data: leads from the news plus the shared list (status, owner,
// notes) and saved contacts. Leads someone is working on stay listed after they drop
// out of the news. A company's office city and state join the places in its news.
import { getLeads } from '@/lib/news/store';
import { SOUTH_STATES } from '@/lib/news/places';
import { getPipeline } from './pipeline';
import { allContacts, queueContacts } from './contacts';

export async function getRadar({ queue = false } = {}) {
    const [leads, pipeline, contacts] = await Promise.all([getLeads().catch(() => []), getPipeline(), allContacts().catch(() => ({}))]);
    const seen = new Set(leads.map((l) => l.key));
    const kept = Object.values(pipeline.states)
        .filter((s) => !seen.has(s.key) && (s.status !== 'new' || s.owner || pipeline.notes[s.key]?.length))
        .map((s) => ({ key: s.key, company: s.company, score: 0, level: 'watch', south: false, cities: [], states: [], types: [], latest: s.updatedAt, signals: [], topics: [], quiet: true }));
    const all = [...leads, ...kept].map((l) => {
        const hq = contacts[l.key]?.company;
        if (!hq?.city && !hq?.state) return l;
        const cities = hq.city && !l.cities.includes(hq.city) ? [hq.city, ...l.cities] : l.cities;
        const states = hq.state && !l.states.includes(hq.state) ? [hq.state, ...l.states] : l.states;
        return { ...l, cities, states, south: l.south || states.some((s) => SOUTH_STATES.has(s)) };
    });
    if (queue) queueContacts(all, contacts);
    return { leads: all, pipeline, contacts };
}
