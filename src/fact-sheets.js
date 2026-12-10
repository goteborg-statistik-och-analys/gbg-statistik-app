import {normalize} from './core.js';

export const publishedFactSheets=[{
  factSheet:'population-forecast',title:'Göteborgs befolkningsprognos',href:'prognos.html',
  description:'Befolkningsprognos för Göteborg, stadsområden och mellanområden. Välj åldrar och områden.',
  levels:['Kommun','Stadsområde','Mellanområde']
},{
  factSheet:'gothenburg-comparison',title:'Göteborg i jämförelse',href:'goteborg-i-jamforelse.html',
  description:'Jämför Göteborg med Sveriges kommuner inom demografi, hushåll och boende, arbetsmarknad, utbildning, ekonomi och hälsa.',
  levels:['Kommun']
},{
  factSheet:'municipality-comparison',title:'Befolkningsutveckling bland Sveriges kommuner',href:'jamforelse.html',
  description:'Jämför folkmängd, folkökning, åldersstruktur och försörjningskvot. Göteborg i fokus och tiolistor för senaste året.',
  levels:['Kommun']
}];

export function matchingFactSheets(text){
  const query=normalize(text),words=query.split(/[^a-z0-9]+/).filter(word=>word.length>=3);
  const terms={
    'population-forecast':['befolkningsprognos','kommunprognos','prognos','mellanomradesprognos','stadsomradesprognos'],
    'gothenburg-comparison':['trangboddhet','hyresratter'],
    'municipality-comparison':['jamforelse','jamfor','kommunjamforelse','befolkningsutveckling','befolkningstillvaxt','folkökning','forsorjningskvot']
  };
  return publishedFactSheets.filter(sheet=>
    (sheet.factSheet==='gothenburg-comparison' && /\bgoteborg\s+i\s+jamf/.test(query)) ||
    words.some(word=>word.length>=(sheet.factSheet==='population-forecast'?3:4)&&['faktablad',...terms[sheet.factSheet]].map(normalize).some(term=>term.startsWith(word)||word===term+'en'||word===term+'er'))
  );
}

export function filterFactSheets(sheets,{theme='',level=''}={}){
  return sheets.filter(sheet=>(!theme||theme==='Faktablad')&&(!level||sheet.levels.includes(level)));
}
