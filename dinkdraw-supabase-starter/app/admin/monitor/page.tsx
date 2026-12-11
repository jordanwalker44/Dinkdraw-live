'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TopNav } from '../../../components/TopNav';
import { getSupabaseBrowserClient } from '../../../lib/supabase-browser';

type TournamentRow = {
  id: string;
  title: string | null;
  join_code: string;
  status: string;
  location: string | null;
  created_at: string | null;
  started_at: string | null;
  finalized_at: string | null;
  event_date: string | null;
};

type GeoReport = {
  tournament_id: string;
  geographic_location_id: string | null;
  venue_name: string | null;
  city: string | null;
  county: string | null;
  region: string | null;
  region_code: string | null;
  country: string | null;
  country_code: string | null;
  verification_status: string;
  tournament_classification: string;
};

type LocationUsageRow = {
  location: string;
  tournament_count: number;
  tournament_ids: string[] | null;
  claimed_user_ids: string[] | null;
};

type PlayerUsage = { tournament_id: string; organizer_user_id: string | null; player_count: number; guest_player_count: number; claimed_user_ids: string[] | null };
type GeographyRow = {
  key: string;
  label: string;
  userIds: Set<string>;
  tournamentIds: Set<string>;
};

type GeographyFilter = { type: 'country' | 'state' | 'county' | 'city' | 'venue'; key: string; label: string } | null;

function addUsage(
  map: Map<string, GeographyRow>,
  key: string,
  label: string,
  row: LocationUsageRow,
) {
  const current = map.get(key) || {
    key,
    label,
    userIds: new Set<string>(),
    tournamentIds: new Set<string>(),
  };
  for (const userId of row.claimed_user_ids || []) current.userIds.add(userId);
  for (const tournamentId of row.tournament_ids || []) current.tournamentIds.add(tournamentId);
  map.set(key, current);
}

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(value));
}

function formatStatus(status: string) {
  if (status === 'started') return 'Live';
  if (status === 'completed') return 'Finished';
  if (status === 'draft') return 'Not started';
  return status || 'Unknown';
}

export default function AdminMonitorPage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [message, setMessage] = useState('');
  const [totalUsers, setTotalUsers] = useState(0);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [locationUsage, setLocationUsage] = useState<PlayerUsage[]>([]);
  const [geoReport, setGeoReport] = useState<GeoReport[]>([]);
  const [classification, setClassification] = useState('active');
  const [quality, setQuality] = useState('all');
  const [filter, setFilter] = useState<GeographyFilter>(null);
  const [search, setSearch] = useState('');

  const reportingGeo = useMemo(() => geoReport.filter(row => classification === 'all' || (classification === 'active' ? row.tournament_classification !== 'test' : row.tournament_classification === classification)), [geoReport, classification]);
  const reportingIds = useMemo(() => new Set(reportingGeo.map(row => row.tournament_id)), [reportingGeo]);
  const scopedGeo = useMemo(() => reportingGeo.filter(row =>
    (classification === 'active' || classification === 'all' || row.tournament_classification === classification) &&
    (quality === 'all' || row.verification_status === quality)
  ), [reportingGeo, classification, quality]);

  const geography = useMemo(() => {
    const maps = { country: new Map<string, GeographyRow>(), state: new Map<string, GeographyRow>(), county: new Map<string, GeographyRow>(), city: new Map<string, GeographyRow>(), venue: new Map<string, GeographyRow>() };
    const memberships = new Map<string, Record<string, string>>();
    for (const row of scopedGeo) {
      const country = row.country_code || 'unknown';
      let countryName = row.country || country;
      try { if (!row.country && country !== 'unknown') countryName = new Intl.DisplayNames(['en'], { type: 'region' }).of(country) || country; } catch {}
      const region = row.region_code || row.region || '';
      const entries = [
        ['country', country, country === 'unknown' ? 'Unknown country' : countryName],
        ['state', region ? JSON.stringify([country, region.toLowerCase()]) : '', row.region || region],
        ['county', row.county ? JSON.stringify([country, region, row.county.toLowerCase()]) : '', row.county || ''],
        ['city', row.city ? JSON.stringify([country, region, row.city.toLowerCase()]) : '', row.city || ''],
        ['venue', row.venue_name ? JSON.stringify([country, region.toLowerCase(), (row.city || '').toLowerCase(), row.venue_name.trim().toLowerCase()]) : '', row.venue_name || ''],
      ] as const;
      const keys: Record<string, string> = {};
      for (const [type, key, label] of entries) {
        if (!key) continue;
        keys[type] = key;
        addUsage(maps[type], key, label, { location: '', tournament_count: 1, tournament_ids: [row.tournament_id], claimed_user_ids: [] });
      }
      memberships.set(row.tournament_id, keys);
    }
    for (const usage of locationUsage) {
      for (const type of Object.keys(maps) as (keyof typeof maps)[]) {
        const key = memberships.get(usage.tournament_id)?.[type];
        if (!key) continue;
        const bucket = maps[type].get(key);
        if (bucket) for (const id of usage.claimed_user_ids || []) bucket.userIds.add(id);
      }
    }
    const sort = (map: Map<string, GeographyRow>) => [...map.values()].sort((a,b) => b.tournamentIds.size - a.tournamentIds.size);
    return { country: sort(maps.country), state: sort(maps.state), county: sort(maps.county), city: sort(maps.city), venue: sort(maps.venue) };
  }, [scopedGeo, locationUsage]);

  const scopedIds = useMemo(() => new Set(scopedGeo.map(row => row.tournament_id)), [scopedGeo]);

  const filteredTournaments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tournaments.filter((tournament) => {
      const location = tournament.location?.trim() || 'No location entered';
      const geographyRows = filter ? geography[filter.type] : [];
      const selectedIds = filter ? geographyRows.find((row) => row.key === filter.key)?.tournamentIds : null;
      const matchesGeography = !filter || selectedIds?.has(tournament.id) === true;
      const matchesSearch = !query || [tournament.title, location, tournament.join_code]
        .some((value) => value?.toLowerCase().includes(query));
      return scopedIds.has(tournament.id) && matchesGeography && matchesSearch;
    });
  }, [filter, geography, search, tournaments, scopedIds]);

  const totals = useMemo(() => ({
    created: tournaments.filter(row => reportingIds.has(row.id)).length,
    started: tournaments.filter((row) => reportingIds.has(row.id) && (row.started_at || row.status === 'started' || row.status === 'completed')).length,
    finished: tournaments.filter((row) => reportingIds.has(row.id) && (row.finalized_at || row.status === 'completed')).length,
  }), [tournaments, reportingIds]);

  const participation = useMemo(() => {
    const players = new Map<string, number>();
    const organizers = new Map<string, number>();
    let entries = 0, unclaimed = 0, active = 0;
    for (const row of locationUsage) {
      if (!reportingIds.has(row.tournament_id)) continue;
      active++;
      entries += Number(row.player_count);
      unclaimed += Number(row.guest_player_count);
      for (const id of new Set(row.claimed_user_ids || [])) players.set(id, (players.get(id) || 0) + 1);
      if (row.organizer_user_id) organizers.set(row.organizer_user_id, (organizers.get(row.organizer_user_id) || 0) + 1);
    }
    return { active, entries, unclaimed, players: players.size, organizers: organizers.size,
      repeatPlayers: [...players.values()].filter(n => n > 1).length,
      repeatOrganizers: [...organizers.values()].filter(n => n > 1).length };
  }, [locationUsage, reportingIds]);

  async function loadMonitor() {
    setIsLoading(true);
    setMessage('');
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      setIsAdmin(false);
      setMessage('Sign in with your DinkDraw admin account to view tournament monitoring.');
      setIsLoading(false);
      return;
    }
    const { data: adminData, error: adminError } = await supabase.rpc('is_dinkdraw_admin');
    if (adminError || adminData !== true) {
      setIsAdmin(false);
      setMessage(adminError?.message || 'This page is only available to DinkDraw admins.');
      setIsLoading(false);
      return;
    }
    setIsAdmin(true);
    const [tournamentResult, usageResult, userCountResult, geoResult] = await Promise.all([
      (async () => {
        const rows: TournamentRow[] = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
          const page = await supabase.from('tournaments')
            .select('id, title, join_code, status, location, created_at, started_at, finalized_at, event_date')
            .order('created_at', { ascending: false })
            .range(from, from + pageSize - 1);
          if (page.error) return { data: null, error: page.error };
          const pageRows = (page.data || []) as TournamentRow[];
          rows.push(...pageRows);
          if (pageRows.length < pageSize) return { data: rows, error: null };
        }
      })(),
      (async () => {
        const rows: PlayerUsage[] = [];
        for (let from = 0; ; from += 1000) {
          const page = await supabase.rpc('admin_get_tournament_player_usage').order('tournament_id').range(from, from + 999);
          if (page.error) return { data: null, error: page.error };
          const batch = (page.data || []) as PlayerUsage[];
          rows.push(...batch);
          if (batch.length < 1000) return { data: rows, error: null };
        }
      })(),
      supabase.rpc('admin_get_total_user_count'),
      (async () => {
        const rows: GeoReport[] = [];
        for (let from = 0; ; from += 1000) {
          const page = await supabase.rpc('admin_get_tournament_geography').order('tournament_id').range(from, from + 999);
          if (page.error) return { data: null, error: page.error };
          const batch = (page.data || []) as GeoReport[];
          rows.push(...batch);
          if (batch.length < 1000) return { data: rows, error: null };
        }
      })(),
    ]);
    if (tournamentResult.error || usageResult.error || userCountResult.error || geoResult.error) {
      setMessage(
        tournamentResult.error?.message ||
        usageResult.error?.message ||
        userCountResult.error?.message || geoResult.error?.message ||
        'Could not load monitoring.',
      );
      setTournaments([]);
      setLocationUsage([]);
      setGeoReport([]);
      setTotalUsers(0);
    } else {
      setTournaments((tournamentResult.data || []) as TournamentRow[]);
      setLocationUsage((usageResult.data || []) as PlayerUsage[]);
      setTotalUsers(Number(userCountResult.data || 0));
      setGeoReport(geoResult.data || []);
    }
    setIsLoading(false);
  }

  useEffect(() => { void loadMonitor(); }, []);

  function geographyButton(type: NonNullable<GeographyFilter>['type'], row: GeographyRow) {
    const isSelected = filter?.type === type && filter.key === row.key;
    return (
      <button
        type="button"
        className={`admin-geography-row${isSelected ? ' selected' : ''}`}
        key={row.key}
        onClick={() => setFilter(isSelected ? null : { type, key: row.key, label: row.label })}
      >
        <span>{row.label}</span>
        <span className="admin-geography-counts">
          <strong>{row.userIds.size}</strong> {row.userIds.size === 1 ? 'registered player' : 'attributable players'}
          <small>{row.tournamentIds.size} {row.tournamentIds.size === 1 ? 'tournament' : 'tournaments'}</small>
        </span>
      </button>
    );
  }

  return (
    <main className="page-shell admin-monitor-shell">
      <TopNav />
      <div className="card admin-monitor-card">
        <div className="admin-monitor-header">
          <div>
            <div className="card-title admin-monitor-title" style={{ color: '#FFCB05' }}>Tournament Monitor</div>
            <div className="card-subtitle admin-monitor-subtitle">A simple view of DinkDraw activity.</div>
          </div>
          <div style={{display: "flex", gap: 8, flexWrap: "wrap"}}>{isAdmin && <Link className="button secondary" href="/admin/growth">Growth Analytics</Link>}{isAdmin && <Link className="button secondary" href="/admin/geography">Manage Locations</Link>}<button type="button" className="button secondary" onClick={loadMonitor} disabled={isLoading}>Refresh</button></div>
        </div>
        {message ? <div className="notice" style={{ marginTop: 14 }}>{message}</div> : null}
        {isLoading ? <div className="muted" style={{ marginTop: 14 }}>Loading monitor...</div> : null}

        {!isLoading && isAdmin ? (
          <div className="admin-monitor-content">
            <section className="admin-stat-grid" aria-label="DinkDraw totals">
              <div className="admin-stat-card"><span>Total users</span><strong>{totalUsers}</strong></div>
              <div className="admin-stat-card"><span>Tournaments created</span><strong>{totals.created}</strong></div>
              <div className="admin-stat-card"><span>Tournaments started</span><strong>{totals.started}</strong></div>
              <div className="admin-stat-card"><span>Tournaments finished</span><strong>{totals.finished}</strong></div>
            </section>

            <h2>Player and organizer engagement</h2>
            <section className="admin-stat-grid" aria-label="Participation">
              {[
                ['Unique registered players', participation.players],
                ['Player entries', participation.entries],
                ['Unclaimed player entries', participation.unclaimed],
                ['Claimed player entries', participation.entries - participation.unclaimed],
                ['Repeat registered players', participation.repeatPlayers],
                ['Repeat player share', participation.players ? (100 * participation.repeatPlayers / participation.players).toFixed(1) + '%' : '—'],
                ['Unique active organizers', participation.organizers],
                ['Repeat active organizers', participation.repeatOrganizers],
                ['Repeat organizer share', participation.organizers ? (100 * participation.repeatOrganizers / participation.organizers).toFixed(1) + '%' : '—'],
                ['Average roster size', participation.active ? (participation.entries / participation.active).toFixed(2) : '—'],
              ].map(([label,value]) => <div className="admin-stat-card" key={label}><span>{label}</span><strong>{value}</strong></div>)}
            </section>
            <p className="muted">Participation covers started or completed tournaments in the selected classification. Repeat means participation in at least two distinct tournaments, not cohort retention.</p>
            <section className="admin-stat-grid" aria-label="Geographic data quality">
              <div className="admin-stat-card"><span>Verified geography</span><strong>{reportingGeo.filter(r => r.verification_status === 'verified').length}</strong></div>
              <div className="admin-stat-card"><span>Unverified geography</span><strong>{reportingGeo.filter(r => r.verification_status === 'unverified').length}</strong></div>
              <div className="admin-stat-card"><span>Unknown geography</span><strong>{reportingGeo.filter(r => r.verification_status === 'unknown').length}</strong></div>
              <div className="admin-stat-card"><span>Verified coverage</span><strong>{reportingGeo.length ? (100 * reportingGeo.filter(r => r.verification_status === 'verified').length / reportingGeo.length).toFixed(1) : '0'}%</strong></div>
              {['production','test','unclassified'].map(value => <div className="admin-stat-card" key={value}><span>{value === "test" ? "Test tournaments (database total)" : value + " tournaments (database total)"}</span><strong>{geoReport.filter(r => r.tournament_classification === value).length}</strong></div>)}
            </section>
            <div className="grid" style={{gap: 10}}>
              <label>Classification<select className="input" value={classification} onChange={e => {setClassification(e.target.value);setFilter(null);}}>{['active','all','production','test','unclassified'].map(v => <option key={v} value={v}>{v === 'active' ? 'Exclude tests (default)' : v === 'all' ? 'Include all tournaments' : v}</option>)}</select></label>
              <label>Geographic verification<select className="input" value={quality} onChange={e => {setQuality(e.target.value);setFilter(null);}}>{['all','verified','unverified','unknown'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
              <div className="muted">Player counts are distinct claimed accounts on started or completed tournaments. Unclaimed roster entries are not unique people. Unverified geography may include suggested matches.</div>
            </div>
            <div className="admin-geography-grid">
              {([['country','Countries'],['state','States / regions'],['county','Counties'],['city','Cities'],['venue','Venues']] as const).map(([type,label]) => (
                <section className="admin-geography-section" key={type}>
                  <h2>{label}</h2>
                  <div className="admin-geography-list">{geography[type].map(row => geographyButton(type,row))}</div>
                  {!geography[type].length && <div className="muted">No geographic data</div>}
                </section>
              ))}
            </div>

            <section className="admin-tournament-section">
              <div className="admin-tournament-heading">
                <div>
                  <h2>{filter ? `Tournaments in ${filter.label}` : 'All tournaments'}</h2>
                  <div className="muted">{filteredTournaments.length} shown</div>
                </div>
                {filter ? <button type="button" className="button secondary" onClick={() => setFilter(null)}>Clear filter</button> : null}
              </div>
              <input
                className="admin-tournament-search"
                type="search"
                placeholder="Search name, location, or join code"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <div className="admin-tournament-list">
                {filteredTournaments.map((tournament) => (
                  <div className="admin-tournament-row" key={tournament.id}>
                    <div className="admin-tournament-main">
                      <strong>{tournament.title || 'Untitled Tournament'}</strong>
                      <span>{tournament.location || 'No location entered'}</span>
                    </div>
                    <div className="admin-tournament-meta">
                      <span className={tournament.status === 'started' ? 'tag green' : 'tag'}>{formatStatus(tournament.status)}</span>
                      <span>{formatDate(tournament.event_date || tournament.created_at)}</span>
                      <span>Code {tournament.join_code}</span>
                    </div>
                    <Link className="button secondary" href={`/tournament/${tournament.id}`}>Open</Link>
                  </div>
                ))}
                {!filteredTournaments.length ? <div className="muted">No tournaments match this view.</div> : null}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
