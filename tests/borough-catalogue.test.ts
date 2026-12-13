import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counties, resolveCounty, searchCounties } from '../src/counties.ts';

const expected = [
  ['Barking and Dagenham', 'barking-and-dagenham'], ['Barnet', 'barnet'], ['Bexley', 'bexley'],
  ['Brent', 'brent'], ['Bromley', 'bromley'], ['Camden', 'camden'], ['City of London', 'city-of-london'],
  ['Croydon', 'croydon'], ['Ealing', 'ealing'], ['Enfield', 'enfield'], ['Greenwich', 'greenwich'],
  ['Hackney', 'hackney'], ['Hammersmith and Fulham', 'hammersmith-and-fulham'], ['Haringey', 'haringey'],
  ['Harrow', 'harrow'], ['Havering', 'havering'], ['Hillingdon', 'hillingdon'], ['Hounslow', 'hounslow'],
  ['Islington', 'islington'], ['Kensington and Chelsea', 'kensington-and-chelsea'],
  ['Kingston upon Thames', 'kingston-upon-thames'], ['Lambeth', 'lambeth'], ['Lewisham', 'lewisham'],
  ['Merton', 'merton'], ['Newham', 'newham'], ['Redbridge', 'redbridge'],
  ['Richmond upon Thames', 'richmond-upon-thames'], ['Southwark', 'southwark'], ['Sutton', 'sutton'],
  ['Tower Hamlets', 'tower-hamlets'], ['Waltham Forest', 'waltham-forest'], ['Wandsworth', 'wandsworth'],
  ['Westminster', 'westminster'],
];

test('catalogue has the exact 33 canonical names and slugs in alphabetical order', () => {
  assert.deepEqual(counties.map(({ name, code }) => [name, code]), expected);
});

test('full names, slugs and distinct aliases resolve to their own canonical entry', () => {
  for (const borough of counties) {
    for (const spelling of [borough.name, borough.code, ...borough.aliases]) {
      assert.strictEqual(resolveCounty(spelling), borough, spelling);
      const results = searchCounties(spelling).counties;
      assert.strictEqual(results[0], borough, spelling);
      assert.equal(new Set(results).size, results.length, spelling);
    }
  }
});

test('ordinary spellings, shorter names and formal titles resolve to the same entry', () => {
  for (const [input, code] of [
    [' BÁRKING & DAGENHAM ', 'barking-and-dagenham'], ['Hammersmith&Fulham', 'hammersmith-and-fulham'],
    ['Kensington & Chelsea', 'kensington-and-chelsea'], ['City of Westminster', 'westminster'],
    ['Royal Borough of Greenwich', 'greenwich'], ['The Royal Borough of Kensington & Chelsea', 'kensington-and-chelsea'],
    ['Royal Borough of Kingston upon Thames', 'kingston-upon-thames'], ['Kingston', 'kingston-upon-thames'],
    ['Richmond-upon-Thames', 'richmond-upon-thames'], ['Richmond', 'richmond-upon-thames'],
    ['London Borough of Richmond upon Thames', 'richmond-upon-thames'], ['London Borough of Camden', 'camden'],
    ['Square Mile', 'city-of-london'], ['The City', 'city-of-london'], ['R.B.K.C.', 'kensington-and-chelsea'],
  ]) {
    assert.equal(resolveCounty(input)?.code, code, input);
    assert.equal(searchCounties(input).counties[0]?.code, code, input);
  }
});

test('shared name fragments suggest but are not accepted as complete answers', () => {
  const thames = searchCounties('upon Thames');
  assert.deepEqual(thames.counties.map(({ code }) => code), ['kingston-upon-thames', 'richmond-upon-thames']);
  assert.equal(thames.typoOnly, false);
  for (const input of ['upon Thames', 'Royal Borough', 'London', 'H', 'Barki']) assert.equal(resolveCounty(input), null, input);
});

test('a shared civic title does not crowd the City of London out of autocomplete', () => {
  assert.deepEqual(searchCounties('London').counties.map(({ code }) => code), ['city-of-london']);
  assert.equal(resolveCounty('London Borough of City of London'), null);
});

test('typos suggest the closest full match without becoming accepted answers', () => {
  for (const [input, code] of [
    ['Crodyon', 'croydon'], ['Wandwsroth', 'wandsworth'], ['Kingston upon Thamse', 'kingston-upon-thames'],
    ['City of Westminstre', 'westminster'],
  ]) {
    const result = searchCounties(input);
    assert.equal(result.typoOnly, true, input);
    assert.equal(result.counties[0]?.code, code, input);
    assert.equal(resolveCounty(input), null, input);
  }
});

test('blank, non-string and ineligible fuzzy guesses have no suggestions', () => {
  for (const input of [null, 123, {}, '', ' & ', 'zz', 'XXX5', 'something much too long to be a borough name']) {
    assert.deepEqual(searchCounties(input), { counties: [], typoOnly: false }, String(input));
    assert.equal(resolveCounty(input), null);
  }
});
