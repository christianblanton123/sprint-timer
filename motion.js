const CELL = 8;
const CHANGED = 20;
const LOOK_BACK_SECONDS = 0.1;

export function createMotion() {
  const canvas = new OffscreenCanvas(1, 1);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const earlier = [];

  function greys(picture, width, height) {
    canvas.width = Math.round(width / CELL);
    canvas.height = Math.round(height / CELL);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
    return Float32Array.from({ length: data.length / 4 }, (_, i) => (data[4 * i] + data[4 * i + 1] + data[4 * i + 2]) / 3);
  }

  function look(picture, width, height, seconds) {
    if (earlier.length && seconds < earlier.at(-1).seconds) earlier.length = 0;
    const now = { seconds, cells: greys(picture, width, height) };
    while (earlier.length > 1 && earlier[1].seconds <= seconds - LOOK_BACK_SECONDS) earlier.shift();
    const before = earlier[0] ?? now;
    earlier.push(now);
    const columns = canvas.width;
    const moving = [];
    now.cells.forEach((grey, i) => {
      if (Math.abs(grey - before.cells[i]) > CHANGED) moving.push([(i % columns) * CELL, Math.floor(i / columns) * CELL]);
    });
    return moving;
  }

  return { look };
}

export function boxAcross(moving, line, height) {
  const near = moving.filter(([x]) => Math.abs(x + CELL / 2 - line) <= height / 2);
  if (!near.length) return null;
  const across = near.map(([x]) => x);
  const down = near.map(([, y]) => y);
  const box = { left: Math.min(...across), right: Math.max(...across) + CELL, top: Math.min(...down), bottom: Math.max(...down) + CELL };
  return box.left <= line && line <= box.right ? box : null;
}
