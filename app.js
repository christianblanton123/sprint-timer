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
let taken = 0;
let drag = null;
let watcher;
let audio;

function showLines() {
  lineMarks.forEach((mark, line) => (mark.style.left = `${lines[line] * 100}%`));
}

function drawAround(canvas, source, place, middle, across) {
  const pen = canvas.getContext("2d");
  const down = (across * canvas.height) / canvas.width;
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(source, place - across / 2, middle - down / 2, across, down, 0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#ffd23f";
  pen.fillRect(canvas.width / 2 - 2, 0, 4, canvas.height);
}

function drawCloseup() {
  drawAround(at("closeup"), video, lines[drag.line] * video.videoWidth, drag.down * video.videoHeight, CLOSEUP_WIDTH * video.videoWidth);
}

function drawCrossing(line, { box, left, picture: source }) {
  const canvas = crossingPictures[lines[line] < lines[1 - line] ? 0 : 1];
  const across = (ROOM_AROUND_BODY * (box.bottom - box.top) * canvas.width) / canvas.height;
  drawAround(canvas, source, lines[line] * video.videoWidth - left, (box.top + box.bottom) / 2, across);
}

function nameLines(start) {
  lineMarks.forEach((mark, line) => (mark.querySelector("b").textContent = line === start ? "Start" : "Finish"));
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
  watcher.reset();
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

function report({ line, crossing, inward, time }) {
  at("status").textContent = "Ready";
  if (!crossing) return;
  if (inward) {
    nameLines(line);
    lineMarks.forEach((mark) => mark.classList.remove("crossed"));
  }
  lineMarks[line].classList.add("crossed");
  drawCrossing(line, crossing.closest);
  if (time === null) return beep();
  const words = time.toFixed(2);
  say(words);
  at("time").textContent = words;
  const entry = document.createElement("li");
  entry.textContent = words;
  at("times").prepend(entry);
}

function watch() {
  const frame = new VideoFrame(video);
  const moving = watcher.look(frame, video.videoWidth, video.videoHeight, frame.timestamp / 1e6);
  frame.close();
  if (moving) at("status").textContent = "Something is moving at a line";
  taken += 1;
  if (drag) drawCloseup();
  video.requestVideoFrameCallback(watch);
}

function showSpeed() {
  at("speed").textContent = `Camera: ${taken} pictures a second`;
  taken = 0;
}

async function turn() {
  if (document.fullscreenElement) return document.exitFullscreen();
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  await screen.orientation.lock("landscape-primary");
}

function nameButton() {
  at("turn").textContent = document.fullscreenElement ? "Leave full screen" : "Full screen, sideways";
}

function fitPicture() {
  picture.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  watcher?.reset();
}

async function openCamera() {
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: CAMERA });
  await video.play();
}

function keepScreenOn() {
  if (!document.hidden) navigator.wakeLock.request("screen").catch(console.warn);
}

async function start() {
  audio = new AudioContext();
  at("start").disabled = true;
  at("start").textContent = "Loading";
  await openCamera();
  watcher = createWatcher(lines, await createBody(), report);
  at("welcome").hidden = true;
  phone.hidden = false;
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

nameLines(0);
showLines();
at("start").addEventListener("click", () => start().catch(explain));
at("turn").addEventListener("click", () => turn().catch(console.warn));
document.addEventListener("fullscreenchange", nameButton);
video.addEventListener("resize", fitPicture);
picture.addEventListener("pointerdown", pickUp);
picture.addEventListener("pointermove", move);
picture.addEventListener("lostpointercapture", letGo);
