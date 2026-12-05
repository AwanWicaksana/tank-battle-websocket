const socket = io();

const toast = document.getElementById('toast');
const loginSection = document.getElementById('loginSection');
const lobbySection = document.getElementById('lobbySection');
const roomSection = document.getElementById('roomSection');
const arenaSection = document.getElementById('arenaSection');

const nicknameInput = document.getElementById('nicknameInput');
const loginBtn = document.getElementById('loginBtn');
const displayNickname = document.getElementById('displayNickname');
const profileStatsText = document.getElementById('profileStatsText');
const skinSelect = document.getElementById('skinSelect');

const mapModeSelect = document.getElementById('mapModeSelect');
const customMapSelectors = document.getElementById('customMapSelectors');
const map1Select = document.getElementById('map1Select');
const map2Select = document.getElementById('map2Select');

const resultOverlay = document.getElementById('resultOverlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlaySub = document.getElementById('overlaySub');
const overlayUnlock = document.getElementById('overlayUnlock');
const backToRoomBtn = document.getElementById('backToRoomBtn');

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let myProfile = null;
let gameState = {
    active: false,
    players: {},
    mapName: '',
    mapConfig: null,
    bullets: [],
    keys: {},
    mouseX: 450,
    mouseY: 270,
    lastEmitMove: 0
};

function showToast(msg) {
    toast.textContent = msg;
}

function formatSeconds(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

// Helper interpolasi sudut agar putaran badan/meriam lawan tidak berputar balik aneh
function lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    return a + diff * t;
}

function applyProfileToUI(profile) {
    myProfile = profile;
    displayNickname.textContent = profile.nickname;

    const totalMinutes = Math.floor((profile.totalPlaySeconds || 0) / 60);
    const maxWinsSameEnemy = Math.max(0, ...Object.values(profile.winsAgainst || {}));
    profileStatsText.textContent = `Rekor Tertinggi vs 1 Musuh: ${maxWinsSameEnemy}/3 BO3 • Total Main: ${totalMinutes}/180 menit`;

    const rareOpt = skinSelect.querySelector('option[value="rare"]');
    const epicOpt = skinSelect.querySelector('option[value="epic"]');

    if (profile.unlockedSkins.includes('rare')) {
        rareOpt.disabled = false;
        rareOpt.textContent = 'Skin Rare (Armored Camo - Terbuka!)';
    }
    if (profile.unlockedSkins.includes('epic')) {
        epicOpt.disabled = false;
        epicOpt.textContent = 'Skin Epic (Cyber Plasma - Terbuka!)';
    }

    skinSelect.value = profile.selectedSkin || 'basic';
}

loginBtn.addEventListener('click', () => socket.emit('login', nicknameInput.value));
nicknameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') socket.emit('login', nicknameInput.value);
});

socket.on('loginSuccess', ({ profile, regularMaps }) => {
    showToast('');
    applyProfileToUI(profile);
    loginSection.classList.add('hidden');
    lobbySection.classList.remove('hidden');

    map1Select.innerHTML = '';
    map2Select.innerHTML = '';
    regularMaps.forEach((m, idx) => {
        map1Select.innerHTML += `<option value="${m}">${m}</option>`;
        map2Select.innerHTML += `<option value="${m}" ${idx === 1 ? 'selected' : ''}>${m}</option>`;
    });
});

mapModeSelect.addEventListener('change', () => {
    customMapSelectors.classList.toggle('hidden', mapModeSelect.value !== 'CUSTOM');
});

skinSelect.addEventListener('change', () => socket.emit('selectSkin', skinSelect.value));

document.getElementById('createRoomBtn').addEventListener('click', () => {
    socket.emit('createRoom', {
        team: document.getElementById('createTeamSelect').value,
        mapMode: mapModeSelect.value,
        map1: map1Select.value,
        map2: map2Select.value
    });
});

document.getElementById('joinRoomBtn').addEventListener('click', () => {
    socket.emit('joinRoom', {
        roomCode: document.getElementById('joinCodeInput').value,
        preferredTeam: document.getElementById('joinTeamSelect').value
    });
});

document.getElementById('switchBlueBtn').addEventListener('click', () => socket.emit('switchTeam', 'BLUE'));
document.getElementById('switchRedBtn').addEventListener('click', () => socket.emit('switchTeam', 'RED'));
document.getElementById('readyBtn').addEventListener('click', () => socket.emit('toggleReady'));
backToRoomBtn.addEventListener('click', () => socket.emit('backToRoom'));

socket.on('roomUpdated', (room) => {
    showToast('');
    gameState.active = false;
    lobbySection.classList.add('hidden');
    arenaSection.classList.add('hidden');
    resultOverlay.classList.add('hidden');
    roomSection.classList.remove('hidden');

    document.getElementById('roomCodeDisplay').textContent = room.code;

    const mapsList = document.getElementById('roundMapsList');
    mapsList.innerHTML = '';
    room.roundMaps.forEach((m, i) => {
        mapsList.innerHTML += `<li>Ronde ${i + 1}: <strong>${m}</strong></li>`;
    });

    const playersList = document.getElementById('playersList');
    playersList.innerHTML = '';
    Object.values(room.players).forEach((p) => {
        const badge = p.team === 'BLUE'
            ? '<span class="badge-blue">TIM BIRU</span>'
            : '<span class="badge-red">TIM MERAH</span>';
        const status = p.ready ? '✅ SIAP' : '⏳ Belum Siap';
        playersList.innerHTML += `
            <div style="padding:8px; border-bottom:1px solid #334155;">
                ${badge} <strong>${p.nickname}</strong> (Skin: ${p.skin.toUpperCase()}) — ${status}
            </div>
        `;
    });
});

socket.on('gameStarted', ({ players, game, currentRound, scores }) => {
    showToast('');
    roomSection.classList.add('hidden');
    arenaSection.classList.remove('hidden');
    resultOverlay.classList.add('hidden');
    backToRoomBtn.classList.add('hidden');

    // Inisialisasi posisi target untuk interpolasi halus
    Object.values(players).forEach((p) => {
        p.targetX = p.x;
        p.targetY = p.y;
        p.targetAngle = p.angle;
        p.targetTurretAngle = p.turretAngle;
    });

    gameState.active = true;
    gameState.players = players;
    gameState.mapName = game.mapName;
    gameState.mapConfig = game.mapConfig;
    gameState.bullets = [];

    document.getElementById('hudMapName').textContent = game.mapName;
    document.getElementById('hudRound').textContent = currentRound;
    document.getElementById('hudBlueScore').textContent = scores.BLUE;
    document.getElementById('hudRedScore').textContent = scores.RED;
    document.getElementById('hudTimer').textContent = formatSeconds(game.timeLeft || 600);
    updateHud();
    requestAnimationFrame(gameLoop);
});

socket.on('timerTick', ({ timeLeft }) => {
    document.getElementById('hudTimer').textContent = formatSeconds(timeLeft);
});

socket.on('roundEnded', ({ roundNumber, winnerTeam, winnerName, scores, reasonText, nextMap }) => {
    gameState.active = false;
    document.getElementById('hudBlueScore').textContent = scores.BLUE;
    document.getElementById('hudRedScore').textContent = scores.RED;

    const teamLabel = winnerTeam === 'BLUE' ? 'TIM BIRU' : 'TIM MERAH';
    overlayTitle.textContent = `RONDE ${roundNumber} DIMENANGKAN ${teamLabel}!`;
    overlaySub.innerHTML = `
        <strong>${winnerName}</strong> memenangkan ronde ini.<br>
        <em>Alasan: ${reasonText}</em><br><br>
        Skor Sementara BO3: <strong>Biru ${scores.BLUE} - ${scores.RED} Merah</strong><br>
        Bersiap ke Ronde ${roundNumber + 1} (<strong>${nextMap}</strong>) dalam 4 detik...
    `;
    overlayUnlock.textContent = '';
    backToRoomBtn.classList.add('hidden');
    resultOverlay.classList.remove('hidden');
});

socket.on('matchEnded', ({ championTeam, championName, scores, reasonText, unlockNotices, profiles }) => {
    gameState.active = false;
    document.getElementById('hudBlueScore').textContent = scores.BLUE;
    document.getElementById('hudRedScore').textContent = scores.RED;

    if (profiles && profiles[socket.id]) {
        applyProfileToUI(profiles[socket.id]);
    }

    const titleText = championTeam === 'DRAW'
        ? 'PERTANDINGAN BERAKHIR SERI!'
        : `JUARA PERTANDINGAN BO3: ${championName.toUpperCase()}!`;

    overlayTitle.textContent = titleText;
    overlaySub.innerHTML = `
        Skor Akhir BO3: <strong>Tim Biru ${scores.BLUE} - ${scores.RED} Tim Merah</strong><br>
        <em>Penentu Ronde Terakhir: ${reasonText}</em>
    `;

    const myUnlocks = unlockNotices?.[socket.id] || [];
    overlayUnlock.textContent = myUnlocks.length > 0
        ? `🎉 SELAMAT! Skin Baru Terbuka: ${myUnlocks.join(', ')}`
        : '';

    backToRoomBtn.classList.remove('hidden');
    resultOverlay.classList.remove('hidden');
});

// Simpan koordinat tujuan lawan agar dihaluskan oleh gameLoop
socket.on('enemyMoved', ({ id, x, y, angle, turretAngle }) => {
    const enemy = gameState.players[id];
    if (enemy) {
        enemy.targetX = x;
        enemy.targetY = y;
        enemy.targetAngle = angle;
        enemy.targetTurretAngle = turretAngle;
    }
});

socket.on('bulletSpawned', ({ bullet, shooterId, ammoLeft, lastShotAt }) => {
    gameState.bullets.push(bullet);
    if (gameState.players[shooterId]) {
        gameState.players[shooterId].ammo = ammoLeft;
        gameState.players[shooterId].lastShotAt = lastShotAt;
    }
    updateHud();
});

socket.on('playerHit', ({ targetId, newHp, bulletId }) => {
    if (gameState.players[targetId]) {
        gameState.players[targetId].hp = newHp;
    }
    gameState.bullets = gameState.bullets.filter((b) => b.id !== bulletId);
    updateHud();
});

socket.on('errorMsg', (msg) => showToast(`⚠️ ${msg}`));

window.addEventListener('keydown', (e) => {
    gameState.keys[e.key.toLowerCase()] = true;
});
window.addEventListener('keyup', (e) => {
    gameState.keys[e.key.toLowerCase()] = false;
});

canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    gameState.mouseX = e.clientX - rect.left;
    gameState.mouseY = e.clientY - rect.top;
});

canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !gameState.active) return;
    const me = gameState.players[socket.id];
    if (!me || me.hp <= 0) return;

    const now = Date.now();
    if (me.ammo <= 0) {
        showToast('⚠️ Amunisi habis (0/30)!');
        return;
    }
    if (now - me.lastShotAt < 3000) return;

    const aimAngle = Math.atan2(gameState.mouseY - me.y, gameState.mouseX - me.x);
    socket.emit('playerShoot', { x: me.x, y: me.y, angle: aimAngle });
});

function collidesWithObstacles(nx, ny, radius) {
    if (nx - radius < 0 || nx + radius > canvas.width || ny - radius < 0 || ny + radius > canvas.height) {
        return true;
    }
    return gameState.mapConfig.obstacles.some((obs) => {
        const closestX = Math.max(obs.x, Math.min(nx, obs.x + obs.w));
        const closestY = Math.max(obs.y, Math.min(ny, obs.y + obs.h));
        return Math.hypot(nx - closestX, ny - closestY) < radius;
    });
}

function updateHud() {
    const me = gameState.players[socket.id];
    const enemy = Object.values(gameState.players).find((p) => p.id !== socket.id);
    if (me) {
        document.getElementById('hudMyHp').textContent = me.hp;
        document.getElementById('hudAmmo').textContent = me.ammo;
    }
    if (enemy) {
        document.getElementById('hudEnemyHp').textContent = enemy.hp;
    }
}

function updateReloadBar() {
    const me = gameState.players[socket.id];
    if (!me) return;
    const elapsed = Date.now() - (me.lastShotAt || 0);
    const bar = document.getElementById('hudReloadBar');
    const txt = document.getElementById('hudReloadText');

    if (elapsed >= 3000) {
        bar.style.width = '100%';
        bar.style.background = '#22c55e';
        txt.textContent = 'SIAP';
    } else {
        const pct = Math.min(100, (elapsed / 3000) * 100);
        const sisa = ((3000 - elapsed) / 1000).toFixed(1);
        bar.style.width = `${pct}%`;
        bar.style.background = '#facc15';
        txt.textContent = `${sisa}d`;
    }
}

function drawTank(p) {
    const isBlue = p.team === 'BLUE';
    const skin = p.skin || 'basic';

    ctx.save();
    ctx.translate(p.x, p.y);

    ctx.fillStyle = gameState.mapConfig.accent;
    ctx.font = 'bold 12px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(`${p.nickname} (${p.hp})`, 0, -29);

    ctx.save();
    ctx.rotate(p.angle || 0);

    if (skin === 'none') {
        ctx.fillStyle = isBlue ? '#1d4ed8' : '#b91c1c';
        ctx.fillRect(-16, -13, 32, 26);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-16, -13, 32, 26);
    } else if (skin === 'rare') {
        ctx.fillStyle = isBlue ? '#1e3a8a' : '#7f1d1d';
        ctx.fillRect(-19, -16, 38, 32);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-19, -16, 38, 32);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-10, -16, 6, 32);
        ctx.fillRect(6, -16, 6, 32);
    } else if (skin === 'epic') {
        ctx.shadowColor = isBlue ? '#38bdf8' : '#f43f5e';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-19, -16, 38, 32);
        ctx.strokeStyle = isBlue ? '#38bdf8' : '#fb7185';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-19, -16, 38, 32);
        ctx.fillStyle = isBlue ? '#0284c7' : '#e11d48';
        ctx.fillRect(-12, -9, 24, 18);
    } else {
        ctx.fillStyle = isBlue ? '#2563eb' : '#dc2626';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.fillRect(-18, -15, 36, 30);
        ctx.strokeRect(-18, -15, 36, 30);
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-20, -18, 40, 5);
    ctx.fillRect(-20, 13, 40, 5);
    ctx.restore();

    ctx.rotate(p.turretAngle || 0);
    if (skin === 'epic') {
        ctx.fillStyle = isBlue ? '#38bdf8' : '#fb7185';
        ctx.fillRect(0, -5, 28, 10);
    } else if (skin === 'rare') {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, -4.5, 27, 9);
    } else {
        ctx.fillStyle = isBlue ? '#60a5fa' : '#f87171';
        ctx.fillRect(0, -4, 26, 8);
    }

    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
}

function gameLoop() {
    if (!gameState.active) return;

    const me = gameState.players[socket.id];
    if (me && me.hp > 0) {
        let dx = 0;
        let dy = 0;
        const speed = 3.2;

        if (gameState.keys['w']) dy -= 1;
        if (gameState.keys['s']) dy += 1;
        if (gameState.keys['a']) dx -= 1;
        if (gameState.keys['d']) dx += 1;

        if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy);
            const vx = (dx / len) * speed;
            const vy = (dy / len) * speed;

            if (!collidesWithObstacles(me.x + vx, me.y, 18)) me.x += vx;
            if (!collidesWithObstacles(me.x, me.y + vy, 18)) me.y += vy;
            me.angle = Math.atan2(vy, vx);
        }

        me.turretAngle = Math.atan2(gameState.mouseY - me.y, gameState.mouseX - me.x);

        const now = Date.now();
        if (now - gameState.lastEmitMove > 25) {
            socket.emit('playerMove', {
                x: me.x,
                y: me.y,
                angle: me.angle,
                turretAngle: me.turretAngle
            });
            gameState.lastEmitMove = now;
        }
    }

    // Interpolasi halus untuk gerakan tank lawan di layar
    Object.values(gameState.players).forEach((p) => {
        if (p.id !== socket.id && p.targetX !== undefined) {
            p.x += (p.targetX - p.x) * 0.28;
            p.y += (p.targetY - p.y) * 0.28;
            p.angle = lerpAngle(p.angle || 0, p.targetAngle || 0, 0.28);
            p.turretAngle = lerpAngle(p.turretAngle || 0, p.targetTurretAngle || 0, 0.35);
        }
    });

    for (let i = gameState.bullets.length - 1; i >= 0; i--) {
        const b = gameState.bullets[i];
        b.x += b.vx;
        b.y += b.vy;
        const hitWall = gameState.mapConfig.obstacles.some(
            (obs) => b.x >= obs.x && b.x <= obs.x + obs.w && b.y >= obs.y && b.y <= obs.y + obs.h
        );
        if (b.x < 0 || b.x > 900 || b.y < 0 || b.y > 540 || hitWall) {
            gameState.bullets.splice(i, 1);
        }
    }

    const cfg = gameState.mapConfig;
    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = cfg.grid;
    ctx.lineWidth = 1;
    for (let gx = 0; gx < canvas.width; gx += 45) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, canvas.height); ctx.stroke();
    }
    for (let gy = 0; gy < canvas.height; gy += 45) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(canvas.width, gy); ctx.stroke();
    }

    ctx.fillStyle = cfg.wall;
    cfg.obstacles.forEach((obs) => {
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    });

    gameState.bullets.forEach((b) => {
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
    });

    Object.values(gameState.players).forEach((p) => {
        if (p.hp > 0) drawTank(p);
    });

    updateReloadBar();
    requestAnimationFrame(gameLoop);
}
