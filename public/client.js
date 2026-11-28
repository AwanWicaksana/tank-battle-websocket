const socket = io();

const toast = document.getElementById('toast');
const loginSection = document.getElementById('loginSection');
const lobbySection = document.getElementById('lobbySection');
const roomSection = document.getElementById('roomSection');
const arenaSection = document.getElementById('arenaSection');

const nicknameInput = document.getElementById('nicknameInput');
const loginBtn = document.getElementById('loginBtn');
const displayNickname = document.getElementById('displayNickname');
const skinSelect = document.getElementById('skinSelect');

const mapModeSelect = document.getElementById('mapModeSelect');
const customMapSelectors = document.getElementById('customMapSelectors');
const map1Select = document.getElementById('map1Select');
const map2Select = document.getElementById('map2Select');

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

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

loginBtn.addEventListener('click', () => socket.emit('login', nicknameInput.value));
nicknameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') socket.emit('login', nicknameInput.value);
});

socket.on('loginSuccess', ({ profile, regularMaps }) => {
    showToast('');
    displayNickname.textContent = profile.nickname;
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

socket.on('roomUpdated', (room) => {
    showToast('');
    lobbySection.classList.add('hidden');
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
                ${badge} <strong>${p.nickname}</strong> (Skin: ${p.skin}) — ${status}
            </div>
        `;
    });
});

// Mulai Pertandingan di Kanvas Arena
socket.on('gameStarted', ({ players, game, currentRound }) => {
    showToast('');
    roomSection.classList.add('hidden');
    arenaSection.classList.remove('hidden');

    gameState.active = true;
    gameState.players = players;
    gameState.mapName = game.mapName;
    gameState.mapConfig = game.mapConfig;
    gameState.bullets = [];

    document.getElementById('hudMapName').textContent = game.mapName;
    document.getElementById('hudRound').textContent = currentRound;
    updateHud();
    requestAnimationFrame(gameLoop);
});

socket.on('enemyMoved', ({ id, x, y, angle, turretAngle }) => {
    if (gameState.players[id]) {
        gameState.players[id].x = x;
        gameState.players[id].y = y;
        gameState.players[id].angle = angle;
        gameState.players[id].turretAngle = turretAngle;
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

// Input Keyboard WASD
window.addEventListener('keydown', (e) => {
    gameState.keys[e.key.toLowerCase()] = true;
});
window.addEventListener('keyup', (e) => {
    gameState.keys[e.key.toLowerCase()] = false;
});

// Input Mouse / Touchpad di Kanvas
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    gameState.mouseX = e.clientX - rect.left;
    gameState.mouseY = e.clientY - rect.top;
});

canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !gameState.active) return; // Hanya klik kiri
    const me = gameState.players[socket.id];
    if (!me || me.hp <= 0) return;

    const now = Date.now();
    if (me.ammo <= 0) {
        showToast('⚠️ Amunisi habis (0/30)!');
        return;
    }
    if (now - me.lastShotAt < 3000) return; // Cooldown 3 detik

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
    ctx.save();
    ctx.translate(p.x, p.y);

    // Nama & HP kecil di atas tank
    ctx.fillStyle = gameState.mapConfig.accent;
    ctx.font = 'bold 12px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(`${p.nickname} (${p.hp})`, 0, -28);

    // Badan Tank (berputar sesuai arah gerak WASD)
    ctx.save();
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = p.team === 'BLUE' ? '#2563eb' : '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.fillRect(-18, -15, 36, 30);
    ctx.strokeRect(-18, -15, 36, 30);
    // Roda/Trek Tank
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-20, -18, 40, 5);
    ctx.fillRect(-20, 13, 40, 5);
    ctx.restore();

    // Meriam Tank (berputar mengikuti kursor mouse/touchpad)
    ctx.rotate(p.turretAngle || 0);
    ctx.fillStyle = p.team === 'BLUE' ? '#60a5fa' : '#f87171';
    ctx.fillRect(0, -4, 26, 8);
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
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
        if (now - gameState.lastEmitMove > 35) {
            socket.emit('playerMove', {
                x: me.x,
                y: me.y,
                angle: me.angle,
                turretAngle: me.turretAngle
            });
            gameState.lastEmitMove = now;
        }
    }

    // Update posisi visual peluru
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

    // Render Latar Map
    const cfg = gameState.mapConfig;
    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Garis Grid Arena
    ctx.strokeStyle = cfg.grid;
    ctx.lineWidth = 1;
    for (let gx = 0; gx < canvas.width; gx += 45) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, canvas.height); ctx.stroke();
    }
    for (let gy = 0; gy < canvas.height; gy += 45) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(canvas.width, gy); ctx.stroke();
    }

    // Render Tembok Rintangan Map
    ctx.fillStyle = cfg.wall;
    cfg.obstacles.forEach((obs) => {
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    });

    // Render Peluru
    gameState.bullets.forEach((b) => {
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
    });

    // Render Semua Tank
    Object.values(gameState.players).forEach((p) => {
        if (p.hp > 0) drawTank(p);
    });

    updateReloadBar();
    requestAnimationFrame(gameLoop);
}
