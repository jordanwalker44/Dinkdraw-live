const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const exportsForTest = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/league-scheduler.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exportsForTest });
const { buildLeagueOpponentSchedule } = exportsForTest;
const plain = (value) => JSON.parse(JSON.stringify(value));

// Published SQL rotation: first team stays fixed, last moves into position two.
const eight = buildLeagueOpponentSchedule([8, 4, 3, 6, 2, 5, 1, 7]);
assert.deepEqual(plain(eight.filter((m) => m.roundNumber === 1).map((m) => [m.courtNumber, m.teamA, m.teamB])), [[1,1,8],[2,2,7],[3,3,6],[4,4,5]]);
assert.deepEqual(plain(eight.filter((m) => m.roundNumber === 2).map((m) => [m.courtNumber, m.teamA, m.teamB])), [[1,1,7],[2,8,6],[3,2,5],[4,3,4]]);
assert.deepEqual(plain(eight.filter((m) => m.roundNumber === 7).map((m) => [m.courtNumber, m.teamA, m.teamB])), [[1,1,2],[2,3,8],[3,4,7],[4,5,6]]);

for (let players = 4; players <= 32; players += 4) {
  const numbers = Array.from({ length: players / 2 }, (_, i) => i + 1);
  const matches = buildLeagueOpponentSchedule(numbers);
  assert.deepEqual(numbers, Array.from({ length: players / 2 }, (_, i) => i + 1), 'input is preserved');
  assert.equal(matches.length, numbers.length * (numbers.length - 1) / 2);
  const pairings = new Set();
  for (let round = 1; round < numbers.length; round++) {
    const rows = matches.filter((match) => match.roundNumber === round);
    const playing = rows.flatMap((match) => [match.teamA, match.teamB]);
    assert.equal(new Set(playing).size, numbers.length, 'every team plays exactly once per round');
    assert.equal(new Set(rows.map((match) => match.courtNumber)).size, players / 4, 'no court double bookings');
    for (const row of rows) pairings.add([row.teamA, row.teamB].sort((a,b) => a-b).join(':'));
  }
  assert.equal(pairings.size, matches.length, 'every pair of opponents meets once');
}
assert.equal(buildLeagueOpponentSchedule([]).length, 0);
assert.equal(buildLeagueOpponentSchedule([1]).length, 0);
const legacy = buildLeagueOpponentSchedule([1, 2, 3]);
assert.equal(legacy.length, 3);
assert(legacy.every((match) => match.courtNumber === 1 && match.teamA !== 0 && match.teamB !== 0));
console.log('Passed: published rotation fixtures, every league size (4–32 players), complete opponent coverage, round/court conflicts, empty schedules, and legacy byes.');
