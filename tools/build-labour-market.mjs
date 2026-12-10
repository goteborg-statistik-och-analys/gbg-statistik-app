import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';

const directory = 'data/goteborg-jamforelse';
const context = JSON.parse(await readFile(directory + '/context-90332dca8f43.json', 'utf8'));
const codes = context.ranking.map(row => row.code);
const years = ['2020','2021','2022','2023','2024','2025'];
const current = Object.fromEntries(codes.map(code => [code, {}]));
const history = {};
const base = 'https://api.scb.se/OV0104/v1/doris/sv/ssd/START/AM/AM0210/';

async function json(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw Error(url + ' HTTP ' + res.status);
  return res.json();
}

async function scb(table, measures, filters) {
  const url = base + table;
  const {variables} = await json(url);
  const selection = {...filters, Kon:['1+2'], Tid:years};
  const query = variables.map(v => {
    let values = selection[v.code];
    if (['Region','Kommun'].includes(v.code)) values = codes;
    if (v.code === 'ContentsCode') values = measures.map(label => v.values[v.valueTexts.indexOf(label)]);
    assert.ok(values?.every(value => v.values.includes(value)), 'Ogiltigt urval i ' + v.code);
    return {code:v.code, selection:{filter:'item', values}};
  });
  const result = await json(url, {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({query,response:{format:'json-stat2'}})});
  return (code, year, measure) => {
    let index = 0;
    for (const [i,id] of result.id.entries()) {
      const cat = result.dimension[id].category;
      let key = query.find(q => q.code === id).selection.values[0];
      if (['Region','Kommun'].includes(id)) key = code;
      if (id === 'Tid') key = year;
      if (id === 'ContentsCode') key = Object.keys(cat.label).find(k => cat.label[k] === measure);
      const offset = Array.isArray(cat.index) ? cat.index.indexOf(key) : cat.index[key];
      assert.ok(Number.isInteger(offset) && offset >= 0);
      index = index * result.size[i] + offset;
    }
    const value = result.value[index];
    assert.ok(Number.isFinite(value), 'Saknat BAS-värde');
    return value;
  };
}

const residents = {Alder:['20-64'], Fodelseregion:['tot']};
const total = 'antal totalt';
const status = await scb('AM0210D/ArRegArbStatus', ['sysselsättningsgrad','arbetslöshet',total], residents);
const anchored = await scb('AM0210D/ArRegArbStatFAT12', [total], {...residents,FAT12m:['3']});
const inbound = 'bostad utanför kommunen men arbetsställe i kommunen';
const outbound = 'bostad i kommunen men arbetsställe utanför kommunen';
const local = 'bostad och arbetsställe i kommunen';
const commute = await scb('AM0210F/ArRegPend1', [inbound,outbound,local], {});
for (const year of years) {
  for (const code of year === years.at(-1) ? codes : ['1480']) {
    const incoming = commute(code,year,inbound), outgoing = commute(code,year,outbound);
    const inside = commute(code,year,local);
    const values = {
      employment:status(code,year,'sysselsättningsgrad'), unemployment:status(code,year,'arbetslöshet'),
      anchored:100 * anchored(code,year,total) / status(code,year,total),
      inbound:100 * incoming / (inside + incoming), outbound:100 * outgoing / (inside + outgoing)
    };
    if (year === years.at(-1)) Object.assign(current[code],values);
    if (code === '1480') history[year] = values;
  }
}

const youth = {N02797:'youth16', N02798:'youth25'};
const api = 'https://api.kolada.se/v3/data/kpi/N02797,N02798/municipality/';
async function youthRows(group, period) {
  const data = await json(api + group.join(',') + period + '?gender=T');
  assert.ok(!data.next_page && !data.next_page_url);
  return data.values;
}
function youthValue(row) {
  const value = row?.values.find(entry => entry.gender === 'T' && !entry.isdeleted)?.value;
  return Number.isFinite(value) ? value : null;
}
for (let i=0; i<codes.length; i+=10) {
  const group=codes.slice(i,i+10);
  const rows=await youthRows(group,'/year/2024');
  for (const code of group) for (const [kpi,id] of Object.entries(youth)) {
    current[code][id]=youthValue(rows.find(row=>row.municipality===code && row.kpi===kpi && row.period===2024));
  }
}
for (const row of await youthRows(['1480'],'')) {
  if (row.period<2016 || row.period>2024) continue;
  (history[row.period] ??= {})[youth[row.kpi]]=youthValue(row);
}
assert.equal(new Set(codes).size,290);
for (const id of Object.keys(current['1480'])) {
  const last=id.startsWith('youth') ? 2024 : 2025;
  assert.equal(current['1480'][id], history[last][id]);
  const values=Object.values(current).map(row=>row[id]);
  assert.ok(values.filter(Number.isFinite).length>145 && values.every(v=>v===null || (Number.isFinite(v) && v>=0 && v<=100)));
  for(let y=id.startsWith('youth') ? 2016 : 2020; y<=last; y++) assert.ok(Number.isFinite(history[y][id]));
}
await writeFile(directory+'/labour-market.json',JSON.stringify({current,history})+'\n');
console.log('Validerat 290 kommuner, sju serier och Göteborgs historik.');
