/*
 * BeeBird's AI: writes lead briefs, emails and proposals, and reads replies. Server only.
 *
 * Two providers, picked by BEEBIRD_AI (or by whichever key is set, Gemini first):
 *
 *   gemini   Google's Gemini API. Free tier: GEMINI_API_KEY from Google AI Studio.
 *            On the free tier Google may use what's sent to improve its products,
 *            so BeeBird sends only public facts (company, news, job titles).
 *            BEEBIRD_GEMINI_MODEL picks the model (default gemini-2.5-flash; if
 *            Google retires it, BeeBird picks the newest "flash" model itself).
 *   claude   Anthropic's Claude API, paid per use: ANTHROPIC_API_KEY.
 *            BEEBIRD_CLAUDE_MODEL picks the model (default claude-opus-5-5).
 *            If Claude declines a request, Anthropic re-runs it on its recommended
 *            fallback model ("fallbacks: default").
 *
 * BEEBIRD_AI_DAILY_LIMIT caps requests per day (default 200), so a mistake can't
 * run up a bill or use up the free quota.
 */
import Anthropic from '@anthropic-ai/sdk';
import { kvGet, kvSet } from '@/lib/staff/pipeline';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const g = globalThis.__bbAI || (globalThis.__bbAI = { geminiModel: null, claude: null });

function provider() {
    const pick = String(process.env.BEEBIRD_AI || '').toLowerCase();
    if (pick === 'gemini' || pick === 'claude') return pick;
    if (process.env.GEMINI_API_KEY) return 'gemini';
    if (process.env.ANTHROPIC_API_KEY) return 'claude';
    return 'gemini';
}

const dailyLimit = () => Math.max(1, Number(process.env.BEEBIRD_AI_DAILY_LIMIT) || 200);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const usageKey = () => `beebird:ai:${today()}`;

/** What the setup page shows */
export async function aiStatus() {
    const p = provider();
    const key = p === 'gemini' ? process.env.GEMINI_API_KEY : process.env.ANTHROPIC_API_KEY;
    const model = p === 'gemini' ? (g.geminiModel || process.env.BEEBIRD_GEMINI_MODEL || 'gemini-2.5-flash') : (process.env.BEEBIRD_CLAUDE_MODEL || 'claude-opus-5-5');
    const used = Number(await kvGet(usageKey()).catch(() => 0)) || 0;
    return {
        provider: p,
        label: p === 'gemini' ? 'Google Gemini' : 'Anthropic Claude',
        model,
        ready: Boolean(key),
        reason: key ? '' : p === 'gemini' ? 'GEMINI_API_KEY isn’t set on the server.' : 'ANTHROPIC_API_KEY isn’t set on the server.',
        usedToday: used,
        limit: dailyLimit(),
    };
}

class AIError extends Error {
    constructor(code, message) { super(message || code); this.code = code; }
}

async function countOne() {
    const used = Number(await kvGet(usageKey())) || 0;
    if (used >= dailyLimit()) throw new AIError('limit', `BeeBird’s AI limit for today (${dailyLimit()} requests) is used up. It resets at midnight.`);
    await kvSet(usageKey(), String(used + 1));
}

/* ---------- Gemini ---------- */

async function geminiModel(force = false) {
    if (g.geminiModel && !force) return g.geminiModel;
    const wanted = process.env.BEEBIRD_GEMINI_MODEL || 'gemini-2.5-flash';
    if (!force) return wanted;
    // the configured model is gone: take the newest flash model that can write text
    const res = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => ({}));
    const names = (data.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /flash/.test(m.name) && !/lite|image|tts|live|exp|preview|audio/.test(m.name))
        .map((m) => m.name.replace(/^models\//, ''))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (!names[0]) throw new AIError('model', `Gemini model ${wanted} isn’t available and no replacement was found.`);
    g.geminiModel = names[0];
    console.warn(`[beebird] Gemini model ${wanted} unavailable; using ${g.geminiModel}`);
    return g.geminiModel;
}

async function geminiCall({ system, prompt, schema, maxTokens }, retry = true) {
    const model = await geminiModel();
    const res = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
            systemInstruction: system ? { parts: [{ text: system }] } : undefined,
            contents: [{ role: 'user', parts: [{ text: schema ? `${prompt}\n\nAnswer with JSON only, matching this JSON schema:\n${JSON.stringify(schema)}` : prompt }] }],
            // newer Gemini models think first, and that counts against this limit, so leave room
            generationConfig: { maxOutputTokens: Math.max(maxTokens, 4096),...(schema ? { responseMimeType: 'application/json' } : {}) },
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(90000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404 && retry) { await geminiModel(true); return geminiCall({ system, prompt, schema, maxTokens }, false); }
    if (res.status === 429) throw new AIError('busy', 'Gemini’s free quota is used up for now. Try again later, or switch BeeBird to Claude.');
    if (res.status === 400 || res.status === 403) throw new AIError('key', `Gemini refused the request: ${data?.error?.message || res.status}`);
    if (!res.ok) throw new AIError('provider', `Gemini error ${res.status}: ${data?.error?.message || ''}`);
    const cand = data.candidates?.[0];
    if (!cand || cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw new AIError('declined', 'Gemini declined to write this.');
    const text = (cand.content?.parts || []).map((p) => p.text || '').join('');
    return { text, model };
}

/* ---------- Claude ---------- */

async function claudeCall({ system, prompt, schema, maxTokens }) {
    g.claude ||= new Anthropic();
    const model = process.env.BEEBIRD_CLAUDE_MODEL || 'claude-opus-5-5';
    let response;
    try {
        response = await g.claude.beta.messages.create({
            model,
            max_tokens: Math.max(maxTokens, 4000),
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system: system || undefined,
            output_config: { effort: 'medium', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
            messages: [{ role: 'user', content: prompt }],
        });
    } catch (err) {
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw new AIError('key', 'The Claude API key was refused (ANTHROPIC_API_KEY).');
        if (err instanceof Anthropic.RateLimitError) throw new AIError('busy', 'Claude is busy or the account’s limit is reached. Try again shortly.');
        if (err instanceof Anthropic.BadRequestError) throw new AIError('provider', `Claude refused the request: ${err.message}`);
        if (err instanceof Anthropic.APIError) throw new AIError('provider', `Claude error ${err.status ?? ''}: ${err.message}`);
        throw new AIError('provider', `Couldn’t reach Claude: ${err?.message || err}`);
    }
    if (response.stop_reason === 'refusal') throw new AIError('declined', 'Claude declined to write this.');
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, model: response.model };
}

/* ---------- what the rest of BeeBird uses ---------- */

/**
 * Writes text, or JSON when a schema is given: { text, json, provider, model }.
 * A JSON schema should list every property in "required" and set
 * additionalProperties: false (Claude enforces it exactly; Gemini is asked to follow it).
 */
export async function aiGenerate({ system = '', prompt, schema = null, maxTokens = 2000 }) {
    const status = await aiStatus();
    if (!status.ready) throw new AIError('setup', status.reason);
    await countOne();
    const call = status.provider === 'claude' ? claudeCall : geminiCall;
    const { text, model } = await call({ system, prompt, schema, maxTokens });
    let json = null;
    if (schema) {
        const raw = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
        try { json = JSON.parse(raw); } catch { throw new AIError('format', 'The AI’s answer wasn’t in the expected format. Please try again.'); }
    }
    return { text, json, provider: status.provider, model };
}

/** A tiny request to prove the AI works: one line in BeeBird's voice */
export async function aiTest() {
    const schema = { type: 'object', properties: { line: { type: 'string' } }, required: ['line'], additionalProperties: false };
    const out = await aiGenerate({
        system: 'You are BeeBird, the sales assistant inside Brandtom & Brandter, a marketing and branding agency in Chennai, India.',
        prompt: 'In one short, friendly sentence, tell the team you are ready to help them win new clients.',
        schema,
        maxTokens: 300,
    });
    return { line: String(out.json?.line || '').slice(0, 300), provider: out.provider, model: out.model };
}
