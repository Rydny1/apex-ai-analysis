// Teams promoted into each of our 9 leagues for the current (2026/27) season. Checked live
// (web search, not memory - CLAUDE.md rule) on 2026-12-12 against league and EFL/news sources.
// Used only for the "promoted team as favourite" trap tag (docs: APEX v7 CONFLUENCE brief).
// Champions League has no promotion, so it carries no entry.
import { canonicalTeamName } from './team-match';

const PROMOTED_RAW: Record<string, string[]> = {
  PL: ['Coventry City', 'Ipswich Town', 'Hull City'],
  ELC: ['Lincoln City', 'Cardiff City', 'Bolton Wanderers'],
  PD: ['Racing Santander', 'Deportivo La Coruna', 'Malaga'],
  SA: ['Venezia', 'Frosinone', 'Monza'],
  BL1: ['Schalke 04', 'SV Elversberg', 'SC Paderborn'],
  FL1: ['Troyes', 'Le Mans'],
  DED: ['ADO Den Haag', 'SC Cambuur', 'Willem II'],
  PPL: ['Maritimo', 'Academico de Viseu'],
};

const PROMOTED: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(PROMOTED_RAW).map(([league, teams]) => [league, new Set(teams.map(canonicalTeamName))]),
);

export function isPromoted(leagueCode: string, teamName: string): boolean {
  return PROMOTED[leagueCode]?.has(canonicalTeamName(teamName)) ?? false;
}
