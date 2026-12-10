import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const stages = ['triage', 'inspection', 'decision'];
export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message) => { throw new AppError(400, message); };
export function textField(value, name, required = true) {
  if (typeof value !== 'string' || value.length > 3000 || (required && !value.trim())) fail(`${name}: சரியான விவரத்தை உள்ளிடவும் (அதிகபட்சம் 3000 எழுத்துகள்).`);
  return value.trim();
}
function enumField(value, values) {
  if (!values.includes(value)) fail('செல்லுபடியாகும் விருப்பத்தைத் தேர்ந்தெடுக்கவும்.');
  return value;
}
export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS complaints (id TEXT PRIMARY KEY, body TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, complaint_id TEXT NOT NULL REFERENCES complaints(id), at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL);
  `);
  const event = (id, actor, action, details, at = new Date().toISOString()) => db.prepare('INSERT INTO events (complaint_id,at,actor,action,details) VALUES (?,?,?,?,?)').run(id, at, actor, action, JSON.stringify(details));
  const get = (id) => {
    const row = db.prepare('SELECT * FROM complaints WHERE id=?').get(id);
    if (!row) throw new AppError(404, 'புகார் கிடைக்கவில்லை.');
    return { ...JSON.parse(row.body), version: row.version };
  };
  const list = () => db.prepare('SELECT * FROM complaints').all().map(r => ({ ...JSON.parse(r.body), version:r.version }));
  const history = id => { get(id); return db.prepare('SELECT * FROM events WHERE complaint_id=? ORDER BY id DESC').all(id).map(r=>({...r, details:JSON.parse(r.details)})); };
  function mutate(id, input, actor) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const c = get(id);
      if (input.version !== c.version) throw new AppError(409, 'இந்தப் புகார் மாற்றப்பட்டுள்ளது. புதுப்பித்து மீண்டும் முயலவும்.');
      if (c.status !== 'open') fail('முடிவெடுக்கப்பட்ட புகாரை மாற்ற இயலாது.');
      const action = enumField(input.action, ['save', 'advance', 'approve', 'reject', 'return']);
      const note = textField(input.note, 'குறிப்பு');
      const before = c.stage;
      const record = { note };
      if (c.stage === 'triage') {
        record.priority = enumField(input.priority, ['high','normal']);
        record.team = textField(input.team, 'பொறுப்புக் குழு');
      }
      if (c.stage === 'inspection') record.result = enumField(input.result, ['repaired', 'unresolved', 'not_found']);
      if (action === 'advance' && c.stage === 'decision') fail('அதிகாரி முடிவைத் தேர்ந்தெடுக்கவும்.');
      if (['approve','reject','return'].includes(action) && c.stage !== 'decision') fail('மூன்று நிலைகளையும் முடிக்கவும்.');
      if (action === 'approve' && c.records.inspection?.result !== 'repaired') fail('சீரமைப்பு உறுதிசெய்யப்பட்ட பின்னரே நிறைவு ஒப்புதல் வழங்கலாம்.');
      c.records[c.stage] = record;
      if (c.stage === 'triage') c.priority = record.priority;
      if (action === 'advance') c.stage = stages[stages.indexOf(c.stage) + 1];
      if (action === 'approve') c.status = 'approved';
      if (action === 'reject') c.status = 'rejected';
      if (action === 'return') {
        c.stage = 'inspection';
        c.returnReason = note;
        delete c.records.inspection;
        delete c.records.decision;
      }
      if (action !== 'return') delete c.returnReason;
      c.updatedAt = new Date().toISOString();
      const version = c.version + 1;
      delete c.version;
      db.prepare('UPDATE complaints SET body=?,version=? WHERE id=?').run(JSON.stringify(c),version,id);
      event(id, actor, action, { from: before, to: c.stage, status:c.status, ...record });
      db.exec('COMMIT');
      return { ...c, version };
    } catch(e) { db.exec('ROLLBACK'); throw e; }
  }
  function create(input, actor) {
    const title = textField(input.title, 'புகார்');
    const location = textField(input.location, 'இடம்');
    const description = textField(input.description, 'விவரம்');
    if (!Number.isInteger(input.ward) || input.ward < 1 || input.ward > 200) fail('வார்டு எண் 1 முதல் 200 வரை இருக்க வேண்டும்.');
    const id = 'SL-' + crypto.randomUUID().slice(0,8).toUpperCase();
    const c = {id,title,location,description,ward:input.ward,pole:textField(input.pole || 'தெரியவில்லை','கம்பம்'),priority:'normal',stage:'triage',status:'open',records:{},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    db.exec('BEGIN IMMEDIATE');
    try { db.prepare('INSERT INTO complaints (id,body) VALUES (?,?)').run(id,JSON.stringify(c)); event(id,actor,'created',{note:description}); db.exec('COMMIT'); } catch(e) { db.exec('ROLLBACK'); throw e; }
    return get(id);
  }
  function seed() {
    if (list().length) return;
    const items = [
      ['SL-1042','பள்ளி அருகே விளக்கு எரியவில்லை','மாதிரி பள்ளித் தெரு, சென்னை',109,'DEMO-109-014','high','triage',52,'பள்ளி வாசல் அருகே இரண்டு விளக்குகள் நேற்று முதல் எரியவில்லை. இரவில் பாதை இருட்டாக உள்ளது.'],
      ['SL-1041','தெருவிளக்கு விட்டு விட்டு எரிகிறது','மாதிரி பூங்கா சாலை, சென்னை',109,'DEMO-109-026','normal','inspection',30,'விளக்கு சில நிமிடங்களுக்கு ஒருமுறை அணைந்து மீண்டும் எரிகிறது.'],
      ['SL-1040','சீரமைப்பு உறுதி தேவை','மாதிரி சந்தைத் தெரு, சென்னை',110,'DEMO-110-008','normal','decision',22,'பழுதடைந்த விளக்கின் சீரமைப்பை உறுதிசெய்ய வேண்டும்.'],
      ['SL-1039','மூன்று விளக்குகள் எரியவில்லை','மாதிரி பேருந்து நிறுத்தச் சாலை, சென்னை',110,'DEMO-110-021','high','inspection',46,'பேருந்து நிறுத்தம் அருகே தொடர்ந்து மூன்று விளக்குகள் எரியவில்லை.'],
      ['SL-1038','விளக்கின் வெளிச்சம் குறைவு','மாதிரி குடியிருப்புத் தெரு, சென்னை',111,'DEMO-111-010','normal','triage',6,'விளக்கின் வெளிச்சம் குறைவாக உள்ளது. கம்ப எண் சரிபார்க்கப்பட வேண்டும்.'],
      ['SL-1037','பழுதடைந்த விளக்கு சீரமைக்கப்பட்டது','மாதிரி நூலகச் சாலை, சென்னை',111,'DEMO-111-004','normal','decision',72,'நூலகம் அருகிலுள்ள விளக்கு எரியவில்லை.']
    ];
    for (const [id,title,location,ward,pole,priority,stage,hours,description] of items) {
      const createdAt = new Date(Date.now()-hours*3600000).toISOString();
      const c = {id,title,location,ward,pole,priority,stage,description,status:id==='SL-1037'?'approved':'open',createdAt,updatedAt:createdAt,records:{}};
      if (stage !== 'triage') c.records.triage={note:'இட விவரம் சரிபார்க்கப்பட்டது. மின்பணிக் குழுவின் கள ஆய்வுக்கு அனுப்பவும்.',priority,team:'மாதிரி மின்பணிக் குழு A'};
      if (stage === 'decision') c.records.inspection={note:'மாதிரி ஆய்வு: பழுதடைந்த விளக்கு மாற்றப்பட்டது. சீரமைப்புக்குப் பின் விளக்கு எரிவது நேரில் உறுதிசெய்யப்பட்டது.',result:'repaired'};
      if (c.status==='approved') c.records.decision={note:'கள ஆய்வுக் குறிப்பைச் சரிபார்த்து சீரமைப்பு நிறைவு ஒப்புதல் வழங்கப்பட்டது.'};
      db.prepare('INSERT INTO complaints (id,body) VALUES (?,?)').run(id,JSON.stringify(c));
      event(id,'மாதிரி பதிவு','created',{note:description},createdAt);
      if (c.records.triage) event(id,'மாதிரி அதிகாரி','advance',{from:'triage',to:'inspection',...c.records.triage},createdAt);
      if (c.records.inspection) event(id,'மாதிரி அதிகாரி','advance',{from:'inspection',to:'decision',...c.records.inspection},createdAt);
      if (c.records.decision) event(id,'மாதிரி அதிகாரி','approve',{from:'decision',to:'decision',...c.records.decision},createdAt);
    }
  }
  return {db,get,list,history,mutate,create,seed};
}
