import * as ort from "../vendor/onnxruntime/ort.webgpu.min.mjs";
import { createMotion } from "../motion.js";

const CAMERA = { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
const MOVENET = "https://tfhub.dev/google/tfjs-model/movenet/singlepose/lightning/4";
const RUNS = 15;
const COUNT_SECONDS = 3;
const TRACKERS = [
  ["RTMPose small", "../vendor/rtmpose/rtmpose-s.onnx", "float32", [1, 3, 256, 192]],
  ["RTMPose tiny", "../vendor/rtmpose/rtmpose-t.onnx", "float32", [1, 3, 256, 192]],
  ["MoveNet Lightning", "../vendor/movenet/lightning.onnx", "int32", [1, 192, 192, 3]],
];

const at = (id) => document.getElementById(id);
const video = at("video");
const results = [];

ort.env.wasm.wasmPaths = new URL("../vendor/onnxruntime/", import.meta.url).href;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";

function note(line) {
  results.push(line);
  at("results").textContent = results.join("\n");
}

async function attempt(name, work) {
  try {
    note(`${name}: ${await work()}`);
  } catch (problem) {
    note(`${name}: failed, ${problem.message}`);
  }
}

function screenNow() {
  return `full screen ${document.fullscreenElement ? "yes" : "no"}, ${screen.orientation.type}, ${innerWidth} by ${innerHeight}`;
}

async function median(work) {
  await work();
  const times = [];
  for (let run = 0; run < RUNS; run++) {
    const began = performance.now();
    await work();
    times.push(performance.now() - began);
  }
  return times.sort((one, other) => one - other)[Math.floor(RUNS / 2)];
}

const words = (milliseconds) => `${milliseconds.toFixed(0)} ms, ${Math.round(1000 / milliseconds)} a second`;

async function goSideways() {
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  await screen.orientation.lock("landscape-primary");
  return screenNow();
}

async function openCamera() {
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: CAMERA });
  await video.play();
  const { width, height, frameRate } = video.srcObject.getVideoTracks()[0].getSettings();
  return `${width} by ${height} at ${Math.round(frameRate)}`;
}

function countPictures(eachPicture) {
  return new Promise((resolve) => {
    const began = performance.now();
    let pictures = 0;
    const next = () => {
      pictures += 1;
      eachPicture();
      if (performance.now() - began < COUNT_SECONDS * 1000) video.requestVideoFrameCallback(next);
      else resolve(`${Math.round((1000 * pictures) / (performance.now() - began))} a second`);
    };
    video.requestVideoFrameCallback(next);
  });
}

function lookForMotion() {
  const motion = createMotion();
  return () => {
    const frame = new VideoFrame(video);
    motion.look(frame, video.videoWidth, video.videoHeight, frame.timestamp / 1e6);
    frame.close();
  };
}

async function describeGraphics() {
  const adapter = await navigator.gpu?.requestAdapter();
  return adapter ? `${adapter.info.vendor} ${adapter.info.architecture}` : "not available";
}

async function prepare(model, type, shape, provider) {
  const session = await ort.InferenceSession.create(new URL(model, import.meta.url).href, { executionProviders: [provider] });
  const size = shape.reduce((product, side) => product * side);
  const values = type === "int32" ? new Int32Array(size) : new Float32Array(size);
  return { session, read: () => session.run({ [session.inputNames[0]]: new ort.Tensor(type, values, shape) }) };
}

async function timeOnnx(model, type, shape, provider) {
  const { session, read } = await prepare(model, type, shape, provider);
  const spent = await median(read);
  await session.release();
  return words(spent);
}

async function runTogether() {
  const [, model, type, shape] = TRACKERS[0];
  const { session, read } = await prepare(model, type, shape, "webgpu");
  await read();
  let counting = true;
  let reads = 0;
  const camera = countPictures(lookForMotion()).finally(() => (counting = false));
  while (counting) {
    await read();
    reads += 1;
  }
  const pictures = await camera;
  await session.release();
  return `camera ${pictures}, tracker ${Math.round(reads / COUNT_SECONDS)} a second`;
}

async function timeTensorflow() {
  await tf.setBackend("webgl");
  const model = await tf.loadGraphModel(MOVENET, { fromTFHub: true });
  const spent = await median(async () => {
    const answer = tf.tidy(() => model.execute(tf.zeros([1, 192, 192, 3], "int32")));
    await answer.data();
    answer.dispose();
  });
  return words(spent);
}

async function run() {
  at("run").hidden = true;
  results.length = 0;
  note(navigator.userAgent.replace(/^.*?\(/, "("));
  note(`Before: ${screenNow()}`);
  await attempt("Sideways", goSideways);
  await attempt("Camera", openCamera);
  note(`After the camera: ${screenNow()}`);
  await attempt("Camera alone", () => countPictures(() => {}));
  await attempt("Camera with motion check", () => countPictures(lookForMotion()));
  await attempt("Camera and RTMPose small together", runTogether);
  video.srcObject?.getTracks().forEach((track) => track.stop());
  await attempt("WebGPU", describeGraphics);
  for (const [name, model, type, shape] of TRACKERS) await attempt(`${name}, WebGPU`, () => timeOnnx(model, type, shape, "webgpu"));
  await attempt("MoveNet Lightning, TensorFlow WebGL", timeTensorflow);
  await attempt("RTMPose small, processor only", () => timeOnnx(TRACKERS[0][1], "float32", TRACKERS[0][3], "wasm"));
  note("Done");
  at("copy").hidden = false;
}

async function copy() {
  await navigator.clipboard.writeText(results.join("\n"));
  at("copy").textContent = "Copied";
}

at("run").addEventListener("click", run);
at("copy").addEventListener("click", copy);
