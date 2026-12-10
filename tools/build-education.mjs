import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';

const directory = new URL('../data/goteborg-jamforelse/', import.meta.url);
const context = JSON.parse(await readFile(new URL('context-90332dca8f43.json', directory), 'utf8'));
const codes = context.ranking.map(row => row.code);
const gothenburg = '1480';
assert.equal(codes.length, 290);
assert.equal(new Set(codes).size, 290);
assert.ok(codes.includes(gothenburg));

const scbUrl = 'https://api.scb.se/OV0104/v1/doris/sv/ssd/START/UF/UF0506/UF0506B/Utbildning';
const koladaUrl = 'https://api.kolada.se/v3/';
const ages = Array.from({length: 40}, (_, i) => String(25 + i));
const levels = ['1','2','3','4','5','6','7','US'];
const current = Object.fromEntries(codes.map(code => [code, {}]));
const history = {};
const setHistory = (year, values) => Object.assign(history[year] ??= {}, values);

async function json(url, options) {
  const res = await fetch(url, {...options, signal: AbortSignal.timeout(60000)});
  if (!res.ok) throw Error(url + ' HTTP ' + res.status);
  return res.json();
}

const {variables} = await json(scbUrl);
const levelMetadata = variables.find(variable => variable.code === 'UtbildningsNiva');
for (const [level, label] of Object.entries({
  1:'förgymnasial utbildning kortare än 9 år',
  2:'förgymnasial utbildning, 9 (10) år',
  5:'eftergymnasial utbildning, mindre än 3 år',
  6:'eftergymnasial utbildning, 3 år eller mer',
  7:'forskarutbildning',
  US:'uppgift om utbildningsnivå saknas'
})) {
  assert.equal(levelMetadata.valueTexts[levelMetadata.values.indexOf(level)], label);
}
assert.deepEqual(levelMetadata.values.toSorted(), levels.toSorted());
const adultYear = Number(variables.find(variable => variable.code === 'Tid').values.at(-1));
const adultYears = Array.from({length: 10}, (_, i) => String(adultYear - 9 + i));

async function adultShares(regions, years) {
  const selection = {Region:regions, Alder:ages, UtbildningsNiva:levels, Kon:['1','2'], ContentsCode:['UF0506A1'], Tid:years};
  const query = variables.map(variable => {
    const values = selection[variable.code];
    assert.ok(values?.every(value => variable.values.includes(value)), 'Ogiltigt urval i ' + variable.code);
    return {code:variable.code, selection:{filter:'item', values}};
  });
  const data = await json(scbUrl, {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({query,response:{format:'json-stat2'}})});
  function value(keys) {
    let position = 0;
    for (const [i,id] of data.id.entries()) {
      const index = data.dimension[id].category.index;
      const offset = Array.isArray(index) ? index.indexOf(keys[id]) : index[keys[id]];
      assert.ok(Number.isInteger(offset) && offset >= 0);
      position = position * data.size[i] + offset;
    }
    return data.value[position];
  }
  return regions.flatMap(code => years.map(year => {
    const totals = levels.map(level => {
      let total = 0;
      for (const age of ages) for (const sex of selection.Kon) {
        const count = value({Region:code, Alder:age, UtbildningsNiva:level, Kon:sex, ContentsCode:'UF0506A1', Tid:year});
        if (count == null) return null;
        assert.ok(Number.isInteger(count) && count >= 0);
        total += count;
      }
      return total;
    });
    const [belowNine, nine, , , shortPost, longPost, research] = totals;
    const population = totals.includes(null) ? null : totals.reduce((sum, count) => sum + count, 0);
    return {code,year,values:{
      postsecondary:population ? 100 * (shortPost + longPost + research) / population : null,
      presecondary:population ? 100 * (belowNine + nine) / population : null
    }};
  }));
}

for (let i = 0; i < codes.length; i += 145) {
  for (const {code,values} of await adultShares(codes.slice(i, i + 145), [String(adultYear)])) {
    Object.assign(current[code], values);
  }
}
for (const {year,values} of await adultShares([gothenburg], adultYears)) setHistory(year, values);

const schoolMeasures = [
  {kpi:'N15428', id:'vocationalEligibility', title:'Elever i åk 9 som är behöriga till yrkesprogram, hemkommun, andel (%)', firstYear:2016},
  {kpi:'N17461', id:'graduationFourYears', title:'Gymnasieelever med examen inom 4 år, hemkommun, andel (%)', firstYear:2021}
];
async function schoolRows(path) {
  const {values,next_page,next_page_url} = await json(koladaUrl + path);
  assert.ok(!next_page && !next_page_url, 'Ofullständigt svar från Kolada');
  return values;
}
function schoolValue(row) {
  const values = row?.values.filter(entry => entry.gender === 'T' && !entry.isdeleted) ?? [];
  assert.ok(values.length <= 1, 'Dubbelt totalvärde');
  return values[0]?.value ?? null;
}

const latest = {postsecondary:adultYear, presecondary:adultYear};
for (const {kpi,id,title,firstYear} of schoolMeasures) {
  const [metadata] = await schoolRows('kpi/' + kpi);
  assert.equal(metadata.title, title);
  const path = 'data/kpi/' + kpi + '/municipality/';
  const city = await schoolRows(path + gothenburg + '?gender=T');
  const lastYear = Math.max(...city.filter(row => Number.isFinite(schoolValue(row))).map(row => row.period));
  assert.ok(Number.isInteger(lastYear) && lastYear > firstYear);
  latest[id] = lastYear;
  for (let year = firstYear; year <= lastYear; year++) {
    const value = schoolValue(city.find(row => row.period === year));
    assert.ok(Number.isFinite(value), 'Lucka i Göteborgs historik för ' + kpi);
    setHistory(year, {[id]:value});
  }
  for (let i = 0; i < codes.length; i += 25) {
    const group = codes.slice(i, i + 25);
    const rows = await schoolRows(path + group.join(',') + '/year/' + lastYear + '?gender=T');
    assert.ok(rows.every(row => row.kpi === kpi && row.period === lastYear && group.includes(row.municipality)));
    assert.equal(new Set(rows.map(row => row.municipality)).size, rows.length);
    const byCode = new Map(rows.map(row => [row.municipality, schoolValue(row)]));
    for (const code of group) current[code][id] = byCode.get(code) ?? null;
  }
}

const isShare = value => Number.isFinite(value) && value >= 0 && value <= 100;
for (const [id,year] of Object.entries(latest)) {
  assert.ok(isShare(current[gothenburg][id]));
  assert.equal(current[gothenburg][id], history[year][id]);
  const values = Object.values(current).map(row => row[id]);
  assert.ok(values.every(value => value === null || isShare(value)));
  assert.ok(values.filter(isShare).length > codes.length / 2);
  assert.ok(Object.values(history).every(row => !(id in row) || isShare(row[id])));
  console.log(id, year, values.filter(isShare).length + ' kommuner med publicerat värde');
}
await writeFile(new URL('education.json', directory), JSON.stringify({current, history}) + '\n');
