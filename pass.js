export function createPass(lines) {
  const last = [null, null];
  let entry = null;

  function follow(line, seconds, place) {
    const before = last[line];
    const now = place === null ? null : { seconds, place };
    last[line] = now;
    if (!before || !now) return null;
    const [from, to] = [before.place - lines[line], now.place - lines[line]];
    if (from < 0 === to < 0) return null;
    const crossed = before.seconds + (from / (from - to)) * (seconds - before.seconds);
    const inward = to > 0 === lines[1 - line] > lines[line];
    const started = entry;
    entry = inward ? { line, seconds: crossed } : null;
    const finished = !inward && started && started.line !== line;
    return { line, inward, seconds: crossed, time: finished ? crossed - started.seconds : null };
  }

  function reset() {
    last.fill(null);
    entry = null;
  }

  return { follow, reset };
}
