// Asks the questions in cases.txt and checks each answer.
//   node ask.js                   every case
//   node ask.js site              only cases expecting that: site, general or chat
//   node ask.js "question" ...    just prints the answers to these
// Talks to ChatHallulu's server directly: API (default http://localhost:8787, from `npx wrangler dev`
// in api/), or the deployed one, e.g. API=https://chathallulu.<you>.workers.dev node ask.js.
// Each answer uses some of the day's free allowance: a full run is about a third of it.
const fs = require('fs');
const path = require('path');

// cases.txt, one case per line: expect | question | checks. Returns [{ expect, q, has: [...], not: [...] }].
const cases = () => fs.readFileSync(path.join(__dirname, 'cases.txt'), 'utf8').split('\n')
    .filter(l => l.trim() && !l.startsWith('#'))
    .map(l => {
        const [expect, q, checks = ''] = l.split('|').map(s => s.trim());
        const list = checks.split(';').map(s => s.trim()).filter(Boolean);
        return { expect, q, has: list.filter(c => !c.startsWith('!')), not: list.filter(c => c.startsWith('!')).map(c => c.slice(1)) };
    });

const API = process.env.API || 'http://localhost:8787';
const ORIGIN = process.env.ORIGIN || 'http://localhost:4000';
const args = process.argv.slice(2);
const all = cases();
const kinds = ['site', 'general', 'chat'];
const todo = !args.length ? all
    : args.length === 1 && kinds.includes(args[0]) ? all.filter(c => c.expect === args[0])
    : args.map(q => ({ q, has: [], not: [], adhoc: true }));

const wait = ms => new Promise(r => setTimeout(r, ms));

async function ask(q) {
    for (;;) {
        const r = await fetch(API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
            body: JSON.stringify({ q, history: [] }),
        });
        const lines = (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l));
        const error = lines.find(l => l.error);
        // The server allows 10 questions a minute from one address.
        if (r.status === 429 && /minute/.test(error?.error)) { await wait(15000); continue; }
        if (error) return { error: error.error };
        const end = lines.find(l => l.sources) || { sources: [], general: false };
        return { text: lines.map(l => l.text || '').join(''), sources: end.sources, general: end.general };
    }
}

(async () => {
    let failed = 0;
    for (const c of todo) {
        const t = Date.now();
        const a = await ask(c.q);
        const answer = (a.text || '').replace(/\s*\[general\]/gi, '').trim();
        const low = answer.toLowerCase();
        const problems = a.error ? [`error: ${a.error}`] : [
            ...c.has.filter(w => !low.includes(w.toLowerCase())).map(w => `missing "${w}"`),
            ...c.not.filter(w => low.includes(w.toLowerCase())).map(w => `contains "${w}"`),
            ...(c.expect === 'site' && !a.sources.length ? ['cites nothing'] : []),
            ...(c.expect === 'general' && !a.general ? ['no label'] : []),
            ...(c.expect === 'chat' && (a.general || a.sources.length) ? [a.general ? 'labeled' : 'cites the site'] : []),
        ];
        if (problems.length) failed++;
        const mark = c.adhoc ? '===' : problems.length ? 'CHECK' : 'ok';
        const meta = a.error ? '' : [a.sources.length ? 'sources: ' + a.sources.map(s => `[${s.n}] ${s.title}`).join(', ') : '',
            a.general ? 'labeled general' : ''].filter(Boolean).join('; ');
        console.log(`${mark} ${c.q} (${((Date.now() - t) / 1000).toFixed(1)}s)${problems.length ? '  ' + problems.join(', ') : ''}\n${answer}${meta ? '\n  (' + meta + ')' : ''}\n`);
    }
    if (!todo[0]?.adhoc) console.log(`${todo.length - failed} of ${todo.length} answers passed their checks.`);
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
