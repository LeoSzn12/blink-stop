// A rolling record of per-frame eye and mouth numbers, for tuning the laugh guard on a real
// phone: record about ten real laughs and ten real blinks, then save the CSV. Kept in memory,
// only turned on by #debug in the address, and only saved when the Save button is tapped.

export function wantsDebugTrace(location) {
    return /(^|[#&?])debug(\b|$)/.test(`${location?.hash || ''}${location?.search || ''}`);
}

const COLUMNS = ['t', 'state', 'left', 'right', 'minEar', 'maxEar', 'mouth', 'smile', 'laughing', 'fastClose', 'blinking', 'line'];
const num = v => (Number.isFinite(v) ? Number(v.toFixed(4)) : '');

export function createDebugTrace(limit = 9000) {
    let rows = [];
    return {
        get size() { return rows.length; },
        push(now, state, eye, line) {
            rows.push([Math.round(now), state, num(eye?.left), num(eye?.right), num(eye?.minEar), num(eye?.maxEar),
                num(eye?.mouth), num(eye?.smile), eye?.laughing ? 1 : 0, eye?.fastClose ? 1 : 0, eye?.blinking ? 1 : 0, num(line)]);
            if (rows.length > limit) rows = rows.slice(-limit);
        },
        csv() { return [COLUMNS.join(','), ...rows.map(row => row.join(','))].join('\n'); },
        clear() { rows = []; },
    };
}
