// Party tournament, loser forfeits and distraction jokes. Pure logic and content.
// Nothing here is sent anywhere. While a party runs, its names and scores are mirrored to
// this device's storage (see savePartySnapshot) so a reload mid-party can pick up where it
// left off; they are deleted when the party ends and ignored after PARTY_KEEP_MS.

import { PARTY_POINT_MODES } from './pointGames.mjs';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_NAME = 12;

// One name per line or comma. Trimmed, de-duplicated, capped at eight players.
export function parseNames(text) {
    if (typeof text !== 'string') return [];
    const seen = new Set(), names = [];
    for (const raw of text.split(/[\n,]+/)) {
        const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        names.push(name);
        if (names.length === MAX_PLAYERS) break;
    }
    return names;
}

export const PARTY_GAMES = ['BALLOON', 'CLASSIC', 'DISTRACT', 'RUSH', ...PARTY_POINT_MODES];

// Everyone takes a solo turn; the top two meet in a head-to-head final.
// game: what each turn plays. Balloon Pop (popped count), CLASSIC (longest stare),
// DISTRACT (longest stare while the table reads jokes), RUSH (tiny games won) or a game scored in points.
export function createParty(names, { game = 'BALLOON' } = {}, restored = null) {
    if (!Array.isArray(names) || names.length < MIN_PLAYERS) throw new Error(`Add at least ${MIN_PLAYERS} players.`);
    if (names.length > MAX_PLAYERS) throw new Error(`Up to ${MAX_PLAYERS} players.`);
    const turns = names.map((name, order) => ({ name, order, score: restored ? restored.scores[order] : null }));
    let index = restored ? restored.index : 0, champion = restored ? restored.champion : null, final = restored ? restored.final : null;
    const standings = () => turns.filter(t => t.score !== null)
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map(({ name, score }) => ({ name, score }));
    const gameId = PARTY_GAMES.includes(game) ? game : 'BALLOON';
    return {
        game: gameId,
        players: [...names],
        current: () => (index < turns.length ? turns[index].name : null),
        turnNumber: () => Math.min(index + 1, turns.length),
        record(score) {
            if (index >= turns.length) throw new Error('All turns are done.');
            turns[index].score = Number.isFinite(score) && score > 0 ? Math.round(score * 100) / 100 : 0;
            index++;
        },
        turnsDone: () => index >= turns.length,
        standings,
        finalists() {
            const top = standings();
            return top.length >= 2 ? [top[0].name, top[1].name] : null;
        },
        // Winner of the final is champion; a tie or lost face can be replayed or skipped.
        recordFinal(winnerName) {
            final = winnerName || null;
            if (winnerName) champion = winnerName;
            return champion;
        },
        skipFinal() { champion = standings()[0]?.name ?? null; return champion; },
        champion: () => champion,
        finalPlayed: () => final !== null,
        lastPlace: () => { const list = standings(); return list[list.length - 1]?.name ?? null; },
        // Plain data, enough to rebuild this party after a reload (restoreParty).
        snapshot() {
            return { v: 1, game: gameId, players: [...names], scores: turns.map(t => t.score), index, champion, final };
        },
    };
}

// Rebuilds a party from snapshot(); anything that doesn't add up gives null, never a throw.
export function restoreParty(data) {
    try {
        if (!data || data.v !== 1 || !Array.isArray(data.players)) return null;
        const players = data.players;
        if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) return null;
        if (players.some(n => typeof n !== 'string' || !n.trim() || n.length > MAX_NAME)) return null;
        if (!Array.isArray(data.scores) || data.scores.length !== players.length) return null;
        const index = data.index;
        if (!Number.isInteger(index) || index < 0 || index > players.length) return null;
        // Turns before the current one have a score; the rest don't yet.
        const scores = data.scores.map((score, i) => (i < index ? (Number.isFinite(score) && score >= 0 ? score : null) : null));
        if (scores.slice(0, index).some(score => score === null)) return null;
        const known = name => (typeof name === 'string' && players.includes(name) ? name : null);
        return createParty(players, { game: data.game }, { scores, index, champion: known(data.champion), final: known(data.final) });
    } catch { return null; }
}

export const PARTY_KEY = 'blink_party';
export const PARTY_KEEP_MS = 12 * 60 * 60 * 1000;
export function savePartySnapshot(storage, party, now = Date.now()) {
    try { storage?.setItem(PARTY_KEY, JSON.stringify({ savedAt: now, party: party.snapshot() })); return true; } catch { return false; }
}
export function clearPartySnapshot(storage) {
    try { storage?.removeItem(PARTY_KEY); } catch { /* storage unavailable */ }
}
// A saved party from the last few hours, or null (an old or broken one is deleted).
export function loadPartySnapshot(storage, now = Date.now()) {
    let saved = null;
    try { saved = JSON.parse(storage?.getItem(PARTY_KEY) || 'null'); } catch { saved = null; }
    if (!saved) return null;
    const fresh = Number.isFinite(saved.savedAt) && now - saved.savedAt >= 0 && now - saved.savedAt <= PARTY_KEEP_MS;
    const party = fresh ? restoreParty(saved.party) : null;
    if (!party) clearPartySnapshot(storage);
    return party;
}

// Shuffled deck that never repeats until every card has been seen.
export function createDeck(cards, random = Math.random) {
    let pile = [];
    let last = null;
    return {
        next() {
            if (!pile.length) {
                pile = [...cards];
                for (let i = pile.length - 1; i > 0; i--) {
                    const j = Math.floor(random() * (i + 1));
                    [pile[i], pile[j]] = [pile[j], pile[i]];
                }
                if (pile.length > 1 && pile[pile.length - 1] === last) pile.unshift(pile.pop());
            }
            last = pile.pop();
            return last;
        },
    };
}

// Kind, quick dares that work at a table, a party or in a line. No food or drink dares.
const DARES = {
    ANY: [
        'Do your best slow-motion replay of that blink.',
        'Give every player a sincere compliment.',
        'Talk like a pirate until the next round.',
        'Do your best impression of the winner.',
        'Strike a dramatic pose for 5 seconds.',
        'Sing the chorus of a song the winner picks.',
        'Tell your best joke. Groans count.',
        'Narrate the next round like a sports announcer.',
        'Do a victory dance for the winner.',
        'Speak only in questions until the next round.',
    ],
    THANKSGIVING: [
        'Do your best turkey gobble.',
        'Say what you are thankful for in a robot voice.',
        'Name three Thanksgiving foods in your best movie-trailer voice.',
        'Waddle like a turkey to the nearest wall and back.',
    ],
    CHRISTMAS: [
        'Sing one line of a holiday song.',
        'Do your best reindeer impression.',
        'Give a 10-second speech as Santa.',
        'Jingle like a bell until someone laughs.',
    ],
    NEWYEAR: [
        'Do the countdown from 10 in your best announcer voice.',
        'Make a New Year resolution for the winner. They have to like it.',
        'Do your best firework, with sound effects.',
        'Say goodbye to the old year like the end of a sad movie.',
    ],
    VALENTINE: [
        'Say something kind about every player, in a movie-trailer voice.',
        'Make a heart with your hands and hold it until the next round.',
        'Read out a love letter to your favorite snack. Make it up.',
        'Be Cupid: fire three invisible arrows, with sound effects.',
    ],
    PARTY: [
        'Dance for 10 seconds, no music needed.',
        'Lead the group in a cheer for the winner.',
        'Do your best theme-park character voice.',
        'Give the winner a royal bow.',
    ],
};
export function forfeitCards(skinId = 'CLASSIC') {
    return [...(DARES[skinId] || []), ...DARES.ANY];
}

// Distraction round: puns and prompts shown while you try not to blink.
const JOKES = {
    ANY: [
        'Why did the scarecrow win an award? He was outstanding in his field.',
        'I only know 25 letters of the alphabet. I don\'t know y.',
        'What do you call a fake noodle? An impasta.',
        'Why don\'t eggs tell jokes? They\'d crack each other up.',
        'What do you call a sleeping dinosaur? A dino-snore.',
        'Why did the bicycle fall over? It was two tired.',
        'What has hands but can\'t clap? A clock.',
        'Don\'t think about blinking. Don\'t think about it at all.',
        'Your eyes feel a little dry, don\'t they?',
        'Someone behind you is making a funny face.',
        'How do you make a tissue dance? Put a little boogie in it.',
        'What do you call cheese that isn\'t yours? Nacho cheese.',
        'Why can\'t you trust stairs? They\'re always up to something.',
        'Wink. Wink. Just kidding, don\'t.',
        'What do you call a bear with no teeth? A gummy bear.',
        'Why was the math book sad? It had too many problems.',
        'What do you call a fish with no eyes? A fsh.',
        'Why did the cookie go to the doctor? It felt crumbly.',
        'What kind of shoes do ninjas wear? Sneakers.',
        'What do you get from a pampered cow? Spoiled milk.',
        'Why can\'t your nose be 12 inches long? Then it would be a foot.',
        'What did one wall say to the other? Meet you at the corner.',
        'Why did the banana see a doctor? It wasn\'t peeling well.',
        'What do you call a dog magician? A labracadabrador.',
        'How does the ocean say hi? It waves.',
        'What do you call a pig who knows karate? A pork chop.',
        'Why did the golfer bring extra socks? In case of a hole in one.',
        'What is a cat\'s favorite color? Purr-ple.',
        'Why do bees have sticky hair? They use honeycombs.',
        'What did the left eye say to the right eye? Something between us smells.',
        'Which side of a duck has the most feathers? The outside.',
        'What do you call a snowman in July? A puddle.',
        'Why was the broom late? It over-swept.',
        'What do you call an alligator in a vest? An investigator.',
        'How do you catch a squirrel? Climb a tree and act like a nut.',
        'What did the zero say to the eight? Nice belt.',
        'Why did the picture go to jail? It was framed.',
        'What do lawyers wear to court? Lawsuits.',
        'Where do sheep get a haircut? The baa-baa shop.',
        'What do you call a sleepy bull? A bulldozer.',
        'Why don\'t oysters share? They\'re shellfish.',
        'What gets wetter the more it dries? A towel.',
        'I would tell you a pizza joke, but it\'s too cheesy.',
        'What do clouds wear under their shorts? Thunderpants.',
        'Quick, what color are your own eyes? No looking.',
        'Right now your eyelids are thinking about it.',
        'Whoever is holding the phone: do not make a silly face.',
        'Is that something in your eye? Nope. Keep going.',
        'Everyone at the table has to stare back. No smiling.',
        'Imagine a tiny penguin in a tie walking past.',
        'What do you call two birds in love? Tweet-hearts.',
        'Why did the kid bring a ladder to school? To go to high school.',
        'What do you call a rabbit that tells jokes? A funny bunny.',
        'What has a face but can\'t blink? A clock. Be the clock.',
        'What is brown and sticky? A stick.',
        'Someone, please sneeze as loudly as you can.',
        'What do you call a very small valentine? A valen-tiny.',
        'Think of the funniest thing that happened this week. Now don\'t laugh.',
        'Why did the tomato blush? It saw the salad dressing.',
    ],
    THANKSGIVING: [
        'Why did the turkey join the band? It had the drumsticks.',
        'What sound does a turkey\'s phone make? Wing wing.',
        'Why did the cranberries turn red? They saw the turkey dressing.',
        'What did the turkey say to the computer? Google google google.',
    ],
    CHRISTMAS: [
        'What do snowmen eat for breakfast? Frosted flakes.',
        'Why is Santa so good at karate? He has a black belt.',
        'What do elves learn in school? The elf-abet.',
        'What do you call a broke Santa? Saint Nickel-less.',
    ],
    NEWYEAR: [
        'What is a New Year resolution? Something that goes in one year and out the other.',
        'Why should you stand on your left foot at midnight? To start the year on the right foot.',
        'What do snowmen like to do on New Year\'s Eve? Chill out.',
        'I was going to quit all my bad habits, but nobody likes a quitter.',
        'What did the calendar say at midnight? My days are numbered.',
        'Blink and you\'ll miss the whole year.',
    ],
    VALENTINE: [
        'What did one volcano say to the other? I lava you.',
        'What did the stamp say to the envelope? I\'m stuck on you.',
        'Why did the skeleton break up? His heart wasn\'t in it.',
        'What do you call two birds holding hands? A tweet couple.',
    ],
    PARTY: [
        'Why did the balloon go to the party? It was invited to pop in.',
        'What do you call a line that never moves? A very patient line.',
        'Why don\'t skeletons ride roller coasters? No guts.',
        'Why did the ghost skip the party? It had no body to go with.',
    ],
};
export function jokeCards(skinId = 'CLASSIC') {
    return [...(JOKES[skinId] || []), ...JOKES.ANY];
}
