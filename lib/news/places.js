/*
 * Indian cities and states mentioned in a headline or summary, for the Lead Radar's
 * city and state filters. Each city is listed with its state; other spellings point
 * to the same city.
 */

const CITY_LIST = [
    // Tamil Nadu
    ['Chennai', 'Tamil Nadu', 'madras'], ['Coimbatore', 'Tamil Nadu', 'kovai'], ['Madurai', 'Tamil Nadu'],
    ['Tiruchirappalli', 'Tamil Nadu', 'trichy|tiruchi'], ['Salem', 'Tamil Nadu'], ['Tiruppur', 'Tamil Nadu', 'tirupur'],
    ['Erode', 'Tamil Nadu'], ['Vellore', 'Tamil Nadu'], ['Tirunelveli', 'Tamil Nadu'], ['Thoothukudi', 'Tamil Nadu', 'tuticorin'],
    ['Hosur', 'Tamil Nadu'], ['Sriperumbudur', 'Tamil Nadu'], ['Oragadam', 'Tamil Nadu'], ['Thanjavur', 'Tamil Nadu'],
    ['Kanchipuram', 'Tamil Nadu', 'kancheepuram'], ['Nagercoil', 'Tamil Nadu'], ['Karur', 'Tamil Nadu'],
    // Karnataka
    ['Bengaluru', 'Karnataka', 'bangalore'], ['Mysuru', 'Karnataka', 'mysore'], ['Mangaluru', 'Karnataka', 'mangalore'],
    ['Hubballi', 'Karnataka', 'hubli|hubballi-dharwad'], ['Belagavi', 'Karnataka', 'belgaum'], ['Udupi', 'Karnataka'],
    // Kerala
    ['Kochi', 'Kerala', 'cochin|ernakulam'], ['Thiruvananthapuram', 'Kerala', 'trivandrum'], ['Kozhikode', 'Kerala', 'calicut'],
    ['Thrissur', 'Kerala', 'trichur'], ['Kannur', 'Kerala'], ['Kollam', 'Kerala'], ['Palakkad', 'Kerala'],
    // Telangana, Andhra Pradesh
    ['Hyderabad', 'Telangana', 'secunderabad|cyberabad'], ['Warangal', 'Telangana'],
    ['Visakhapatnam', 'Andhra Pradesh', 'vizag'], ['Vijayawada', 'Andhra Pradesh'], ['Tirupati', 'Andhra Pradesh'],
    ['Guntur', 'Andhra Pradesh'], ['Amaravati', 'Andhra Pradesh'], ['Nellore', 'Andhra Pradesh'], ['Sri City', 'Andhra Pradesh'],
    ['Puducherry', 'Puducherry', 'pondicherry'],
    // West
    ['Mumbai', 'Maharashtra', 'bombay|navi mumbai|thane'], ['Pune', 'Maharashtra'], ['Nagpur', 'Maharashtra'], ['Nashik', 'Maharashtra'],
    ['Aurangabad', 'Maharashtra', 'chhatrapati sambhajinagar'], ['Ahmedabad', 'Gujarat'], ['Surat', 'Gujarat'], ['Vadodara', 'Gujarat', 'baroda'],
    ['Rajkot', 'Gujarat'], ['Gandhinagar', 'Gujarat', 'gift city'], ['Goa', 'Goa', 'panaji|panjim'],
    // North
    ['Delhi', 'Delhi', 'new delhi|ncr'], ['Gurugram', 'Haryana', 'gurgaon'], ['Noida', 'Uttar Pradesh', 'greater noida'],
    ['Faridabad', 'Haryana'], ['Ghaziabad', 'Uttar Pradesh'], ['Lucknow', 'Uttar Pradesh'], ['Kanpur', 'Uttar Pradesh'],
    ['Varanasi', 'Uttar Pradesh'], ['Agra', 'Uttar Pradesh'], ['Jaipur', 'Rajasthan'], ['Jodhpur', 'Rajasthan'], ['Udaipur', 'Rajasthan'],
    ['Chandigarh', 'Chandigarh'], ['Ludhiana', 'Punjab'], ['Amritsar', 'Punjab'], ['Mohali', 'Punjab'], ['Dehradun', 'Uttarakhand'],
    ['Indore', 'Madhya Pradesh'], ['Bhopal', 'Madhya Pradesh'], ['Raipur', 'Chhattisgarh'], ['Srinagar', 'Jammu and Kashmir'],
    // East
    ['Kolkata', 'West Bengal', 'calcutta'], ['Bhubaneswar', 'Odisha'], ['Patna', 'Bihar'], ['Ranchi', 'Jharkhand'],
    ['Jamshedpur', 'Jharkhand'], ['Guwahati', 'Assam'],
];

const STATE_LIST = [
    'Tamil Nadu', 'Karnataka', 'Kerala', 'Telangana', 'Andhra Pradesh', 'Puducherry', 'Maharashtra', 'Gujarat', 'Goa',
    'Delhi', 'Haryana', 'Uttar Pradesh', 'Rajasthan', 'Punjab', 'Chandigarh', 'Uttarakhand', 'Himachal Pradesh',
    'Madhya Pradesh', 'Chhattisgarh', 'West Bengal', 'Odisha', 'Bihar', 'Jharkhand', 'Assam', 'Jammu and Kashmir',
];
export const SOUTH_STATES = new Set(['Tamil Nadu', 'Karnataka', 'Kerala', 'Telangana', 'Andhra Pradesh', 'Puducherry']);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CITIES = CITY_LIST.map(([city, state, alt]) => ({
    city, state,
    re: new RegExp(`\\b(${[escape(city.toLowerCase()), ...(alt ? alt.split('|') : [])].join('|')})\\b`, 'i'),
}));
const STATES = STATE_LIST.map((state) => ({ state, re: new RegExp(`\\b${escape(state.toLowerCase())}\\b`, 'i') }));
// "Goa" and "Delhi" are both city and state; Odisha is also "Orissa"
STATES.push({ state: 'Odisha', re: /\borissa\b/i });

/** Places named in a piece of text: { cities: [{city, state}], states: [state] } */
export function placesIn(text) {
    const t = String(text || '');
    const cities = CITIES.filter((c) => c.re.test(t)).map(({ city, state }) => ({ city, state }));
    const states = new Set(cities.map((c) => c.state));
    for (const s of STATES) if (s.re.test(t)) states.add(s.state);
    return { cities, states: [...states] };
}

/** The state of a city name (from Apollo or the website), if we know it */
export function stateOfCity(name) {
    const c = CITIES.find((x) => x.re.test(String(name || '')));
    return c ? c.state : null;
}

// Contact services may give Indian states as short codes
const CODES = {
    TN: 'Tamil Nadu', KA: 'Karnataka', KL: 'Kerala', TG: 'Telangana', TS: 'Telangana', AP: 'Andhra Pradesh', PY: 'Puducherry',
    MH: 'Maharashtra', GJ: 'Gujarat', GA: 'Goa', DL: 'Delhi', HR: 'Haryana', UP: 'Uttar Pradesh', RJ: 'Rajasthan', PB: 'Punjab',
    CH: 'Chandigarh', UK: 'Uttarakhand', UT: 'Uttarakhand', HP: 'Himachal Pradesh', MP: 'Madhya Pradesh', CT: 'Chhattisgarh',
    CG: 'Chhattisgarh', WB: 'West Bengal', OR: 'Odisha', OD: 'Odisha', BR: 'Bihar', JH: 'Jharkhand', AS: 'Assam', JK: 'Jammu and Kashmir',
};
export function stateName(codeOrName) {
    const v = String(codeOrName || '').trim();
    if (!v) return null;
    if (CODES[v.toUpperCase()]) return CODES[v.toUpperCase()];
    return STATE_LIST.find((s) => s.toLowerCase() === v.toLowerCase()) || null;
}
