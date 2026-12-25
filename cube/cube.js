"use strict";

const $ = selector => document.querySelector(selector);
const board = $("#board");
const input = $("#entry");
const form = $("form");
const lines = [[0,1,2], [3,4,5], [6,7,8], [0,3,6], [1,4,7], [2,5,8]];
const rowChevrons = document.querySelector(".row-chevrons");
const columnChevrons = document.querySelector(".column-chevrons");
const cells = Array.from({length: 9}, () => {
  const cell = document.createElement("div");
  cell.className = "tile";
  return board.appendChild(cell);
});
for (let i=0;i<3;i++) {
  for (const [container, glyph, axis] of [
    [rowChevrons, "›", "row"],
    [columnChevrons, "⌄", "column"],
  ]) {
    const set = document.createElement("span");
    set.className = "chevron-set " + axis;
    for (let j=0;j<3;j++) {
      const chevron = document.createElement("span");
      chevron.className = "chevron";
      chevron.textContent = glyph;
      set.append(chevron);
    }
    container.append(set);
  }
}
const used = new Set();
const frequency = new Map();

// Favor triples with many short answers so the board stays approachable.
for (const word of enableSet) {
  if (word.length < 4) continue;
  const parts = new Set();
  for (let i = 0; i <= word.length - 3; i++) parts.add(word.slice(i, i + 3));
  for (const part of parts) {
    frequency.set(part, (frequency.get(part) || 0) + 1);
  }
}
const triples = [...frequency.keys()].sort((a,b) => frequency.get(b) - frequency.get(a));
for (const word of longWords) enableSet.add(word);

const examples = "start light bread smile green dream cloud heart plant rain train water night stone beach music house honey chair clean orange sleep black fresh star garden snow power spring summer".split(" ");
const openings = examples.filter(word => enableSet.has(word) && frequency.get(word.slice(0,3)) >= 20);
let letters, random;
let deadline = 0;
let timer;
let moving = false;
let resting = -1;

function readLine(line, grid = letters) {
  return line.map(i => grid[i]).join("");
}

function dailyBoard(day) {
  const pick = new Math.seedrandom("cube:board:" + day);
  const example = openings[Math.floor(pick() * openings.length)];
  const first = example.slice(0, 3);
  // Only accept six different lines with at least 20 distinct 4–7 letter answers each.
  const common = triples.slice(0, 600).filter(part => frequency.get(part) >= 20);
  for (let attempt = 0; attempt < 100; attempt++) {
    const second = common[Math.floor(pick() * common.length)];
    const offset = Math.floor(pick() * common.length);
    for (let i = 0; i < common.length; i++) {
      const grid = [...first + second + common[(offset + i) % common.length]];
      const parts = lines.map(line => readLine(line, grid));
      if (new Set(parts).size === 6 && parts.every(part => frequency.get(part) >= 20)) {
        return {grid, example};
      }
    }
  }
  // Known playable board if the bounded search runs out of candidates.
  return {grid: [..."staireder"], example: "start"};
}

function resetBoard() {
  const day = new Date().toISOString().slice(0, 10);
  const {grid, example} = dailyBoard(day);
  letters = grid;
  random = new Math.seedrandom("cube:moves:" + day);
  const part = example.slice(0, 3).toUpperCase();
  const exampleDisplay = $("#example");
  if (exampleDisplay) {
    exampleDisplay.innerHTML = `<b>${part}</b> → <b>${part}</b>${example.slice(3).toUpperCase()}`;
  }
  draw();
}

function replacement(index) {
  const line = lines[index];
  const old = readLine(line);
  const crosses = index < 3 ? lines.slice(3) : lines.slice(0,3);
  const options = [];
  const grid = letters.slice();
  for (const part of triples) {
    if (part === old) continue;
    line.forEach((i,j) => grid[i] = part[j]);
    const counts = crosses.map(cross => frequency.get(readLine(cross, grid)) || 0);
    if (counts.includes(0) || new Set(lines.map(l => readLine(l, grid))).size < 6) continue;
    options.push({part, weight: Math.min(frequency.get(part), ...counts)});
    if (options.length === 100) break;
  }
  options.sort((a,b) => b.weight - a.weight);
  // When a crossing is unusually restrictive, keep the new line playable.
  const choice = options[Math.floor(random() * Math.min(24, options.length))];
  return choice ? choice.part : triples.find(part => part !== old);
}

function draw() {
  cells.forEach((cell,i) => cell.textContent = letters[i].toUpperCase());
}

function match(word) {
  return lines.findIndex((line,i) => i !== resting && word.includes(readLine(line)));
}

function restLine(index) {
  resting = index;
  cells.forEach((cell,i) => cell.classList.toggle("resting", !!lines[index]?.includes(i)));
  rowChevrons.querySelectorAll(".chevron-set").forEach((set,i) => {
    set.classList.toggle("disabled", index === i);
  });
  columnChevrons.querySelectorAll(".chevron-set").forEach((set,i) => {
    set.classList.toggle("disabled", index === i + 3);
  });
}

function lineName(index) {
  return index < 3 ? "Row " + (index + 1) : "Column " + (index - 2);
}

function highlight(index) {
  cells.forEach((cell,i) => cell.classList.toggle("match", !!lines[index]?.includes(i)));
}

function playCue(name) {
  try {
    const context = new AudioContext({latencyHint:"interactive"});
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    const notes = name === "correct" ? [587, 784] : name === "wrong" ? [247, 196] : [330, 247, 165];
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(notes[0], now);
    notes.slice(1).forEach((note,i) => oscillator.frequency.setValueAtTime(note, now + (i+1)*.075));
    gain.gain.setValueAtTime(.0001,now);
    gain.gain.exponentialRampToValueAtTime(.12,now+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,now+notes.length*.075);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now+notes.length*.075+.01);
    oscillator.onended=()=>context.close();
  } catch {}
}

function reject(text) {
  playCue("wrong");
  message(text, true);
  input.value = "";
  highlight(-1);
  input.focus({preventScroll:true});
}

function message(text, error = false) {
  $("#message").classList.toggle("error", error);
  $("#message").textContent = text;
}

async function shift(index) {
  const line = lines[index];
  const part = replacement(index);
  const direction = index < 3 ? "translateX" : "translateY";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animate = (from, to) => Promise.all(line.map(i => cells[i].animate(
    [{transform: direction + "(" + from + "%)"}, {transform: direction + "(" + to + "%)"}],
    {duration: 165, easing: "ease-in-out"}
  ).finished));

  moving = true;
  if (!reduced) await animate(0, 330);
  line.forEach((i,j) => letters[i] = part[j]);
  draw();
  restLine(-1);
  highlight(-1);
  if (!reduced) await animate(-330, 0);
  restLine(deadline ? index : -1);
  moving = false;
  highlight(match(input.value.trim().toLowerCase()));
  $("#again").disabled = false;
}

function tick() {
  const ms = Math.max(0, deadline - performance.now());
  const seconds = Math.ceil(ms / 1000);
  $("#clock").textContent = seconds === 60 ? "1:00" : "0:" + String(seconds).padStart(2,"0");
  $("#progress").style.transform = "scaleX(" + ms / 60000 + ")";
  document.body.classList.toggle("urgent", seconds <= 10);
  if (ms > 0) return;
  clearInterval(timer);
  deadline = 0;
  window.visualViewport?.removeEventListener("resize", fitRound);
  window.visualViewport?.removeEventListener("scroll", fitRound);
  document.body.classList.remove("playing");
  playCue("gameOver");
  restLine(-1);
  input.blur();
  input.value = "";
  form.hidden = true;
  highlight(-1);
  message("");
  $("#summary").textContent = used.size + (used.size === 1 ? " word" : " words") + " in 60 seconds";
  $("#again").disabled = moving;
  $("#results").hidden = false;
  $("#again").focus({preventScroll:true});
}

// Phone keyboards can pan the visible viewport without resizing the page.
function fitRound() {
  const view = window.visualViewport;
  const style = document.querySelector("main").style;
  style.setProperty("--view-height", (view?.height ?? innerHeight) + "px");
  style.setProperty("--view-top", (view?.offsetTop ?? 0) + "px");
}

function start() {
  if (deadline || moving) return;
  resetBoard();
  $("#share-status").textContent = "";
  restLine(-1);
  used.clear();
  $("#history").replaceChildren();
  $("#score").textContent = "0";
  $("#intro").hidden = $("#results").hidden = true;
  fitRound();
  window.visualViewport?.addEventListener("resize", fitRound);
  window.visualViewport?.addEventListener("scroll", fitRound);
  document.body.classList.add("playing");
  form.hidden = false;
  highlight(-1);
  input.focus({preventScroll:true});
  message("Use a row → or column ↓");
  deadline = performance.now() + 60000;
  tick();
  timer = setInterval(tick, 100);
}

input.addEventListener("input", () => {
  if (!moving) highlight(match(input.value.trim().toLowerCase()));
  message("");
});

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!deadline) return;
  if (performance.now() >= deadline) return tick();
  input.focus({preventScroll:true});
  if (moving) return reject("Wait for the new letters, then submit again.");
  const word = input.value.trim().toLowerCase();
  const index = match(word);
  if (used.has(word)) return reject("Already scored. Try another word.");
  if (index < 0 && resting >= 0 && word.includes(readLine(lines[resting]))) {
    return reject(lineName(resting) + " is resting. Score on another line first.");
  }
  if (index < 0) return reject("Include all three letters in order, together.");
  if (!enableSet.has(word)) return reject("That word isn’t in the dictionary.");

  playCue("correct");
  used.add(word);
  $("#score").textContent = used.size;
  const item = document.createElement("li");
  item.textContent = word.toUpperCase();
  $("#history").prepend(item);
  input.value = "";
  message("+1 · " + item.textContent + " · " + lineName(index) + " rests this turn");
  highlight(index);
  shift(index);
});

$("#share").onclick = async () => {
  const status = $("#share-status");
  const now = new Date();
  const date = String(now.getUTCMonth() + 1).padStart(2, "0") + "/" + String(now.getUTCDate()).padStart(2, "0");
  const words = $("#score").textContent;
  const text = `I found ${words} words in CUBE ${date}`;
  const url = "https://playrouletter.com/cube.html";
  status.textContent = "";
  const result = text + "\n" + url;
  try {
    await navigator.clipboard.writeText(result);
    status.textContent = "Score and link copied!";
  } catch {
    status.textContent = result;
  }
};

$("#start").onclick = $("#again").onclick = start;
$("#help").onclick = () => $("dialog").showModal();
$("#close").onclick = () => $("dialog").close();
$("dialog").onclose = () => { if (deadline) input.focus({preventScroll:true}); };
resetBoard();
highlight(0);
