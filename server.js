const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// Penyimpanan lokal permanen di server EC2 (tanpa database berat)
const PROFILES_FILE = path.join(__dirname, 'profiles.json');

function loadProfiles() {
    try {
        if (fs.existsSync(PROFILES_FILE)) {
            const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
            return JSON.parse(raw || '{}');
        }
    } catch (err) {
        console.error('Gagal membaca profiles.json:', err.message);
    }
    return {};
}

function saveProfiles() {
    try {
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(playerProfiles, null, 2), 'utf8');
    } catch (err) {
        console.error('Gagal menyimpan profiles.json:', err.message);
    }
}

const playerProfiles = loadProfiles();

// Definisi 6 Map Reguler + 1 Map Final Fix Server
const MAPS_DATA = {
    'Desert Ruins': {
        bg: '#d97706', grid: '#b45309', wall: '#78350f', accent: '#fef3c7',
        obstacles: [
            { x: 250, y: 110, w: 60, h: 120 },
            { x: 590, y: 310, w: 60, h: 120 },
            { x: 420, y: 220, w: 60, h: 100 }
        ]
    },
    'Industrial Yard': {
        bg: '#334155', grid: '#1e293b', wall: '#ea580c', accent: '#cbd5e1',
        obstacles: [
            { x: 220, y: 90, w: 120, h: 45 },
            { x: 560, y: 90, w: 120, h: 45 },
            { x: 220, y: 405, w: 120, h: 45 },
            { x: 560, y: 405, w: 120, h: 45 },
            { x: 430, y: 210, w: 40, h: 120 }
        ]
    },
    'Snow Outpost': {
        bg: '#e0f2fe', grid: '#bae6fd', wall: '#0284c7', accent: '#0f172a',
        obstacles: [
            { x: 280, y: 150, w: 70, h: 70 },
            { x: 550, y: 150, w: 70, h: 70 },
            { x: 280, y: 320, w: 70, h: 70 },
            { x: 550, y: 320, w: 70, h: 70 }
        ]
    },
    'Jungle Bunker': {
        bg: '#14532d', grid: '#166534', wall: '#3f6212', accent: '#dcfce7',
        obstacles: [
            { x: 200, y: 200, w: 50, h: 140 },
            { x: 650, y: 200, w: 50, h: 140 },
            { x: 380, y: 100, w: 140, h: 45 },
            { x: 380, y: 395, w: 140, h: 45 }
        ]
    },
    'Urban Crossroad': {
        bg: '#27272a', grid: '#3f3f46', wall: '#71717a', accent: '#f4f4f5',
        obstacles: [
            { x: 260, y: 120, w: 90, h: 90 },
            { x: 550, y: 120, w: 90, h: 90 },
            { x: 260, y: 330, w: 90, h: 90 },
            { x: 550, y: 330, w: 90, h: 90 }
        ]
    },
    'Canyon Bridge': {
        bg: '#7c2d12', grid: '#9a3412', wall: '#431407', accent: '#fed7aa',
        obstacles: [
            { x: 425, y: 0, w: 50, h: 170 },
            { x: 425, y: 370, w: 50, h: 170 },
            { x: 240, y: 230, w: 50, h: 80 },
            { x: 610, y: 230, w: 50, h: 80 }
        ]
    },
    'Cyber Fortress (Final Map)': {
        bg: '#090d16', grid: '#1e1b4b', wall: '#9333ea', accent: '#38bdf8',
        obstacles: [
            { x: 230, y: 110, w: 45, h: 130 },
            { x: 230, y: 300, w: 45, h: 130 },
            { x: 625, y: 110, w: 45, h: 130 },
            { x: 625, y: 300, w: 45, h: 130 },
            { x: 415, y: 235, w: 70, h: 70 }
        ]
    }
};

const REGULAR_MAPS = [
    'Desert Ruins',
    'Industrial Yard',
    'Snow Outpost',
    'Jungle Bunker',
    'Urban Crossroad',
    'Canyon Bridge'
];
const FINAL_MAP = 'Cyber Fortress (Final Map)';
const ROUND_DURATION_SECONDS = 600; // 10 menit per ronde
const EPIC_UNLOCK_SECONDS = 10800;  // 3 jam = 10.800 detik

const rooms = {};

function generateRoomCode() {
    let code;
    do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
    } while (rooms[code]);
    return code;
}

function getOrCreateProfile(nickname) {
    if (!playerProfiles[nickname]) {
        playerProfiles[nickname] = {
            nickname,
            unlockedSkins: ['none', 'basic'],
            selectedSkin: 'basic',
            winsAgainst: {},
            totalPlaySeconds: 0
        };
        saveProfiles();
    }
    return playerProfiles[nickname];
}

function checkSkinUnlocks(profile) {
    let newlyUnlocked = [];

    // 1. Cek Skin Rare: Kalahkan musuh yang sama 3x dalam BO3
    const hasThreeWinsSameEnemy = Object.values(profile.winsAgainst || {}).some((wins) => wins >= 3);
    if (hasThreeWinsSameEnemy && !profile.unlockedSkins.includes('rare')) {
        profile.unlockedSkins.push('rare');
        newlyUnlocked.push('Skin Rare (Dominasi 3x BO3)');
    }

    // 2. Cek Skin Epic: Akumulasi bermain 3 jam (10.800 detik)
    if ((profile.totalPlaySeconds || 0) >= EPIC_UNLOCK_SECONDS && !profile.unlockedSkins.includes('epic')) {
        profile.unlockedSkins.push('epic');
        newlyUnlocked.push('Skin Epic (Veteran 3 Jam)');
    }

    return newlyUnlocked;
}

function startRound(room) {
    const roundIndex = room.currentRound;
    const mapName = room.roundMaps[roundIndex];
    const mapConfig = MAPS_DATA[mapName];

    Object.values(room.players).forEach((p) => {
        const isBlue = p.team === 'BLUE';
        p.x = isBlue ? 90 : 810;
        p.y = 270;
        p.angle = isBlue ? 0 : Math.PI;
        p.turretAngle = isBlue ? 0 : Math.PI;
        p.hp = 100;
        p.ammo = 30;
        p.lastShotAt = 0;
    });

    room.game = {
        status: 'PLAYING',
        mapName,
        mapConfig,
        bullets: [],
        timeLeft: ROUND_DURATION_SECONDS,
        roundEnding: false
    };

    io.to(room.code).emit('gameStarted', {
        players: room.players,
        game: room.game,
        currentRound: room.currentRound + 1,
        scores: room.scores
    });
}

function finishRound(room, winnerTeam, reasonText) {
    if (!room.game || room.game.roundEnding) return;
    room.game.roundEnding = true;
    room.game.status = 'ROUND_OVER';

    const playersList = Object.values(room.players);
    const bluePlayer = playersList.find((p) => p.team === 'BLUE');
    const redPlayer = playersList.find((p) => p.team === 'RED');

    if (winnerTeam === 'BLUE' || winnerTeam === 'RED') {
        room.scores[winnerTeam] += 1;
    }

    const roundNumber = room.currentRound + 1;
    const isMatchOver = room.scores.BLUE >= 2 || room.scores.RED >= 2 || roundNumber >= 3;

    if (isMatchOver) {
        room.game.status = 'MATCH_OVER';
        let championTeam = 'DRAW';
        if (room.scores.BLUE > room.scores.RED) championTeam = 'BLUE';
        else if (room.scores.RED > room.scores.BLUE) championTeam = 'RED';

        const winnerPlayer = championTeam === 'BLUE' ? bluePlayer : (championTeam === 'RED' ? redPlayer : null);
        const loserPlayer = championTeam === 'BLUE' ? redPlayer : (championTeam === 'RED' ? bluePlayer : null);

        const unlockNotices = {};

        // Update catatan kemenangan BO3 & cek skin baru
        playersList.forEach((p) => {
            const prof = getOrCreateProfile(p.nickname);
            if (winnerPlayer && loserPlayer && p.nickname === winnerPlayer.nickname) {
                prof.winsAgainst[loserPlayer.nickname] = (prof.winsAgainst[loserPlayer.nickname] || 0) + 1;
            }
            const unlocked = checkSkinUnlocks(prof);
            if (unlocked.length > 0) {
                unlockNotices[p.id] = unlocked;
            }
        });
        saveProfiles();

        // Reset status ready untuk rematch bila pemain ingin main lagi
        playersList.forEach((p) => { p.ready = false; });
        room.currentRound = 0;

        io.to(room.code).emit('matchEnded', {
            championTeam,
            championName: winnerPlayer ? winnerPlayer.nickname : 'SERI',
            scores: { ...room.scores },
            reasonText,
            unlockNotices,
            profiles: Object.fromEntries(
                playersList.map((p) => [p.id, getOrCreateProfile(p.nickname)])
            )
        });

        room.scores = { BLUE: 0, RED: 0 };
    } else {
        io.to(room.code).emit('roundEnded', {
            roundNumber,
            winnerTeam,
            winnerName: winnerTeam === 'BLUE' ? bluePlayer?.nickname : redPlayer?.nickname,
            scores: { ...room.scores },
            reasonText,
            nextMap: room.roundMaps[room.currentRound + 1]
        });

        setTimeout(() => {
            if (!rooms[room.code]) return;
            room.currentRound += 1;
            startRound(room);
        }, 4000);
    }
}

function resolveTieBreaker(room, triggerLabel) {
    const players = Object.values(room.players);
    if (players.length < 2) return;

    const p1 = players[0];
    const p2 = players[1];

    if (p1.hp !== p2.hp) {
        const win = p1.hp > p2.hp ? p1 : p2;
        finishRound(room, win.team, `${triggerLabel} — Tie-Breaker HP (${win.nickname} unggul HP ${win.hp})`);
    } else if (p1.ammo !== p2.ammo) {
        const win = p1.ammo > p2.ammo ? p1 : p2;
        finishRound(room, win.team, `${triggerLabel} — Tie-Breaker Amunisi (${win.nickname} sisa ${win.ammo} peluru)`);
    } else {
        // Jika HP dan amunisi sama persis, Tim Biru unggul tipis sebagai penentu
        const blue = players.find((p) => p.team === 'BLUE') || p1;
        finishRound(room, blue.team, `${triggerLabel} — Tie-Breaker Mutlak (HP & Amunisi identik)`);
    }
}

io.on('connection', (socket) => {
    socket.on('login', (rawNickname) => {
        const nickname = (rawNickname || '').trim().slice(0, 20);
        if (!nickname) {
            socket.emit('errorMsg', 'Nickname tidak boleh kosong!');
            return;
        }
        socket.data.nickname = nickname;
        const profile = getOrCreateProfile(nickname);
        checkSkinUnlocks(profile);
        saveProfiles();

        socket.emit('loginSuccess', {
            profile,
            regularMaps: REGULAR_MAPS,
            finalMap: FINAL_MAP
        });
    });

    socket.on('createRoom', ({ team, mapMode, map1, map2 }) => {
        const nickname = socket.data.nickname;
        if (!nickname) return;

        const chosenTeam = team === 'RED' ? 'RED' : 'BLUE';
        let roundMaps = [];

        if (mapMode === 'CUSTOM' && REGULAR_MAPS.includes(map1) && REGULAR_MAPS.includes(map2)) {
            roundMaps = [map1, map2, FINAL_MAP];
        } else {
            const shuffled = [...REGULAR_MAPS].sort(() => 0.5 - Math.random());
            roundMaps = [shuffled[0], shuffled[1], FINAL_MAP];
        }

        const roomCode = generateRoomCode();
        rooms[roomCode] = {
            code: roomCode,
            roundMaps,
            currentRound: 0,
            scores: { BLUE: 0, RED: 0 },
            players: {
                [socket.id]: {
                    id: socket.id,
                    nickname,
                    team: chosenTeam,
                    skin: getOrCreateProfile(nickname).selectedSkin,
                    ready: false
                }
            }
        };

        socket.join(roomCode);
        socket.data.roomCode = roomCode;
        io.to(roomCode).emit('roomUpdated', rooms[roomCode]);
    });

    socket.on('joinRoom', ({ roomCode, preferredTeam }) => {
        const nickname = socket.data.nickname;
        const cleanCode = (roomCode || '').trim();
        const room = rooms[cleanCode];

        if (!nickname) return;
        if (!room) {
            socket.emit('errorMsg', 'Kode room 4 digit tidak ditemukan!');
            return;
        }
        const existingPlayers = Object.values(room.players);
        if (existingPlayers.length >= 2) {
            socket.emit('errorMsg', 'Room sudah penuh (maksimal 1vs1)!');
            return;
        }

        const takenTeam = existingPlayers[0]?.team;
        let assignedTeam = preferredTeam === 'RED' ? 'RED' : 'BLUE';
        if (takenTeam === assignedTeam) {
            assignedTeam = takenTeam === 'BLUE' ? 'RED' : 'BLUE';
        }

        room.players[socket.id] = {
            id: socket.id,
            nickname,
            team: assignedTeam,
            skin: getOrCreateProfile(nickname).selectedSkin,
            ready: false
        };

        socket.join(cleanCode);
        socket.data.roomCode = cleanCode;
        io.to(cleanCode).emit('roomUpdated', room);
    });

    socket.on('switchTeam', (targetTeam) => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.players[socket.id]) return;

        const desired = targetTeam === 'RED' ? 'RED' : 'BLUE';
        const otherPlayer = Object.values(room.players).find((p) => p.id !== socket.id);

        if (otherPlayer && otherPlayer.team === desired) {
            otherPlayer.team = room.players[socket.id].team;
        }
        room.players[socket.id].team = desired;
        io.to(roomCode).emit('roomUpdated', room);
    });

    socket.on('selectSkin', (skinId) => {
        const nickname = socket.data.nickname;
        if (!nickname) return;
        const profile = getOrCreateProfile(nickname);
        if (profile.unlockedSkins.includes(skinId)) {
            profile.selectedSkin = skinId;
            saveProfiles();
            const roomCode = socket.data.roomCode;
            if (roomCode && rooms[roomCode]?.players[socket.id]) {
                rooms[roomCode].players[socket.id].skin = skinId;
                io.to(roomCode).emit('roomUpdated', rooms[roomCode]);
            }
        }
    });

    socket.on('toggleReady', () => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.players[socket.id]) return;

        room.players[socket.id].ready = !room.players[socket.id].ready;
        io.to(roomCode).emit('roomUpdated', room);

        const list = Object.values(room.players);
        if (list.length === 2 && list.every((p) => p.ready)) {
            room.scores = { BLUE: 0, RED: 0 };
            room.currentRound = 0;
            startRound(room);
        }
    });

    socket.on('backToRoom', () => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room) return;
        room.game = null;
        io.to(roomCode).emit('roomUpdated', room);
    });

    socket.on('playerMove', ({ x, y, angle, turretAngle }) => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.game || room.game.status !== 'PLAYING') return;
        const player = room.players[socket.id];
        if (!player || player.hp <= 0) return;

        player.x = x;
        player.y = y;
        player.angle = angle;
        player.turretAngle = turretAngle;

        socket.to(roomCode).emit('enemyMoved', {
            id: socket.id,
            x,
            y,
            angle,
            turretAngle
        });
    });

    socket.on('playerShoot', ({ x, y, angle }) => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.game || room.game.status !== 'PLAYING') return;
        const player = room.players[socket.id];
        if (!player || player.hp <= 0) return;

        const now = Date.now();
        if (player.ammo <= 0) return;
        if (now - player.lastShotAt < 3000) return;

        player.ammo -= 1;
        player.lastShotAt = now;

        const bullet = {
            id: `${socket.id}-${now}`,
            ownerId: socket.id,
            team: player.team,
            x: x + Math.cos(angle) * 28,
            y: y + Math.sin(angle) * 28,
            vx: Math.cos(angle) * 7.5,
            vy: Math.sin(angle) * 7.5
        };

        room.game.bullets.push(bullet);
        io.to(roomCode).emit('bulletSpawned', {
            bullet,
            shooterId: socket.id,
            ammoLeft: player.ammo,
            lastShotAt: player.lastShotAt
        });
    });

    socket.on('disconnect', () => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room) return;

        const leavingPlayer = room.players[socket.id];
        delete room.players[socket.id];

        const remaining = Object.values(room.players);
        if (remaining.length === 0) {
            delete rooms[roomCode];
        } else {
            if (room.game && room.game.status === 'PLAYING') {
                // Lawan otomatis menang WO jika salah satu keluar saat bertanding
                room.scores[remaining[0].team] = 2;
                finishRound(room, remaining[0].team, `${leavingPlayer?.nickname || 'Lawan'} terputus dari pertandingan`);
            }
            io.to(roomCode).emit('roomUpdated', room);
        }
    });
});

// Loop Fisika Peluru 60 FPS
setInterval(() => {
    Object.values(rooms).forEach((room) => {
        if (!room.game || room.game.status !== 'PLAYING' || room.game.roundEnding) return;
        const obstacles = room.game.mapConfig.obstacles;
        const players = Object.values(room.players);

        for (let i = room.game.bullets.length - 1; i >= 0; i--) {
            const b = room.game.bullets[i];
            b.x += b.vx;
            b.y += b.vy;

            if (b.x < 0 || b.x > 900 || b.y < 0 || b.y > 540) {
                room.game.bullets.splice(i, 1);
                continue;
            }

            const hitWall = obstacles.some(
                (obs) => b.x >= obs.x && b.x <= obs.x + obs.w && b.y >= obs.y && b.y <= obs.y + obs.h
            );
            if (hitWall) {
                room.game.bullets.splice(i, 1);
                continue;
            }

            const target = players.find((p) => p.id !== b.ownerId && p.hp > 0);
            if (target) {
                const dist = Math.hypot(b.x - target.x, b.y - target.y);
                if (dist <= 24) {
                    target.hp = Math.max(0, target.hp - 25);
                    room.game.bullets.splice(i, 1);
                    io.to(room.code).emit('playerHit', {
                        targetId: target.id,
                        newHp: target.hp,
                        bulletId: b.id
                    });

                    if (target.hp <= 0) {
                        const shooter = players.find((p) => p.id === b.ownerId);
                        if (shooter) {
                            finishRound(room, shooter.team, `${shooter.nickname} menghancurkan tank ${target.nickname}!`);
                        }
                        break;
                    }
                }
            }
        }

        // Cek jika kedua pemain kehabisan 30 amunisi dan tidak ada peluru tersisa di udara
        if (!room.game.roundEnding && room.game.bullets.length === 0 && players.length === 2) {
            if (players.every((p) => p.ammo <= 0)) {
                resolveTieBreaker(room, 'Semua amunisi habis (0/30)');
            }
        }
    });
}, 1000 / 60);

// Loop Timer 1 Detik (Hitung Mundur 10 Menit + Akumulasi Waktu Bermain 3 Jam)
setInterval(() => {
    Object.values(rooms).forEach((room) => {
        if (!room.game || room.game.status !== 'PLAYING' || room.game.roundEnding) return;

        room.game.timeLeft = Math.max(0, room.game.timeLeft - 1);

        // Tambah 1 detik waktu bermain untuk progres Skin Epic
        Object.values(room.players).forEach((p) => {
            const prof = getOrCreateProfile(p.nickname);
            prof.totalPlaySeconds = (prof.totalPlaySeconds || 0) + 1;
        });

        io.to(room.code).emit('timerTick', { timeLeft: room.game.timeLeft });

        if (room.game.timeLeft <= 0) {
            resolveTieBreaker(room, 'Waktu 10:00 habis');
        }
    });
}, 1000);

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Tank Battle 1vs1 berjalan di port ${PORT}`);
});
