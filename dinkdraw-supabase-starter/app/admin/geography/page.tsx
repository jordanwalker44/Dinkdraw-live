'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TopNav } from '../../../components/TopNav';
import { getSupabaseBrowserClient } from '../../../lib/supabase-browser';

type Tournament = { id: string; title: string | null; location: string | null };
type Geo = { tournament_id: string; country_code: string | null; region: string | null; city: string | null; county: string | null; venue_name: string | null; verification_status: string; tournament_classification: string };
const codes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const names = new Intl.DisplayNames(['en'], {type:'region'});
const countries = codes.map(code => ({code,name:names.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name));
export default function GeographyAdmin() {
 const db=useMemo(()=>getSupabaseBrowserClient(),[]);
 const [admin,setAdmin]=useState(false),[busy,setBusy]=useState(true),[message,setMessage]=useState('');
 const [rows,setRows]=useState<Tournament[]>([]),[geo,setGeo]=useState<Geo[]>([]);
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const [search,setSearch]=useState(''),[quality,setQuality]=useState('review');
 const [classFilter,setClassFilter]=useState('active');
 const [country,setCountry]=useState(''),[region,setRegion]=useState(''),[county,setCounty]=useState(''),[city,setCity]=useState(''),[venue,setVenue]=useState(''),[verified,setVerified]=useState(false);
 async function load(){
  setBusy(true);setAdmin(false);setRows([]);setGeo([]);setSelected(new Set());
  try {
   const session=await db.auth.getSession(); if(!session.data.session) throw Error('Sign in as an administrator.');
   const check=await db.rpc('is_dinkdraw_admin'); if(check.error||check.data!==true) throw Error('Administrator access required.');
   const ts:Tournament[]=[], gs:Geo[]=[];
   for(let offset=0;;offset+=1000){const r=await db.from('tournaments').select('id,title,location').order('id').range(offset,offset+999);if(r.error)throw r.error;ts.push(...(r.data||[]));if((r.data||[]).length<1000)break;}
   for(let offset=0;;offset+=1000){const r=await db.rpc('admin_get_tournament_geography').order('tournament_id').range(offset,offset+999);if(r.error)throw r.error;gs.push(...(r.data||[]));if((r.data||[]).length<1000)break;}
   setRows(ts);setGeo(gs);setAdmin(true);
  }catch(e){setMessage((e as Error).message||'Unable to load locations.');}finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 const byId=useMemo(()=>new Map(geo.map(g=>[g.tournament_id,g])),[geo]);
 const groups=useMemo(()=>{const m=new Map<string,Tournament[]>();for(const t of rows){const g=byId.get(t.id);const cls=g?.tournament_classification||'unclassified'; if(classFilter==='active'&&cls==='test'||classFilter==='test'&&cls!=='test'||classFilter==='suggested'&&(cls==='test'||!/test/i.test(t.title||'')))continue; const status=g?.verification_status||'unknown';if(quality==='review'?status==='verified':quality!=='all'&&status!==quality)continue;const label=t.location?.trim()||'No location entered';if(![label,t.title,g?.country_code,g?.city].some(v=>v?.toLowerCase().includes(search.toLowerCase())))continue;const key=label.toLowerCase();m.set(key,[...(m.get(key)||[]),t]);}return [...m.values()].sort((a,b)=>b.length-a.length);},[rows,byId,quality,search,classFilter]);
 function toggle(ids:string[]){setSelected(old=>{const next=new Set(old);const remove=ids.every(id=>next.has(id));ids.forEach(id=>remove?next.delete(id):next.add(id));return next;});}
 async function classify(value:string){
 if(busy||!selected.size)return;
 if(!window.confirm((value==='test'?'Exclude ':'Restore ')+selected.size+' selected tournaments?'))return;
 setBusy(true);setMessage('');
 try{const r=await db.rpc('admin_classify_tournaments',{p_tournament_ids:[...selected],p_classification:value});if(r.error)throw r.error;setMessage('Updated '+r.data+' tournaments.');await load();}catch(e){setMessage((e as Error).message||'Classification failed.');}finally{setBusy(false);}
 }
 async function save(){
  if(!country||!selected.size||busy)return;
  if(!window.confirm('Assign geography to '+selected.size+' selected tournaments? Existing geographic assignments will be replaced.'))return;
  setBusy(true);setMessage('');
  try{const r=await db.rpc('admin_assign_tournament_geography',{p_tournament_ids:[...selected],p_country_code:country,p_country:names.of(country),p_region:region||null,p_county:county||null,p_city:city||null,p_venue_name:venue||null,p_verified:verified});if(r.error)throw r.error;setMessage('Saved '+r.data+' tournament assignments.');await load();}catch(e){setMessage((e as Error).message||'Save failed.');}finally{setBusy(false);}
 }
 return <main className="page-shell"><TopNav/><div className="card"><h1>Manage Locations</h1><Link href="/admin/monitor" className="button secondary">Back to Tournament Monitor</Link>{message&&<div className="notice" role="status">{message}</div>}{busy&&<p>Loading or saving…</p>}{admin&&<><div className="grid" style={{gap:12,marginTop:16}}><h2>Assign geography</h2><p>{selected.size} tournaments selected. Enter independently known geographic information only.</p><label>Country<select className="input" value={country} onChange={e=>setCountry(e.target.value)}><option value="">Select country</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>{([['Region / state',region,setRegion],['County',county,setCounty],['City',city,setCity],['Venue',venue,setVenue]] as const).map(([label,value,set])=><label key={label}>{label} (optional)<input className="input" value={value} onChange={e=>set(e.target.value)}/></label>)}<label><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I have independently confirmed this geography</label><button className="button" disabled={busy||!country||!selected.size} onClick={save}>Save assignments</button><button className="button secondary" onClick={()=>setSelected(new Set())}>Clear selection</button><button className="button secondary" disabled={busy||!selected.size} onClick={()=>classify("test")}>Mark selected as test</button><button className="button secondary" disabled={busy||!selected.size} onClick={()=>classify("unclassified")}>Restore selected to reporting</button><h2>Review tournaments</h2><label>Tournament type<select className="input" value={classFilter} onChange={e=>{setClassFilter(e.target.value);setSelected(new Set());if(e.target.value!=="active")setQuality("all");}}><option value="active">Non-test tournaments</option><option value="suggested">Suggested tests (name contains test)</option><option value="test">Excluded test tournaments</option><option value="all">All tournaments</option></select></label><input className="input" placeholder="Search locations or tournaments" value={search} onChange={e=>{setSearch(e.target.value);setSelected(new Set());}}/><select className="input" value={quality} onChange={e=>{setQuality(e.target.value);setSelected(new Set());}}>{['review','unknown','unverified','verified','all'].map(v=><option key={v} value={v}>{v==='review'?'Needs review':v} ({geo.filter(g=>v==='all'||(v==='review'?g.verification_status!=='verified':g.verification_status===v)).length})</option>)}</select>{groups.map(group=><details key={group[0].id} style={{padding:12,border:'1px solid #8885',borderRadius:8}}><summary>{group[0].location||'No location entered'} ({group.length}) — {group.filter(t=>selected.has(t.id)).length} selected</summary><button className="button secondary" onClick={()=>toggle(group.map(t=>t.id))}>Toggle entire group</button>{group.map(t=>{const g=byId.get(t.id);return <label key={t.id} style={{display:'block',padding:8}}><input type="checkbox" checked={selected.has(t.id)} onChange={()=>toggle([t.id])}/> {t.title||'Untitled'} — {[g?.city,g?.region,g?.country_code].filter(Boolean).join(', ')||'Unknown'} ({g?.verification_status||'unknown'}; {g?.tournament_classification||'unclassified'})</label>;})}</details>)}</div></>}</div></main>;
}
