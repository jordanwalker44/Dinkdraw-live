export type PrintableLeagueWeek = {
  id: string;
  number: number;
  date: string;
  time: string | null;
  location: string | null;
  status: string;
  published: boolean;
  matches: { id: string; round: number; court: string; teamA: string; teamB: string }[];
};

export function LeaguePrintSchedule({ name, organization, timeZone, format, gamesTo, scope, weeks, error }: {
  name: string;
  organization?: string;
  timeZone: string;
  format: string;
  gamesTo: number;
  scope: string;
  weeks: PrintableLeagueWeek[];
  error: string;
}) {
  return <article className="league-print" aria-label="Printable league schedule">
    <h1>{name}</h1>
    <h2>{scope}</h2>
    {organization ? <p>{organization}</p> : null}
    <p>{format} against each opponent, played to {gamesTo}. All times: {timeZone}.<br />
      Play rounds in order. Printed {new Date().toLocaleDateString()}.</p>
    {error ? <p role="alert">Schedule unavailable: {error}. Reload the league before printing.</p> : weeks.map((week) => {
      const rounds = [...new Set(week.matches.map((match) => match.round))].sort((a, b) => a - b);
      return <section key={week.id} className="league-print-week">
        <header className="league-print-week-heading">
          <h2>Week {week.number} — {new Date(`${week.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</h2>
          <p><strong>Start:</strong> {week.time ? new Date(`2000-01-01T${week.time}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'To be announced'} · {' '}
            <strong>Location:</strong> {week.location || 'To be announced'}<br />
            {week.status === 'cancelled' ? 'Cancelled — no play scheduled.' : week.published ? 'Published match schedule' : 'Planned match schedule — subject to attendance and substitute changes.'}</p>
        </header>
        {week.status !== 'cancelled' && rounds.map((round) => <section className="league-print-round" key={round}>
          <h3>Week {week.number} · Round {round}</h3>
          <table>
            <thead><tr><th scope="col">Court</th><th scope="col">Team A</th><th scope="col">Team B</th></tr></thead>
            <tbody>{week.matches.filter((match) => match.round === round).map((match) => <tr key={match.id}>
              <td>{match.court}</td><td>{match.teamA}</td><td>{match.teamB}</td>
            </tr>)}</tbody>
          </table>
        </section>)}
        {week.status !== 'cancelled' && !rounds.length ? <p>Match schedule has not been published.</p> : null}
      </section>;
    })}
  </article>;
}
