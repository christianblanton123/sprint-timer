import * as ort from "./vendor/onnxruntime/ort.webgpu.min.mjs";

const WIDTH = 192;
const HEIGHT = 256;
const MEAN = [123.675, 116.28, 103.53];
const SPREAD = [58.395, 57.12, 57.375];
const PADDING = 1.25;
const SURE = 0.3;
const SHOULDERS = [5, 6];

ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime/", import.meta.url).href;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";

function cropAround({ left, right, top, bottom }) {
  const height = PADDING * Math.max(bottom - top, ((right - left) * HEIGHT) / WIDTH);
  const width = (height * WIDTH) / HEIGHT;
  return { left: (left + right - width) / 2, top: (top + bottom - height) / 2, width, height };
}

function peak(scores, joint, length) {
  const row = scores.subarray(joint * length, (joint + 1) * length);
  const sure = row.reduce((most, score) => Math.max(most, score), -Infinity);
  return { sure, place: row.indexOf(sure) / length };
}

function boxOf(joints) {
  const across = joints.map(({ x }) => x);
  const down = joints.map(({ y }) => y);
  const [left, right, top, bottom] = [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)];
  const [sideways, upright] = [((PADDING - 1) * (right - left)) / 2, ((PADDING - 1) * (bottom - top)) / 2];
  return { left: left - sideways, right: right + sideways, top: top - upright, bottom: bottom + upright };
}

export async function createBody() {
  const model = new URL("./vendor/rtmpose/rtmpose-s.onnx", import.meta.url).href;
  const session = await ort.InferenceSession.create(model, { executionProviders: ["webgpu", "wasm"] });
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const pen = canvas.getContext("2d", { willReadFrequently: true });

  async function find(picture, box) {
    const crop = cropAround(box);
    pen.fillStyle = "#777";
    pen.fillRect(0, 0, WIDTH, HEIGHT);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, crop.left, crop.top, crop.width, crop.height, 0, 0, WIDTH, HEIGHT);
    const { data } = pen.getImageData(0, 0, WIDTH, HEIGHT);
    const size = WIDTH * HEIGHT;
    const input = new Float32Array(3 * size);
    for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) input[c * size + i] = (data[4 * i + c] - MEAN[c]) / SPREAD[c];
    const { simcc_x, simcc_y } = await session.run({ input: new ort.Tensor("float32", input, [1, 3, HEIGHT, WIDTH]) });
    const joints = Array.from({ length: simcc_x.dims[1] }, (_, joint) => {
      const x = peak(simcc_x.data, joint, simcc_x.dims[2]);
      const y = peak(simcc_y.data, joint, simcc_y.dims[2]);
      return { sure: Math.min(x.sure, y.sure), x: crop.left + x.place * crop.width, y: crop.top + y.place * crop.height };
    });
    const [left, right] = SHOULDERS.map((joint) => joints[joint]);
    if ((left.sure + right.sure) / 2 < SURE) return null;
    return { place: (left.x + right.x) / 2, box: boxOf(joints.filter(({ sure }) => sure >= SURE)) };
  }

  await find(canvas, { left: 0, right: WIDTH, top: 0, bottom: HEIGHT });
  return { find };
}
