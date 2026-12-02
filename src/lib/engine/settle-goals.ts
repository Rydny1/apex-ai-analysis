// Settles one ladder line against a final score. Pure code, no AI, no network.
// Goals-based markets only: stat markets (corners, shots on target) return
// null, because football-data.org does not give those numbers. null means "cannot settle
// from the score", never a guess.
export type LineResult = 'win' | 'loss' | 'push';

export interface Score {
  home: number;
  away: number;
}

const cmp = (value: number, line: number, side: string): LineResult => {
  if (value === line) return 'push';
  const over = value > line;
  return (side === 'over' ? over : !over) ? 'win' : 'loss';
};

export function settleGoalLine(line: { market: string; line: number | null; side: string }, score: Score): LineResult | null {
  const { home, away } = score;
  const total = home + away;
  const homeWon = home > away;
  const awayWon = away > home;
  const draw = home === away;

  switch (line.market) {
    case '1X2':
      return (line.side === 'home' && homeWon) || (line.side === 'away' && awayWon) || (line.side === 'draw' && draw) ? 'win' : 'loss';
    case 'DC':
      return (line.side === '1X' && !awayWon) || (line.side === 'X2' && !homeWon) || (line.side === '12' && !draw) ? 'win' : 'loss';
    case 'DNB':
      if (draw) return 'push';
      return (line.side === 'home' && homeWon) || (line.side === 'away' && awayWon) ? 'win' : 'loss';
    case 'AH': {
      if (line.line === null) return null;
      // the ladder only prices whole and half handicaps; a quarter line would need a split stake
      if ((line.line * 2) % 1 !== 0) return null;
      const diff = line.side === 'home' ? home + line.line - away : away + line.line - home;
      return diff > 0 ? 'win' : diff < 0 ? 'loss' : 'push';
    }
    case 'OU':
      return line.line === null ? null : cmp(total, line.line, line.side);
    case 'TT_HOME':
      return line.line === null ? null : cmp(home, line.line, line.side);
    case 'TT_AWAY':
      return line.line === null ? null : cmp(away, line.line, line.side);
    case 'BTTS': {
      const both = home >= 1 && away >= 1;
      return (line.side === 'yes') === both ? 'win' : 'loss';
    }
    case 'WIN_O15':
      return ((line.side === 'home' && homeWon) || (line.side === 'away' && awayWon)) && total >= 2 ? 'win' : 'loss';
    case 'WIN_BTTS':
      return ((line.side === 'home' && homeWon) || (line.side === 'away' && awayWon)) && home >= 1 && away >= 1 ? 'win' : 'loss';
    default:
      return null; // corners, shots on target
  }
}

// Profit in % of the bankroll (stake is also % of the bankroll) for a settled line at the stake and odds it was backed with.
export function unitsFor(result: LineResult, stake: number, odds: number | null): number | null {
  if (result === 'push') return 0;
  if (result === 'loss') return -stake;
  return odds === null ? null : stake * (odds - 1);
}
