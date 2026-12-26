export function crossingOf(sightings, line) {
  const beyond = ({ place }) => place >= line;
  const after = sightings.findLastIndex((now, i) => i > 0 && beyond(now) !== beyond(sightings[i - 1]));
  if (after < 0 || beyond(sightings[0]) === beyond(sightings.at(-1))) return null;
  const [before, now] = [sightings[after - 1], sightings[after]];
  const share = (line - before.place) / (now.place - before.place);
  const seconds = before.seconds + share * (now.seconds - before.seconds);
  return { seconds, forward: beyond(now), closest: share < 0.5 ? before : now };
}

export function createPass(lines) {
  let entry = null;

  function cross(line, { seconds, forward }) {
    const inward = forward === lines[1 - line] > lines[line];
    const started = entry;
    entry = inward ? { line, seconds } : null;
    const finished = !inward && started && started.line !== line;
    return { inward, time: finished ? seconds - started.seconds : null };
  }

  function reset() {
    entry = null;
  }

  return { cross, reset };
}
