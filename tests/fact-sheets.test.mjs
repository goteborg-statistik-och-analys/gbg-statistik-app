import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchingFactSheets,filterFactSheets,publishedFactSheets} from '../src/fact-sheets.js';
import {suggestedFactSheets} from '../src/table-suggestions.js';

test('Forecast searches offer the published fact sheet with a working destination',()=>{
  for(const query of ['befolkningsprognos','kommunprognos','prognos','mellanområdesprognos','stadsområdesprognos','BEFOLKNINGSPROGNOS','prognoser','Visa kommunprognosen','mellanområdesprog']){
    const sheets=suggestedFactSheets(query);
    assert.equal(sheets[0].href,'prognos.html',query);
    assert.equal(sheets.filter(sheet=>sheet.href).length,1,query);
  }
  for(const query of ['','inkomst','program','väderprognos'])assert.deepEqual(matchingFactSheets(query),[],query);
});

test('Published fact sheets respect theme and geographic filters',()=>{
  for(const level of ['','Kommun','Stadsområde','Mellanområde'])assert.equal(filterFactSheets(publishedFactSheets,{theme:'Faktablad',level,readyOnly:true}).length,['','Kommun'].includes(level)?3:1);
  assert.equal(filterFactSheets(publishedFactSheets).length,3);
  assert.deepEqual(filterFactSheets(publishedFactSheets,{level:'Primärområde'}),[]);
  assert.deepEqual(filterFactSheets(publishedFactSheets,{theme:'Inkomst'}),[]);
});

test('Comparison searches and the fact sheet theme expose both comparison pages',()=>{
  for(const query of ['Befolkningsutveckling bland Sveriges kommuner','Göteborg i jämförelse','jämför kommuner','befolkningstillväxt','folkökning','försörjningskvot'])assert.ok(matchingFactSheets(query).some(sheet=>sheet.href==='jamforelse.html'),query);
  assert.equal(matchingFactSheets('Göteborg i jämförelse')[0].href,'goteborg-i-jamforelse.html');
  assert.equal(publishedFactSheets.find(sheet=>sheet.href==='jamforelse.html').title,'Befolkningsutveckling bland Sveriges kommuner');
  assert.equal(matchingFactSheets('Faktablad').length,3);
});
