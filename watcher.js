import { createMotion, boxAcross } from "./motion.js";
import { createPass } from "./pass.js";

export function createWatcher(lines, body) {
  const motion = createMotion();
  const pass = createPass(lines);
  const boxes = [null, null];

  function linesBusy(picture, width, height, seconds) {
    const moving = motion.look(picture, width, height, seconds);
    return lines.map((line) => boxAcross(moving, line * width, height));
  }

  async function read(picture, width, seconds, busy) {
    const events = [];
    let seen = false;
    for (const line of [0, 1]) {
      const box = busy[line] && (boxes[line] ?? busy[line]);
      const found = box && (await body.find(picture, box));
      boxes[line] = found?.box ?? null;
      seen ||= Boolean(found);
      const event = pass.follow(line, seconds, found ? found.place / width : null);
      if (event) events.push({ ...event, box: found.box });
    }
    return { seen, events: events.sort((one, other) => one.seconds - other.seconds) };
  }

  function reset() {
    boxes.fill(null);
    pass.reset();
  }

  return { linesBusy, read, reset };
}
