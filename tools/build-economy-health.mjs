import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {CFB} from '../vendor/xlsx.mjs';

const directory = new URL('../data/goteborg-jamforelse/', import.meta.url);
const {ranking} = JSON.parse(await readFile(new URL('context-90332dca8f43.json', directory), 'utf8'));
const codes = new Set(ranking.map(row => row.code));
const gothenburg = '1480';
assert.equal(codes.size, 290);
assert.ok(codes.has(gothenburg));

const scb = 'https://api.scb.se/OV0104/v1/doris/sv/ssd/START/';
const assistanceUrl = 'https://sdb.socialstyrelsen.se/export/csv/statistikdatabasen-ekonomiskt%20bistand.zip';
const sicknessUrl = 'https://www.forsakringskassan.se/api/sprstatistikrapportera/public/v1/ohm-ohalsotal/SJPohttal.json';
const historyStart = 2016;

async function fetchData(url, options) {
  const res = await fetch(url, {...options, signal:AbortSignal.timeout(120000)});
  if (!res.ok) throw Error(url + ' HTTP ' + res.status);
  return res;
}

async function scbSeries(path, selections, measures, endingYear = Number) {
  const url = scb + path;
  const {variables} = await (await fetchData(url)).json();
  const time = variables.find(variable => variable.code === 'Tid');
  const last = time.values.at(-1);
  const historyPeriods = time.values.filter(period => endingYear(period) >= historyStart);
  const selected = {...selections};
  for (const [dimension, labels] of Object.entries(selections)) {
    const meta = variables.find(variable => variable.code === dimension);
    selected[dimension] = labels.map(label => {
      const code = meta.values[meta.valueTexts.indexOf(label)];
      assert.ok(code, 'Saknad SCB-kod för ' + label);
      return code;
    });
  }
  async function rows(regions, periods) {
    const filters = {...selected, Region:regions, Tid:periods};
    const query = variables.map(variable => {
      const values = filters[variable.code];
      assert.ok(values?.every(value => variable.values.includes(value)), 'Ogiltigt urval i ' + variable.code);
      return {code:variable.code, selection:{filter:'item', values}};
    });
    const response = await fetchData(url, {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({query,response:{format:'json-stat2'}})});
    const data = await response.json();
    return data.value.map((value, index) => {
      const keys = {};
      for (let i = data.id.length - 1; i >= 0; i--) {
        const id = data.id[i];
        const category = data.dimension[id].category.index;
        const position = index % data.size[i];
        keys[id] = Array.isArray(category) ? category[position] : Object.keys(category).find(key => category[key] === position);
        index = Math.floor(index / data.size[i]);
      }
      const id = measures(keys, selected);
      assert.ok(id && regions.includes(keys.Region) && periods.includes(keys.Tid));
      return {code:keys.Region, year:endingYear(keys.Tid), id, value:value ?? null};
    });
  }
  const [current, history] = await Promise.all([rows([...codes], [last]), rows([gothenburg], historyPeriods)]);
  return {current,history,year:endingYear(last)};
}

async function assistanceSeries(){
  const zip = CFB.read(new Uint8Array(await (await fetchData(assistanceUrl)).arrayBuffer()), {type:'array'});
  const csv = zip.FileIndex.find(entry => entry.name.includes('i % av befolkningen, en decimal'));
  const ageMeta = zip.FileIndex.find(entry => entry.name.endsWith('ldrar.csv'));
  const decoder = new TextDecoder();
  assert.match(decoder.decode(ageMeta.content), /^99;Totalt$/m);
  const [header,...lines] = decoder.decode(csv.content).trimEnd().split(/\r?\n/);
  assert.equal(header, 'Mått;År;Region;Ålder;Värde');
  const observations = [];
  for (const line of lines) {
    const [measure, year, region, age, value] = line.split(';');
    const code = region.padStart(4,'0');
    assert.equal(measure, '8');
    if (age !== '99' || Number(year) < historyStart || !codes.has(code)) continue;
    assert.ok(value === '' || /^\d+(,\d)?$/.test(value), 'Oväntat värde för ekonomiskt bistånd');
    observations.push({code,year:Number(year),id:'socialAssistance',value:value === '' ? null : Number(value.replace(',','.'))});
  }
  return comparisonSeries(observations);
}

function comparisonSeries(observations){
  const year = Math.max(...observations.map(row => row.year));
  return {current:observations.filter(row => row.year === year), history:observations.filter(row => row.code === gothenburg), year};
}

async function sicknessSeries(){
  const response = await fetchData(sicknessUrl);
  const reader = response.body.pipeThrough(new TextDecoderStream());
  const observations = [];
  const readRow = raw => {
    if (!raw.includes('"man":"12"') || !raw.includes('"kon_kod":"ALL"') || !raw.includes('"aldersklass_kod":"ALL"')) return;
    const {dimensions,observations:measures} = JSON.parse(raw.trim().replace(/^\[/,'').replace(/\]$/,''));
    const {ar,kommun_kod:code} = dimensions;
    if (Number(ar) < historyStart || !codes.has(code)) return;
    const {value,rojd} = measures.oht;
    observations.push({code,year:Number(ar),id:'sicknessDays',value:rojd ? null : value ?? null});
  };
  // API:t returnerar en stor JSON-lista. Läs en post i taget och behåll decembervärdena.
  let remainder = '';
  for await (const chunk of reader) {
    const parts = (remainder + chunk).split(/,\s*(?=\{"dimensions":)/);
    remainder = parts.pop();
    for (const raw of parts) readRow(raw);
  }
  readRow(remainder);
  return comparisonSeries(observations);
}

const [income, assistance, life, sickness] = await Promise.all([
  scbSeries('HE/HE0110/HE0110F/TabVX1DispInkN',{
    InkomstTyp:['disponibel inkomst per k.e. inkl. kapitalvinst'],
    ContentsCode:['Medianvärde, tkr','Låg ekonomisk standard, procent']
  }, (keys, selected) => keys.ContentsCode === selected.ContentsCode[0] ? 'medianIncome' : 'lowIncome'),
  assistanceSeries(),
  scbSeries('BE/BE0101/BE0101I/Medellivsl',{
    Kon:['kvinnor','män'], ContentsCode:['Medellivslängd']
  }, (keys, selected) => keys.Kon === selected.Kon[0] ? 'lifeWomen' : 'lifeMen', period => Number(period.slice(-4))),
  sicknessSeries()
]);

const within = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const ranges = {medianIncome:[1,2000],lowIncome:[0,100],socialAssistance:[0,100],lifeWomen:[60,100],lifeMen:[60,100],sicknessDays:[0,366]};
function pack(series, ids){
  const current = Object.fromEntries([...codes].map(code => [code,{}]));
  const history = {};
  for (const {id,code,year,value} of series.flatMap(source => source.current)) {
    assert.ok(codes.has(code) && ids.includes(id) && !(id in current[code]));
    assert.ok(value === null || within(value,...ranges[id]));
    current[code][id] = value;
  }
  for (const {id,code,year,value} of series.flatMap(source => source.history)) {
    assert.equal(code,gothenburg);
    const row = history[year] ??= {};
    assert.ok(!(id in row) && within(value,...ranges[id]));
    row[id] = value;
  }
  for (const id of ids) {
    const years = Object.keys(history).map(Number).filter(year => id in history[year]);
    const last = years.at(-1);
    assert.deepEqual(years, Array.from({length:last-historyStart+1}, (_,i) => historyStart+i));
    assert.ok(last >= 2024);
    const source = series.find(item => item.history.some(row => row.id === id));
    assert.equal(last, source.year);
    assert.equal(current[gothenburg][id],history[last][id]);
    const published = Object.values(current).filter(row => Number.isFinite(row[id])).length;
    assert.ok(Object.values(current).every(row => id in row) && published > codes.size / 2);
    console.log(id,last,published + ' kommuner med publicerat värde');
  }
  return {current,history};
}

const economy = pack([income,assistance],['medianIncome','lowIncome','socialAssistance']);
const health = pack([life,sickness],['lifeWomen','lifeMen','sicknessDays']);
await Promise.all([
  writeFile(new URL('economy.json',directory),JSON.stringify(economy)+'\n'),
  writeFile(new URL('health.json',directory),JSON.stringify(health)+'\n')
]);
