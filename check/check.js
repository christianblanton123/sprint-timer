import { createMotion } from "../motion.js";

const CAMERA = { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } };
const RATES = [30, 60];
const RUNS = 15;
const COUNT_SECONDS = 3;

const at = (id) => document.getElementById(id);
const video = at("video");
const results = [];

function note(line) {
  results.push(line);
  at("results").textContent = results.join("\n");
}

async function attempt(name, work) {
  at("now").textContent = `Testing: ${name}`;
  try {
    note(`${name}: ${await work()}`);
    return true;
  } catch (problem) {
    note(`${name}: failed, ${problem.message}`);
    return false;
  }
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

async function openCamera(rate) {
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { ...CAMERA, frameRate: { ideal: rate } } });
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

async function timeTensorflow() {
  await tf.setBackend("webgl");
  const model = await tf.loadGraphModel("../vendor/movenet/model.json");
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
  await attempt("MoveNet Lightning", timeTensorflow);
  for (const rate of RATES) {
    if (!(await attempt(`Camera asked for ${rate}`, () => openCamera(rate)))) continue;
    await attempt("Camera alone", () => countPictures(() => {}));
    await attempt("Camera with motion check", () => countPictures(lookForMotion()));
    video.srcObject.getTracks().forEach((track) => track.stop());
  }
  at("now").textContent = "Finished. Copy the results and paste them in the chat.";
  at("copy").hidden = false;
}

async function copy() {
  await navigator.clipboard.writeText(results.join("\n"));
  at("copy").textContent = "Copied";
}

at("run").addEventListener("click", run);
at("copy").addEventListener("click", copy);
