import { createBody } from "./body.js";
import { createWatcher } from "./watcher.js";

const CAMERA = { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
const CLOSEUP_WIDTH = 0.09;
const ROOM_AROUND_BODY = 1.25;

const at = (id) => document.getElementById(id);
const phone = at("phone");
const picture = at("picture");
const video = at("video");
const lineMarks = [...document.querySelectorAll(".line")];
const crossingPictures = [...document.querySelectorAll("#crossings canvas")];

const lines = [0.2, 0.8];
const speed = { taken: 0, read: 0, reading: 0 };
let drag = null;
let saved = [];
let reading = false;
let watcher;
let audio;

function showLines() {
  lineMarks.forEach((mark, line) => (mark.style.left = `${lines[line] * 100}%`));
}

function drawAround(canvas, source, line, middle, across) {
  const pen = canvas.getContext("2d");
  const down = (across * canvas.height) / canvas.width;
  const left = lines[line] * video.videoWidth - across / 2;
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(source, left, middle - down / 2, across, down, 0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#ffd23f";
  pen.fillRect(canvas.width / 2 - 2, 0, 4, canvas.height);
}

function drawCloseup() {
  drawAround(at("closeup"), video, drag.line, drag.down * video.videoHeight, CLOSEUP_WIDTH * video.videoWidth);
}

function drawCrossing({ line, box }, source) {
  const canvas = crossingPictures[lines[line] < lines[1 - line] ? 0 : 1];
  const across = (ROOM_AROUND_BODY * (box.bottom - box.top) * canvas.width) / canvas.height;
  drawAround(canvas, source, line, (box.top + box.bottom) / 2, across);
}

function placeOf(touch) {
  const { left, top, width, height } = picture.getBoundingClientRect();
  return { across: (touch.clientX - left) / width, down: (touch.clientY - top) / height };
}

function pickUp(touch) {
  const { across, down } = placeOf(touch);
  const line = Math.abs(lines[0] - across) < Math.abs(lines[1] - across) ? 0 : 1;
  drag = { line, grip: lines[line] - across, down };
  picture.setPointerCapture(touch.pointerId);
  phone.classList.add("dragging");
  at("closeup").hidden = false;
  drawCloseup();
}

function move(touch) {
  if (!drag) return;
  const { across, down } = placeOf(touch);
  lines[drag.line] = Math.min(1, Math.max(0, across + drag.grip));
  drag.down = down;
  startOver();
  showLines();
  drawCloseup();
}

function letGo() {
  drag = null;
  phone.classList.remove("dragging");
  at("closeup").hidden = true;
}

function beep() {
  const tone = audio.createOscillator();
  tone.frequency.value = 1000;
  tone.connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.15);
}

function say(words) {
  const speech = new SpeechSynthesisUtterance(words);
  speech.lang = "en-US";
  speechSynthesis.cancel();
  speechSynthesis.speak(speech);
}

function report(event, source) {
  if (event.inward) lineMarks.forEach((mark) => mark.classList.remove("crossed"));
  lineMarks[event.line].classList.add("crossed");
  drawCrossing(event, source);
  if (event.time === null) return beep();
  const words = event.time.toFixed(2);
  say(words);
  at("time").textContent = words;
  const entry = document.createElement("li");
  entry.textContent = words;
  at("times").prepend(entry);
}

function startOver() {
  saved = [];
  watcher.reset();
}

async function readSaved() {
  if (reading) return;
  reading = true;
  while (saved.length) {
    const from = saved;
    const { seconds, busy, copy } = from.shift();
    const source = await copy;
    const began = performance.now();
    const { seen, events } = await watcher.read(source, video.videoWidth, seconds, busy);
    if (source) {
      speed.read += 1;
      speed.reading += performance.now() - began;
    }
    if (from === saved) {
      at("status").textContent = seen ? "I see you" : "Ready. Nobody at the lines";
      events.forEach((event) => report(event, source));
    } else watcher.reset();
    source?.close();
  }
  reading = false;
}

async function copyOf(frame) {
  const copy = await createImageBitmap(frame);
  frame.close();
  return copy;
}

function watch() {
  const frame = new VideoFrame(video);
  const seconds = frame.timestamp / 1e6;
  const busy = watcher.linesBusy(frame, video.videoWidth, video.videoHeight, seconds);
  const needed = busy.some(Boolean);
  saved.push({ seconds, busy, copy: needed ? copyOf(frame) : null });
  if (!needed) frame.close();
  speed.taken += 1;
  readSaved();
  if (drag) drawCloseup();
  video.requestVideoFrameCallback(watch);
}

function showSpeed() {
  const tracker = speed.read ? `, tracker ${Math.round((1000 * speed.read) / speed.reading)}` : "";
  at("speed").textContent = `Pictures a second: camera ${speed.taken}${tracker}`;
  speed.taken = 0;
}

async function fillScreen() {
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  await screen.orientation.lock("landscape-primary");
}

async function openCamera() {
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: CAMERA });
  await video.play();
  picture.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
}

function keepScreenOn() {
  if (!document.hidden) navigator.wakeLock.request("screen").catch(console.warn);
}

async function start() {
  audio = new AudioContext();
  at("start").disabled = true;
  at("start").textContent = "Loading";
  await fillScreen().catch(console.warn);
  await openCamera();
  watcher = createWatcher(lines, await createBody());
  at("welcome").hidden = true;
  say("Ready");
  keepScreenOn();
  document.addEventListener("visibilitychange", keepScreenOn);
  setInterval(showSpeed, 1000);
  video.requestVideoFrameCallback(watch);
}

function explain(problem) {
  at("start").disabled = false;
  at("start").textContent = "Try again";
  at("help").textContent = `It could not start: ${problem.message}`;
}

showLines();
at("start").addEventListener("click", () => start().catch(explain));
picture.addEventListener("pointerdown", pickUp);
picture.addEventListener("pointermove", move);
picture.addEventListener("lostpointercapture", letGo);
