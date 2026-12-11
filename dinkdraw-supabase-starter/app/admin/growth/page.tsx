'use client';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {TopNav} from '../../../components/TopNav';
import {getSupabaseBrowserClient} from '../../../lib/supabase-browser';
type T={id:string;created_at:string|null;started_at:string|null;finalized_at:string|null};
type U={tournament_id:string;organizer_user_id:string|null;player_count:number;guest_player_count:number;claimed_user_ids:string[]|null};
type G={tournament_id:string;tournament_classification:string;country_code:string|null;region:string|null;city:string|null;venue_name:string|null};
type A={registration_date:string;new_accounts:number};
const day=(s:string|null)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toISOString().slice(0,10):'';
const shift=(s:string,n:number)=>{const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const norm=(s:string|null)=>s?.trim().toLowerCase()||'';
export default function Growth(){
 const db=useMemo(()=>getSupabaseBrowserClient(),[]);
 const [data,setData]=useState<{t:T[];u:U[];g:G[];a:A[]}|null>(null);
 const [error,setError]=useState(''); const [loading,setLoading]=useState(true);
 const today=new Date().toISOString().slice(0,10);
 const [preset,setPreset]=useState('all'),[start,setStart]=useState(shift(today,-89)),[end,setEnd]=useState(today),[tests,setTests]=useState(false);
 async function load(){setLoading(true);setError('');setData(null);
 try{
 const session=await db.auth.getSession();if(!session.data.session)throw Error('Sign in as a DinkDraw administrator.');
 const admin=await db.rpc('is_dinkdraw_admin');if(admin.error||admin.data!==true)throw Error('Administrator access required.');
 async function pages<R>(get:(from:number)=>PromiseLike<{data:unknown;error:{message:string}|null}>):Promise<R[]>{const rows:R[]=[];for(let i=0;;i+=1000){const r=await get(i);if(r.error)throw Error(r.error.message);const batch=(r.data||[]) as R[];rows.push(...batch);if(batch.length<1000)return rows;}}
 const [t,u,g,a]=await Promise.all([
 pages<T>(i=>db.from('tournaments').select('id,created_at,started_at,finalized_at').order('id').range(i,i+999)),
 pages<U>(i=>db.rpc('admin_get_tournament_player_usage').order('tournament_id').range(i,i+999)),
 pages<G>(i=>db.rpc('admin_get_tournament_geography').order('tournament_id').range(i,i+999)),
 pages<A>(i=>db.rpc('admin_get_account_growth').order('registration_date').range(i,i+999))]);
 setData({t,u,g,a});
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false);}}
 useEffect(()=>{void load()},[]);
 const report=useMemo(()=>{
 if(!data)return null;
 const geo=new Map(data.g.filter(g=>tests||g.tournament_classification!=='test').map(g=>[g.tournament_id,g]));
 const ts=data.t.filter(t=>geo.has(t.id));const tm=new Map(ts.map(t=>[t.id,t]));
 const dates=[...data.a.map(a=>a.registration_date),...ts.flatMap(t=>[day(t.created_at),day(t.started_at),day(t.finalized_at)])].filter(Boolean).sort();
 const lo=preset==='all'?(dates[0]||today):preset==='custom'?start:shift(today,-Number(preset)+1);
 const hi=preset==='custom'?end:today;if(!lo||!hi||lo>hi)return null;
 const firstP=new Map<string,string>(),firstO=new Map<string,string>(),firstG=new Map<string,string>();
 const first=(m:Map<string,string>,k:string,d:string)=>{if(k&&d&&(!m.has(k)||d<m.get(k)!))m.set(k,d)};
 const usage=data.u.filter(u=>tm.has(u.tournament_id));
 for(const u of usage){const d=day(tm.get(u.tournament_id)!.started_at);if(!d)continue;
 for(const p of u.claimed_user_ids||[])first(firstP,p,d);if(u.organizer_user_id)first(firstO,u.organizer_user_id,d);
 const g=geo.get(u.tournament_id)!;const c=norm(g.country_code),r=norm(g.region),city=norm(g.city),v=norm(g.venue_name);
 if(c){first(firstG,'country:'+c,d);if(city)first(firstG,'city:'+JSON.stringify([c,r,city]),d);if(city&&v)first(firstG,'venue:'+JSON.stringify([c,r,city,v]),d);}
 }
 function stats(l:string,h:string){const inRange=(d:string)=>!!d&&d>=l&&d<=h;const p=new Set<string>(),o=new Set<string>();let entries=0,unclaimed=0;
 for(const u of usage){if(!inRange(day(tm.get(u.tournament_id)!.started_at)))continue;entries+=Number(u.player_count);unclaimed+=Number(u.guest_player_count);for(const id of u.claimed_user_ids||[])p.add(id);if(u.organizer_user_id)o.add(u.organizer_user_id);}
 const np=[...p].filter(id=>inRange(firstP.get(id)||'')).length,no=[...o].filter(id=>inRange(firstO.get(id)||'')).length;
 const markets=(prefix:string)=>[...firstG].filter(([k,d])=>k.startsWith(prefix+':')&&inRange(d)).length;
 return {accounts:data!.a.filter(a=>inRange(a.registration_date)).reduce((n,a)=>n+Number(a.new_accounts),0),cumulative:data!.a.filter(a=>a.registration_date<=h).reduce((n,a)=>n+Number(a.new_accounts),0),created:ts.filter(t=>inRange(day(t.created_at))).length,started:ts.filter(t=>inRange(day(t.started_at))).length,completed:ts.filter(t=>inRange(day(t.finalized_at))).length,players:p.size,newPlayers:np,returningPlayers:p.size-np,organizers:o.size,newOrganizers:no,returningOrganizers:o.size-no,entries,unclaimed,claimed:entries-unclaimed,countries:markets('country'),cities:markets('city'),venues:markets('venue')};}
 const span=Math.round((Date.parse(hi)-Date.parse(lo))/86400000)+1;
 const months=[];let m=lo.slice(0,7)+'-01';while(m<=hi){const next=new Date(m+'T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);const n=next.toISOString().slice(0,10);months.push({month:m.slice(0,7),...stats(m<lo?lo:m,shift(n,-1)>hi?hi:shift(n,-1))});m=n;}
 return {lo,hi,months,current:stats(lo,hi),previous:stats(shift(lo,-span),shift(lo,-1)),missing:usage.filter(u=>!day(tm.get(u.tournament_id)!.started_at)).length};
 },[data,preset,start,end,tests,today]);
 const [metric,setMetric]=useState<'accounts'|'cumulative'|'created'|'started'|'completed'|'newPlayers'|'returningPlayers'|'newOrganizers'|'returningOrganizers'|'entries'|'claimed'|'unclaimed'|'countries'|'cities'|'venues'>('accounts');
 const labels={accounts:'New accounts',cumulative:'Cumulative accounts',created:'Created tournaments',started:'Started tournaments',completed:'Completed tournaments',newPlayers:'New players',returningPlayers:'Returning players',newOrganizers:'New organizers',returningOrganizers:'Returning organizers',entries:'Player entries',claimed:'Claimed entries',unclaimed:'Unclaimed entries',countries:'New countries',cities:'New cities',venues:'New venues'};
 return <main className="page-shell admin-monitor-shell"><TopNav/><div className="card admin-monitor-card"><div className="admin-monitor-header"><h1>Growth Analytics</h1><div><Link className="button secondary" href="/admin/monitor">Tournament Monitor</Link> <button className="button secondary" onClick={load} disabled={loading}>Refresh</button></div></div>
 {loading&&<p>Loading analytics…</p>}{error&&<p className="notice">{error}</p>}
 {data&&<><div className="grid"><label>Date range<select className="input" value={preset} onChange={e=>setPreset(e.target.value)}>{[['30','Last 30 days'],['90','Last 90 days'],['183','Last 183 days (~6 months)'],['365','Last 365 days'],['all','All time'],['custom','Custom']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>{preset==='custom'&&<><label>From<input type="date" className="input" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Through<input type="date" className="input" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}<label><input type="checkbox" checked={tests} onChange={e=>setTests(e.target.checked)}/> Include test tournaments</label></div>
 {!report?<p>Select a valid date range.</p>:<><p className="muted">{report.lo} through {report.hi} (UTC). Comparison: preceding equal-length period. Partial months are not extrapolated.</p><section className="admin-stat-grid">{(['accounts','created','started','completed','players','entries','organizers','countries'] as const).map(k=>{const v=report.current[k],p=report.previous[k];return <div className="admin-stat-card" key={k}><span>{k==='players'?'Unique registered players':k==='organizers'?'Active organizers':labels[k]}</span><strong>{v}</strong><small>{p?((v-p)/p*100).toFixed(1)+'% vs prior period': 'Prior period: '+p}</small></div>})}</section>
 <h2>Monthly trends</h2><label>Metric<select className="input" value={metric} onChange={e=>setMetric(e.target.value as typeof metric)}>{Object.entries(labels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <div style={{display:'grid',gap:8,margin:'16px 0'}}>{report.months.map(m=><div key={m.month} style={{display:'grid',gridTemplateColumns:'76px 1fr 50px',alignItems:'center',gap:8}}><span>{m.month}</span><div style={{height:22,background:'#8882',borderRadius:4}}><div title={labels[metric]+': '+m[metric]} style={{height:'100%',width:(100*m[metric]/Math.max(1,...report.months.map(x=>x[metric])))+'%',background:'#FFCB05',borderRadius:4}}/></div><strong>{m[metric]}</strong></div>)}</div>
 <div style={{overflowX:'auto'}}><table style={{width:'100%',borderSpacing:10,textAlign:'right'}}><thead><tr><th>Month</th>{Object.values(labels).map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{report.months.map(m=><tr key={m.month}><th>{m.month}</th>{(Object.keys(labels) as (keyof typeof labels)[]).map(k=><td key={k}>{m[k]}</td>)}</tr>)}</tbody></table></div>
 <p className="muted">Account counts include existing test accounts and exclude deleted accounts. Player and organizer history uses tournament start dates and current roster claims; geography uses current assignments, including unverified locations. {report.missing} active tournaments lack a start timestamp and are omitted from dated participation. Completion trends require finalized timestamps. New and returning are relative to first recorded activity in the selected test scope.</p></>}</>}
 </div></main>;
}
