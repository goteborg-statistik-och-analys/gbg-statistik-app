import assert from 'node:assert/strict';
import {readFile, rename, writeFile} from 'node:fs/promises';

const directory = new URL('../data/goteborg-jamforelse/', import.meta.url);
const read = async file => JSON.parse(await readFile(new URL(file, directory), 'utf8'));
const context = await read('context-90332dca8f43.json');
const householdsOnly = process.argv.includes('--households-only');
const city = '1480';
const year = '2025';
const years = Array.from({length: 10}, (_, index) => String(2016 + index));
const codes = context.ranking.map(row => row.code);
assert.equal(context.year, Number(year));
assert.equal(codes.length, 290);
assert.equal(new Set(codes).size, codes.length);
assert.ok(codes.every(code => /^\d{4}$/.test(code)));

const previous = householdsOnly ? await read('housing.json') : null;
const current = Object.fromEntries(codes.map(code => [code, {...previous?.current[code]}]));
const history = Object.fromEntries(years.map(period => [period, {...previous?.history[period]}]));
const scb = 'https://api.scb.se/OV0104/v1/doris/sv/ssd/START/';
const kolada = 'https://api.kolada.se/v3/data/kpi/';
const stockTable = 'BO/BO0104/BO0104D/BO0104T04';
const householdTable = 'BE/BE0101/BE0101S/HushallT10';
const households = {
  singleHouseholds: ['ENS2', 'ensamstående med eller utan barn'],
  coupleHouseholds: ['SAM2', 'sammanboende med eller utan barn']
};

async function json(url, options) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(45000)});
  if (!response.ok) throw Error(url + ' HTTP ' + response.status);
  return response.json();
}

async function scbQuery(table, regions, periods, selection) {
  const url = scb + table;
  const {variables} = await json(url);
  const filters = {Region: regions, Tid: periods,
    ...Object.fromEntries(Object.entries(selection).map(([key, entries]) => [key, entries.map(([code]) => code)]))};
  for (const [code, values] of Object.entries(filters)) {
    const variable = variables.find(item => item.code === code);
    assert.ok(values.every(value => variable?.values.includes(value)), table + ': ogiltigt urval i ' + code);
    for (const [value, label] of selection[code] ?? []) {
      assert.equal(variable.valueTexts[variable.values.indexOf(value)], label);
    }
  }
  for (const variable of variables) {
    assert.ok(filters[variable.code] || variable.elimination, table + ': total kan inte väljas för ' + variable.code);
  }
  const query = Object.entries(filters).map(([code, values]) => ({code, selection: {filter: 'item', values}}));
  const result = await json(url, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({query, response: {format: 'json-stat2'}})
  });
  return (region, period, type) => {
    const keys = {Region: region, Tid: period, HushallstypG: type};
    let index = 0;
    for (const [axis, id] of result.id.entries()) {
      const {index: categories} = result.dimension[id].category;
      const offset = result.size[axis] === 1 ? 0
        : Array.isArray(categories) ? categories.indexOf(keys[id]) : categories[keys[id]];
      assert.ok(Number.isInteger(offset) && offset >= 0, table + ': saknad kategori i ' + id);
      index = index * result.size[axis] + offset;
    }
    const value = result.value[index];
    assert.ok(Number.isInteger(value) && value >= 0, table + ': ogiltigt antal för ' + region + '/' + period);
    return value;
  };
}

async function householdShares(regions, periods, target) {
  const isCurrent = periods.includes(year);
  const table = householdTable + (isCurrent ? 'CKM' : '');
  const totals = isCurrent
    ? {Barn: [['E90', 'samtliga hushåll']], YngstaB: [['TotSA', 'totalt, samtliga åldrar']]}
    : {};
  const measure = {ContentsCode: [[isCurrent ? '000008AJ' : '0000016X', 'Antal hushåll']]};
  const allHouseholds = ['SAMTLH', 'samtliga hushåll'];
  const types = Object.values(households);
  const count = await scbQuery(table, regions, periods, {
    HushallstypG: isCurrent ? [...types, allHouseholds] : types, ...totals, ...measure
  });
  // The historical table supplies its published total by eliminating household type.
  const total = isCurrent ? count : await scbQuery(table, regions, periods, measure);
  for (const region of regions) for (const period of periods) {
    const householdCount = total(region, period, allHouseholds[0]);
    assert.ok(householdCount > 0, table + ': hushållstotal saknas för ' + region + '/' + period);
    for (const [id, [type]] of Object.entries(households)) {
      target(region, period)[id] = 100 * count(region, period, type) / householdCount;
    }
  }
}

async function stockShares(regions, periods, target) {
  const measure = {ContentsCode: [['BO0104AH', 'Antal']]};
  const [total, small, rental] = await Promise.all([
    scbQuery(stockTable, regions, periods, measure),
    scbQuery(stockTable, regions, periods, {...measure, Hustyp: [['SMÅHUS', 'småhus']]}),
    scbQuery(stockTable, regions, periods, {...measure, Upplatelseform: [['1', 'hyresrätt']]})
  ]);
  for (const region of regions) for (const period of periods) {
    const stock = total(region, period);
    assert.ok(stock > 0);
    Object.assign(target(region, period), {
      smallHouseShare: 100 * small(region, period) / stock,
      rentalShare: 100 * rental(region, period) / stock
    });
  }
}

async function koladaRows(regions, period = '') {
  const url = kolada + 'N07907/municipality/' + regions.join(',') + period;
  const {values, next_page, next_page_url} = await json(url);
  assert.ok(!next_page && !next_page_url, 'Fler sidor i Koladas svar');
  return values;
}

function koladaValue(row) {
  const item = row?.values.find(entry => entry.gender === 'T' && !entry.isdeleted);
  return Number.isFinite(item?.value) ? item.value : null;
}

async function municipalKolada() {
  for (let start = 0; start < codes.length; start += 10) {
    const group = codes.slice(start, start + 10);
    const rows = await koladaRows(group, '/year/' + year);
    for (const code of group) {
      current[code].crowdedHousing = koladaValue(rows.find(row => row.municipality === code && row.period === Number(year)));
    }
  }
}

async function historicalKolada() {
  for (const row of await koladaRows([city])) {
    if (history[row.period]) history[row.period].crowdedHousing = koladaValue(row);
  }
}

const currentRow = code => current[code];
const historicRow = (_, period) => history[period];
const otherHousing = householdsOnly ? [] : [
  stockShares(codes, [year], currentRow),
  stockShares([city], years.slice(0, -1), historicRow),
  municipalKolada(),
  historicalKolada()
];
await Promise.all([
  householdShares(codes, [year], currentRow),
  householdShares([city], years.slice(0, -1), historicRow),
  ...otherHousing
]);
const measures = [...Object.keys(households), 'smallHouseShare', 'rentalShare', 'crowdedHousing'];
assert.equal(history[year].crowdedHousing, current[city].crowdedHousing);
history[year] = {...current[city]};

for (const id of measures) {
  const mayBeMissing = id === 'crowdedHousing';
  const valid = value => Number.isFinite(value) && value >= 0 && value <= 100;
  const values = codes.map(code => current[code][id]);
  assert.ok(values.every(value => valid(value) || (mayBeMissing && value === null)), id);
  assert.ok(new Set(values.filter(valid)).size > 1, id);
  for (const period of years) assert.ok(valid(history[period][id]), id + '/' + period);
  console.log(id + ': ' + values.filter(valid).length + ' av ' + codes.length + ' kommuner.');
}

const ordered = row => Object.fromEntries(measures.map(id => [id, row[id]]));
for (const code of codes) current[code] = ordered(current[code]);
for (const period of years) history[period] = ordered(history[period]);
const next = new URL('housing.next.json', directory);
await writeFile(next, JSON.stringify({current, history}) + '\n');
await rename(next, new URL('housing.json', directory));
console.log('Göteborgs tidsserier 2016–2025 har validerats.');
