const SIZE = 192;
const JOINTS = 17;
const SHOULDERS = [5, 6];
const PADDING = 1.25;
const SEEN = 0.3;

const average = (numbers) => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;

function boxOf(joints) {
  const across = joints.map(({ x }) => x);
  const down = joints.map(({ y }) => y);
  const [left, right, top, bottom] = [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)];
  const [sideways, upright] = [((PADDING - 1) * (right - left)) / 2, ((PADDING - 1) * (bottom - top)) / 2];
  return { left: left - sideways, right: right + sideways, top: top - upright, bottom: bottom + upright };
}

export async function createBody() {
  await tf.setBackend("webgl");
  const model = await tf.loadGraphModel(new URL("./vendor/movenet/model.json", import.meta.url).href);
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const pen = canvas.getContext("2d", { willReadFrequently: true });

  async function find(picture, box) {
    const side = PADDING * Math.max(box.right - box.left, box.bottom - box.top);
    const [left, top] = [(box.left + box.right - side) / 2, (box.top + box.bottom - side) / 2];
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, SIZE, SIZE);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, left, top, side, side, 0, 0, SIZE, SIZE);
    const answer = tf.tidy(() => model.execute(tf.browser.fromPixels(canvas).expandDims(0).toInt()));
    const numbers = await answer.data();
    answer.dispose();
    const joints = Array.from({ length: JOINTS }, (_, joint) => {
      const [y, x, sure] = numbers.subarray(3 * joint, 3 * joint + 3);
      return { x: left + x * side, y: top + y * side, sure };
    });
    const shoulders = SHOULDERS.map((joint) => joints[joint]);
    const sure = average(joints.map((joint) => joint.sure));
    if (average(shoulders.map((joint) => joint.sure)) < SEEN) return null;
    return { sure, place: average(shoulders.map(({ x }) => x)), box: boxOf(joints.filter((joint) => joint.sure >= SEEN)) };
  }

  await find(canvas, { left: 0, right: SIZE, top: 0, bottom: SIZE });
  return { find };
}
