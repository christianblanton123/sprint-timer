import { createMotion, boxAcross } from "./motion.js";
import { createPass, crossingOf } from "./pass.js";

const SURE = 0.43;
const MOST_SAVED = 90;

export function createWatcher(lines, body, report) {
  const motion = createMotion();
  const pass = createPass(lines);
  let visits = [[], []];
  let waiting = [];
  let saved = 0;
  let reading = false;

  function save(frame, width, height, line, box, seconds) {
    const across = Math.min(width, height);
    const left = Math.min(width - across, Math.max(0, Math.round(lines[line] * width - across / 2)));
    saved += 1;
    visits[line].push({ seconds, box, left, copy: createImageBitmap(frame, left, 0, across, height) });
  }

  function look(frame, width, height, seconds) {
    const moving = motion.look(frame, width, height, seconds);
    lines.forEach((place, line) => {
      const box = boxAcross(moving, place * width, height);
      if (box && saved < MOST_SAVED) save(frame, width, height, line, box, seconds);
      else if (visits[line].length) {
        waiting.push({ line, place: place * width, shots: visits[line] });
        visits[line] = [];
        readWaiting();
      }
    });
    return visits.some((visit) => visit.length);
  }

  async function read({ line, place, shots }) {
    const sightings = [];
    let following = null;
    for (const { seconds, box, left, copy } of shots) {
      const picture = await copy;
      const shift = ({ left: from, right: to, ...rest }, by) => ({ left: from + by, right: to + by, ...rest });
      const found = await body.find(picture, shift(following ?? box, -left));
      following = found && shift(found.box, left);
      if (found) sightings.push({ seconds, sure: found.sure, place: found.place + left, box: following, left, picture });
    }
    const sure = sightings.reduce((sum, sighting) => sum + sighting.sure, 0) / Math.max(1, sightings.length);
    return { line, crossing: sure >= SURE ? crossingOf(sightings, place) : null };
  }

  async function readWaiting() {
    if (reading) return;
    reading = true;
    while (waiting.length) {
      const from = waiting;
      const visit = from.shift();
      const { line, crossing } = await read(visit);
      if (from === waiting) report({ line, crossing, ...(crossing && pass.cross(line, crossing)) });
      for (const { copy } of visit.shots) (await copy).close();
      saved -= visit.shots.length;
    }
    reading = false;
  }

  function reset() {
    const dropped = [...visits, ...waiting.map(({ shots }) => shots)].flat();
    dropped.forEach(async ({ copy }) => (await copy).close());
    saved -= dropped.length;
    visits = [[], []];
    waiting = [];
    pass.reset();
  }

  return { look, reset };
}
