/*
 * One scroll, one part: while the story is pinned, a wheel turn, trackpad swipe, phone
 * swipe or arrow / Page / space key moves exactly one part on, glides there, and rests.
 * A trackpad's leftover momentum is ignored, so a strong flick can't skip parts or land
 * between them; a fresh scroll, swipe or key press during a glide is remembered (one, not
 * more) and played as soon as the glide ends, so scrolling on never feels swallowed. Up at the first part and down at the last
 * let the page scroll on as normal, so nobody gets stuck.
 *
 *   stops     story times (0..tEnd) of the resting frames, one per part
 *   st        the story's pinning ScrollTrigger (its start / end give the scroll range)
 *   onIndex   called with the part being moved to
 */

const GAP_MS = 140;      // a pause this long between wheel events starts a new gesture
const SWIPE_PX = 28;     // finger travel that counts as a swipe
const KEYS_DOWN = new Set(['ArrowDown', 'PageDown', ' ']);
const KEYS_UP = new Set(['ArrowUp', 'PageUp']);

export function createStepper({ st, stops, tEnd, onIndex }) {
    const lenis = () => window.__lenis;
    const pageY = () => lenis()?.scroll ?? window.scrollY;
    const yOf = (t) => st.start + (t / tEnd) * (st.end - st.start);
    const ys = () => stops.map(yOf);

    let moving = false;      // a glide is playing
    let gestureBusy = false; // the current wheel gesture already moved a part
    let lastWheel = 0;
    let lastInput = 0;       // last wheel / touch / key, to tell the visitor's scrolling from links
    let index = -1;
    let queued = 0;          // a direction asked for during the glide (1, -1 or 0)

    const go = (i, { fromUser = true } = {}) => {
        const list = ys();
        i = Math.max(0, Math.min(list.length - 1, i));
        const from = pageY();
        const span = Math.abs(stops[i] - stops[Math.max(0, Math.min(stops.length - 1, nearest(from)))]);
        // the glide plays the 3D transition, so longer transitions (the fly-through) get more time
        const duration = Math.min(1.9, Math.max(1.05, 0.85 + span * 0.2));
        index = i;
        onIndex?.(i);
        moving = true;
        const done = () => {
            moving = false;
            const d = queued;
            queued = 0;
            if (!d) return;
            const t = targetFor(d);
            if (t != null) go(t);
        };
        if (lenis()) {
            lenis().scrollTo(list[i], { duration, easing: (t) => t, lock: true, force: true, onComplete: done });
        } else {
            window.scrollTo({ top: list[i], behavior: 'smooth' });
            setTimeout(done, duration * 1000);
        }
        if (fromUser) lastInput = performance.now();
    };

    const nearest = (y) => {
        const list = ys();
        let best = 0;
        list.forEach((v, i) => { if (Math.abs(v - y) < Math.abs(list[best] - y)) best = i; });
        return best;
    };

    // Where one step in direction d goes from here: a part index, or null to let the page scroll
    const targetFor = (d) => {
        const y = pageY(), list = ys();
        if (d > 0) {
            if (y < st.start - 2 || y >= list[list.length - 1] - 2) return null;
            const i = list.findIndex((v) => v > y + 2);
            return i < 0 ? null : i;
        }
        if (y > st.end + 2 || y <= list[0] + 2) return null;
        for (let i = list.length - 1; i >= 0; i--) if (list[i] < y - 2) return i;
        return null;
    };

    /* ---------- wheel and trackpad ---------- */
    const onWheel = (e) => {
        if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // pinch zoom, sideways
        const now = performance.now();
        const newGesture = now - lastWheel > GAP_MS;
        lastWheel = now;
        lastInput = now;
        if (moving) {
            e.preventDefault(); e.stopPropagation();
            // a new gesture (not momentum) during the glide: keep it for when the glide ends
            if (newGesture && Math.abs(e.deltaY) >= 2) { queued = Math.sign(e.deltaY); gestureBusy = true; }
            return;
        }
        if (newGesture) gestureBusy = false;
        if (gestureBusy) { e.preventDefault(); e.stopPropagation(); return; } // momentum of a used gesture
        if (Math.abs(e.deltaY) < 2) return;
        const t = targetFor(Math.sign(e.deltaY));
        if (t == null) return; // past either end: scroll on as normal
        e.preventDefault();
        e.stopPropagation(); // keep the smooth-scroll library from scrolling as well
        gestureBusy = true;
        go(t);
    };

    /* ---------- touch ---------- */
    let touchY = null, touchMode = null; // 'step' | 'free' | 'done'
    const onTouchStart = (e) => {
        if (e.touches.length !== 1) { touchY = null; return; }
        touchY = e.touches[0].clientY;
        touchMode = null;
        lastInput = performance.now();
    };
    const onTouchMove = (e) => {
        if (touchY == null) return;
        lastInput = performance.now();
        const dy = touchY - e.touches[0].clientY; // > 0: finger moves up, page goes down
        if (touchMode === 'free') return;
        if (touchMode === 'done') { e.preventDefault(); return; }
        if (moving) {
            e.preventDefault();
            if (Math.abs(dy) >= SWIPE_PX) { queued = Math.sign(dy); touchMode = 'done'; }
            return;
        }
        if (touchMode == null) {
            if (Math.abs(dy) < 6) return;
            touchMode = targetFor(Math.sign(dy)) == null ? 'free' : 'step';
            if (touchMode === 'free') return;
        }
        e.preventDefault();
        if (Math.abs(dy) >= SWIPE_PX) {
            const t = targetFor(Math.sign(dy));
            touchMode = 'done';
            if (t != null) go(t);
        }
    };
    const onTouchEnd = () => { touchY = null; };

    /* ---------- keys ---------- */
    const onKey = (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        const el = document.activeElement;
        if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return; // typing
        if (e.key === ' ' && el && /^(BUTTON|A|SUMMARY)$/.test(el.tagName)) return; // space presses buttons
        const d = KEYS_DOWN.has(e.key) && !(e.key === ' ' && e.shiftKey) ? 1
            : KEYS_UP.has(e.key) || (e.key === ' ' && e.shiftKey) ? -1 : 0;
        if (!d) return;
        lastInput = performance.now();
        if (moving) { e.preventDefault(); if (!e.repeat) queued = d; return; }
        const t = targetFor(d);
        if (t == null) return;
        e.preventDefault();
        go(t);
    };

    /* ---------- arriving, and the scrollbar ---------- */
    // Scrolling into the story from above or below (the visitor's own scrolling, not a link's
    // glide) is caught at the edge and taken to the first or last part. And whenever the page
    // comes to rest between two parts (after dragging the scrollbar, say), it moves to the
    // nearer one.
    let prevY = pageY(), settleTimer = 0, pointerDown = false;
    const settle = () => {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
            if (moving || pointerDown) return;
            const y = pageY(), list = ys();
            if (y <= list[0] + 2 || y >= list[list.length - 1] - 2) return;
            const i = nearest(y);
            if (Math.abs(list[i] - y) > 2) go(i, { fromUser: false });
        }, 160);
    };
    const onScroll = () => {
        const y = pageY(), list = ys();
        const userDriven = performance.now() - lastInput < 1200 && !pointerDown;
        if (!moving && userDriven) {
            const first = list[0], last = list[list.length - 1];
            if (y > prevY && prevY < first - 2 && y > st.start + 2 && y < last) go(0);
            else if (y < prevY && prevY > last + 2 && y < st.end - 2 && y > first) go(list.length - 1);
        }
        prevY = y;
        if (!moving) settle();
    };
    const onPointerDown = () => { pointerDown = true; };
    const onPointerUp = () => { if (!pointerDown) return; pointerDown = false; settle(); };

    const opts = { passive: false, capture: true };
    window.addEventListener('wheel', onWheel, opts);
    window.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    window.addEventListener('touchmove', onTouchMove, opts);
    window.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });

    return {
        go,
        destroy() {
            clearTimeout(settleTimer);
            window.removeEventListener('wheel', onWheel, opts);
            window.removeEventListener('touchstart', onTouchStart, { capture: true });
            window.removeEventListener('touchmove', onTouchMove, opts);
            window.removeEventListener('touchend', onTouchEnd, { capture: true });
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointerup', onPointerUp);
        },
    };
}
