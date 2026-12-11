const mount = document.querySelector("#scene");
const canvas = document.createElement("canvas");
canvas.setAttribute("aria-label", "NEON BREACH 3Dアリーナ");
mount.appendChild(canvas);
const ctx = canvas.getContext("2d");
const overlay = document.querySelector("#overlay");
const startButton = document.querySelector("#start-button");
const overlayTitle = document.querySelector("#overlay-title");
const overlayCopy = document.querySelector("#overlay-copy");
const waveLabel = document.querySelector("#wave");
const scoreLabel = document.querySelector("#score");
const healthLabel = document.querySelector("#health-number");
const healthBar = document.querySelector("#health-bar");
const ammoLabel = document.querySelector("#ammo");
const reserveLabel = document.querySelector("#reserve");
const reloadLabel = document.querySelector("#reload-label");
const bestLabel = document.querySelector("#best-score");
const waveBanner = document.querySelector("#wave-banner");
const hitMarker = document.querySelector("#hit-marker");

const MAP = [
  "#####################",
  "#...................#",
  "#...##.........##...#",
  "#...##.........##...#",
  "#...................#",
  "#.....##.....##.....#",
  "#.....##.....##.....#",
  "#...................#",
  "#..##...........##..#",
  "#..##...........##..#",
  "#...................#",
  "#.....##.....##.....#",
  "#.....##.....##.....#",
  "#...................#",
  "#...##.........##...#",
  "#...##.........##...#",
  "#...................#",
  "#...................#",
  "#...................#",
  "#...................#",
  "#####################",
];
const MAP_SIZE = MAP.length;
const FOV = Math.PI / 2.8;
const HALF_FOV = FOV / 2;
const player = { x: 10.5, y: 10.5, angle: -Math.PI / 2, health: 100, score: 0, ammo: 12, reserve: 72, wave: 0, speed: 3.8 };
const enemies = [];
const keys = new Set();
const depthBuffer = [];
const stickInput = { x: 0, y: 0 };
let active = false;
let gameOver = false;
let reloading = false;
let reloadTimer = 0;
let waveTimer = 0;
let shotCooldown = 0;
let muzzleTimer = 0;
let bannerTimer = 0;
let damageFlash = 0;
let walkTime = 0;
let lastFrame = 0;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const formatScore = (value) => String(value).padStart(6, "0");
const wrapAngle = (angle) => {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
};

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(innerWidth * ratio);
  canvas.height = Math.round(innerHeight * ratio);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function isWall(x, y) {
  const cell = MAP[Math.floor(y)]?.[Math.floor(x)];
  return cell !== ".";
}

function lineOfSight(x, y, angle, maxDistance) {
  for (let distance = 0.1; distance < maxDistance; distance += 0.08) {
    if (isWall(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance)) return distance;
  }
  return maxDistance;
}

function castRay(angle) {
  const rayX = Math.cos(angle);
  const rayY = Math.sin(angle);
  let mapX = Math.floor(player.x);
  let mapY = Math.floor(player.y);
  const deltaX = Math.abs(1 / (rayX || 0.00001));
  const deltaY = Math.abs(1 / (rayY || 0.00001));
  const stepX = rayX < 0 ? -1 : 1;
  const stepY = rayY < 0 ? -1 : 1;
  let sideX = (rayX < 0 ? player.x - mapX : mapX + 1 - player.x) * deltaX;
  let sideY = (rayY < 0 ? player.y - mapY : mapY + 1 - player.y) * deltaY;
  let side = 0;
  let distance = 0;
  while (distance < 32) {
    if (sideX < sideY) {
      sideX += deltaX;
      mapX += stepX;
      side = 0;
      distance = sideX - deltaX;
    } else {
      sideY += deltaY;
      mapY += stepY;
      side = 1;
      distance = sideY - deltaY;
    }
    if (MAP[mapY]?.[mapX] !== ".") break;
  }
  distance = Math.max(0.001, distance * Math.cos(angle - player.angle));
  const hitX = player.x + rayX * distance;
  const hitY = player.y + rayY * distance;
  const edge = side === 0 ? hitY - Math.floor(hitY) : hitX - Math.floor(hitX);
  return { distance, side, edge };
}

function randomSpawn() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 6 + Math.random() * 3.5;
    const x = player.x + Math.cos(angle) * distance;
    const y = player.y + Math.sin(angle) * distance;
    if (!isWall(x, y)) return { x, y };
  }
  return { x: 2.5, y: 2.5 };
}

function spawnEnemy() {
  enemies.push({ ...randomSpawn(), health: 100, attack: 1 + Math.random(), speed: 0.5 + Math.min(player.wave, 6) * 0.045, phase: Math.random() * 8 });
}

function showBanner(text) {
  waveBanner.textContent = text;
  waveBanner.classList.add("visible");
  bannerTimer = 2.2;
}

function startWave() {
  player.wave += 1;
  waveLabel.textContent = String(player.wave).padStart(2, "0");
  const count = Math.min(3 + player.wave * 2, 18);
  for (let i = 0; i < count; i += 1) spawnEnemy();
  showBanner(`WAVE ${String(player.wave).padStart(2, "0")}  //  ${count} HOSTILES`);
}

function updateHud() {
  healthLabel.textContent = String(Math.ceil(player.health));
  healthBar.style.width = `${player.health}%`;
  healthBar.style.background = player.health <= 30 ? "#ff4c8b" : "";
  document.querySelector(".status-dot").style.background = player.health <= 30 ? "#ff4c8b" : "";
  ammoLabel.textContent = String(player.ammo).padStart(2, "0");
  reserveLabel.textContent = String(player.reserve).padStart(2, "0");
  scoreLabel.textContent = formatScore(player.score);
}

function beginReload() {
  if (!active || reloading || player.ammo === 12 || player.reserve <= 0) return;
  reloading = true;
  reloadTimer = 1.25;
  reloadLabel.textContent = " // RELOADING";
}

function shoot() {
  if (!active || reloading || shotCooldown > 0) return;
  if (player.ammo <= 0) {
    beginReload();
    return;
  }
  player.ammo -= 1;
  shotCooldown = 0.2;
  muzzleTimer = 0.09;
  const target = enemies
    .map((enemy) => ({ enemy, distance: Math.hypot(enemy.x - player.x, enemy.y - player.y), angle: Math.atan2(enemy.y - player.y, enemy.x - player.x) }))
    .filter((entry) => Math.abs(wrapAngle(entry.angle - player.angle)) < 0.075 && entry.distance < lineOfSight(player.x, player.y, entry.angle, 32))
    .sort((a, b) => a.distance - b.distance)[0];
  if (target) {
    target.enemy.health -= 55;
    hitMarker.classList.remove("show");
    void hitMarker.offsetWidth;
    hitMarker.classList.add("show");
    if (target.enemy.health <= 0) {
      enemies.splice(enemies.indexOf(target.enemy), 1);
      player.score += 100 + player.wave * 15;
    }
  }
  updateHud();
  if (player.ammo === 0 && player.reserve > 0) beginReload();
}

function endGame() {
  active = false;
  gameOver = true;
  document.exitPointerLock?.();
  const best = Math.max(Number(localStorage.getItem("neon-breach-best") || 0), player.score);
  localStorage.setItem("neon-breach-best", String(best));
  bestLabel.textContent = formatScore(best);
  overlayTitle.innerHTML = "RUN<br /><em>ENDED</em>";
  overlayCopy.innerHTML = `スコア <b>${formatScore(player.score)}</b> — ${player.wave} ウェーブを突破。<br />もう一度挑戦するか？`;
  startButton.innerHTML = '再挑戦 <span>→</span>';
  overlay.classList.remove("hidden");
}

function resetGame() {
  enemies.length = 0;
  player.x = 10.5;
  player.y = 10.5;
  player.angle = -Math.PI / 2;
  player.health = 100;
  player.score = 0;
  player.ammo = 12;
  player.reserve = 72;
  player.wave = 0;
  reloading = false;
  reloadLabel.textContent = "";
  gameOver = false;
  updateHud();
  startWave();
}

function startGame() {
  if (gameOver || player.wave === 0) resetGame();
  active = true;
  overlay.classList.add("hidden");
  if (innerWidth > 1024 && !matchMedia("(any-pointer: coarse)").matches) canvas.requestPointerLock?.();
}

function renderWorld(width, height) {
  const horizon = height * 0.51;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#0b1321");
  sky.addColorStop(1, "#243344");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon);
  const ground = ctx.createLinearGradient(0, horizon, 0, height);
  ground.addColorStop(0, "#25303d");
  ground.addColorStop(1, "#070b12");
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon, width, height - horizon);

  const columns = Math.min(Math.ceil(width), 900);
  const strip = width / columns;
  depthBuffer.length = columns;
  for (let i = 0; i < columns; i += 1) {
    const angle = player.angle - HALF_FOV + ((i + 0.5) / columns) * FOV;
    const hit = castRay(angle);
    depthBuffer[i] = hit.distance;
    const wallHeight = Math.min(height * 2, (height * 0.92) / hit.distance);
    const top = horizon - wallHeight / 2;
    const shade = clamp(1.05 - hit.distance / 19 - hit.side * 0.14, 0.16, 0.92);
    const band = Math.floor(hit.edge * 8) % 4 === 0 ? 1.1 : 1;
    const red = Math.round(31 * shade * band);
    const green = Math.round(63 * shade * band);
    const blue = Math.round(83 * shade * band);
    ctx.fillStyle = `rgb(${red},${green},${blue})`;
    ctx.fillRect(i * strip, top, strip + 1, wallHeight);
    if (hit.edge < 0.025 || hit.edge > 0.975) {
      ctx.fillStyle = `rgba(97,244,227,${0.38 * shade})`;
      ctx.fillRect(i * strip, top, strip + 1, wallHeight);
    }
    ctx.fillStyle = `rgba(121,242,231,${0.07 * shade})`;
    ctx.fillRect(i * strip, top, strip + 1, Math.max(1, wallHeight * 0.018));
  }

  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = "#80ded8";
  ctx.lineWidth = 1;
  const perspective = height / 2;
  for (let i = 1; i < 13; i += 1) {
    const y = horizon + (i * i * perspective) / 160;
    if (y < height) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  ctx.restore();

  const visible = enemies
    .map((enemy) => ({ enemy, dx: enemy.x - player.x, dy: enemy.y - player.y, distance: Math.hypot(enemy.x - player.x, enemy.y - player.y) }))
    .sort((a, b) => b.distance - a.distance);
  for (const entry of visible) drawEnemy(entry, width, height, horizon, columns);
  drawWeapon(width, height);
  if (damageFlash > 0) {
    ctx.fillStyle = `rgba(255,35,86,${damageFlash * 0.45})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawEnemy(entry, width, height, horizon, columns) {
  const angle = wrapAngle(Math.atan2(entry.dy, entry.dx) - player.angle);
  if (Math.abs(angle) > HALF_FOV + 0.15 || entry.distance < 0.25) return;
  const screenX = width * (0.5 + angle / FOV);
  const size = Math.min(height * 1.2, (height * 0.78) / entry.distance);
  const radius = Math.max(2, size * 0.2);
  const column = clamp(Math.floor((screenX / width) * columns), 0, columns - 1);
  if (depthBuffer[column] < entry.distance - 0.3) return;
  const bob = Math.sin(performance.now() * 0.004 + entry.enemy.phase) * size * 0.025;
  const centerY = horizon + size * 0.14 + bob;
  const bodyY = centerY - size * 0.15;
  const glow = ctx.createRadialGradient(screenX, bodyY, 1, screenX, bodyY, radius * 2.1);
  glow.addColorStop(0, "rgba(255,67,133,.34)");
  glow.addColorStop(1, "rgba(255,67,133,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(screenX, bodyY, radius * 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#182430";
  ctx.strokeStyle = "#a92961";
  ctx.lineWidth = Math.max(1, size * 0.035);
  ctx.beginPath();
  ctx.moveTo(screenX - radius * 0.65, centerY + size * 0.28);
  ctx.lineTo(screenX - radius * 0.43, centerY - size * 0.23);
  ctx.lineTo(screenX, centerY - size * 0.42);
  ctx.lineTo(screenX + radius * 0.43, centerY - size * 0.23);
  ctx.lineTo(screenX + radius * 0.65, centerY + size * 0.28);
  ctx.lineTo(screenX, centerY + size * 0.43);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ff477d";
  ctx.shadowColor = "#ff3975";
  ctx.shadowBlur = Math.min(24, size * 0.2);
  ctx.fillRect(screenX - radius * 0.44, bodyY - size * 0.035, radius * 0.88, Math.max(2, size * 0.055));
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#62f4e3";
  ctx.beginPath();
  ctx.arc(screenX, centerY + size * 0.08, Math.max(2, size * 0.075), 0, Math.PI * 2);
  ctx.fill();

  const barWidth = radius * 1.5;
  ctx.fillStyle = "rgba(5,9,15,.8)";
  ctx.fillRect(screenX - barWidth / 2, centerY - size * 0.56, barWidth, Math.max(2, size * 0.035));
  ctx.fillStyle = "#ff477d";
  ctx.fillRect(screenX - barWidth / 2, centerY - size * 0.56, barWidth * clamp(entry.enemy.health / 100, 0, 1), Math.max(2, size * 0.035));
}

function drawWeapon(width, height) {
  const sway = active && keys.size ? Math.sin(walkTime * 10) * 6 : Math.sin(performance.now() * 0.0015) * 1.5;
  const recoil = muzzleTimer > 0 ? 13 : 0;
  const x = width * 0.68 + sway;
  const y = height + 18 + recoil;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#101923";
  ctx.strokeStyle = "#587182";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-44, 5);
  ctx.lineTo(-35, -72);
  ctx.lineTo(-14, -93);
  ctx.lineTo(45, -88);
  ctx.lineTo(54, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#273b4b";
  ctx.fillRect(-24, -77, 52, 48);
  ctx.fillStyle = "#111923";
  ctx.fillRect(-9, -122, 18, 54);
  ctx.fillStyle = "#52efd9";
  ctx.shadowColor = "#52efd9";
  ctx.shadowBlur = 14;
  ctx.fillRect(-17, -84, 34, 5);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#1c2a36";
  ctx.beginPath();
  ctx.moveTo(-10, -31);
  ctx.lineTo(12, -30);
  ctx.lineTo(26, 13);
  ctx.lineTo(-17, 15);
  ctx.closePath();
  ctx.fill();
  if (muzzleTimer > 0) {
    ctx.fillStyle = `rgba(111,255,234,${muzzleTimer * 8})`;
    ctx.beginPath();
    ctx.moveTo(0, -135);
    ctx.lineTo(-17, -158);
    ctx.lineTo(0, -151);
    ctx.lineTo(14, -169);
    ctx.lineTo(11, -138);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function update(delta) {
  if (!active) return;
  shotCooldown = Math.max(0, shotCooldown - delta);
  muzzleTimer = Math.max(0, muzzleTimer - delta);
  if (bannerTimer > 0) {
    bannerTimer -= delta;
    if (bannerTimer <= 0) waveBanner.classList.remove("visible");
  }
  damageFlash = Math.max(0, damageFlash - delta);
  if (reloading) {
    reloadTimer -= delta;
    if (reloadTimer <= 0) {
      const loaded = Math.min(12 - player.ammo, player.reserve);
      player.ammo += loaded;
      player.reserve -= loaded;
      reloading = false;
      reloadLabel.textContent = "";
      updateHud();
    }
  }

  const forwardX = Math.cos(player.angle);
  const forwardY = Math.sin(player.angle);
  const rightX = -forwardY;
  const rightY = forwardX;
  let moveX = 0;
  let moveY = 0;
  if (keys.has("KeyW")) { moveX += forwardX; moveY += forwardY; }
  if (keys.has("KeyS")) { moveX -= forwardX; moveY -= forwardY; }
  if (keys.has("KeyD")) { moveX += rightX; moveY += rightY; }
  if (keys.has("KeyA")) { moveX -= rightX; moveY -= rightY; }
  moveX += rightX * stickInput.x - forwardX * stickInput.y;
  moveY += rightY * stickInput.x - forwardY * stickInput.y;
  if (moveX || moveY) {
    const magnitude = Math.hypot(moveX, moveY);
    const sprint = keys.has("Space") ? 1.55 : 1;
    const stepX = (moveX / magnitude) * player.speed * sprint * delta;
    const stepY = (moveY / magnitude) * player.speed * sprint * delta;
    if (!isWall(player.x + stepX + Math.sign(stepX) * 0.18, player.y)) player.x += stepX;
    if (!isWall(player.x, player.y + stepY + Math.sign(stepY) * 0.18)) player.y += stepY;
    walkTime += delta;
  }

  for (const enemy of [...enemies]) {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    enemy.phase += delta * 4;
    if (distance > 0.62) {
      const angle = Math.atan2(dy, dx);
      const step = Math.min(enemy.speed * delta, distance - 0.58);
      const moveX = Math.cos(angle) * step;
      const moveY = Math.sin(angle) * step;
      if (!isWall(enemy.x + moveX + Math.sign(moveX) * 0.18, enemy.y)) enemy.x += moveX;
      if (!isWall(enemy.x, enemy.y + moveY + Math.sign(moveY) * 0.18)) enemy.y += moveY;
    } else {
      enemy.attack -= delta;
      if (enemy.attack <= 0) {
        player.health = Math.max(0, player.health - (7 + Math.min(player.wave, 5)));
        enemy.attack = 1.2;
        damageFlash = 0.25;
        updateHud();
        if (player.health <= 0) {
          endGame();
          return;
        }
      }
    }
  }

  if (enemies.length === 0) {
    if (waveTimer <= 0) waveTimer = 2.8;
    waveTimer -= delta;
    if (waveTimer <= 0) {
      waveTimer = 0;
      player.reserve = Math.min(120, player.reserve + 12);
      updateHud();
      startWave();
    }
  } else {
    waveTimer = 0;
  }
}

function frame(time) {
  const delta = Math.min((time - lastFrame) / 1000 || 0, 0.05);
  lastFrame = time;
  update(delta);
  renderWorld(innerWidth, innerHeight);
  requestAnimationFrame(frame);
}

startButton.addEventListener("click", startGame);
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === canvas) {
    overlay.classList.add("hidden");
  } else if (active && !gameOver) {
    active = false;
    overlayTitle.innerHTML = "PAUSED";
    overlayCopy.textContent = "アリーナは一時停止中。準備ができたら再開しよう。";
    startButton.innerHTML = 'ゲーム再開 <span>→</span>';
    overlay.classList.remove("hidden");
  }
});
document.addEventListener("mousemove", (event) => {
  if (!active || document.pointerLockElement !== canvas) return;
  player.angle += event.movementX * 0.0025;
});
let touchLookX = null;
canvas.addEventListener("pointerdown", (event) => {
  if (!active || event.pointerType !== "touch") return;
  touchLookX = event.clientX;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!active || event.pointerType !== "touch" || touchLookX === null) return;
  player.angle += (event.clientX - touchLookX) * 0.004;
  touchLookX = event.clientX;
});
canvas.addEventListener("pointerup", () => { touchLookX = null; });
canvas.addEventListener("pointercancel", () => { touchLookX = null; });
document.addEventListener("mousedown", (event) => {
  if (event.button === 0 && document.pointerLockElement === canvas) shoot();
});
const moveStick = document.querySelector("#move-stick");
const stickKnob = document.querySelector(".stick-knob");
let stickPointerId = null;
function updateStick(event) {
  const rect = moveStick.getBoundingClientRect();
  const radius = rect.width * 0.36;
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(dx, dy);
  const scale = distance > radius ? radius / distance : 1;
  const knobX = dx * scale;
  const knobY = dy * scale;
  stickInput.x = knobX / radius;
  stickInput.y = knobY / radius;
  stickKnob.style.transform = `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;
}
moveStick.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  stickPointerId = event.pointerId;
  moveStick.setPointerCapture(event.pointerId);
  updateStick(event);
});
moveStick.addEventListener("pointermove", (event) => {
  if (event.pointerId === stickPointerId) updateStick(event);
});
function releaseStick() {
  stickPointerId = null;
  stickInput.x = 0;
  stickInput.y = 0;
  stickKnob.style.transform = "translate(-50%, -50%)";
}
moveStick.addEventListener("pointerup", releaseStick);
moveStick.addEventListener("pointercancel", releaseStick);
moveStick.addEventListener("lostpointercapture", releaseStick);
document.querySelector("#fire-touch").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  shoot();
});
document.querySelector("#reload-touch").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  beginReload();
});
document.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (event.code === "KeyR") beginReload();
});
document.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("blur", () => keys.clear());
window.addEventListener("resize", resize);

bestLabel.textContent = formatScore(Number(localStorage.getItem("neon-breach-best") || 0));
updateHud();
resize();
requestAnimationFrame(frame);
