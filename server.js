const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// Daftar 6 map reguler + 1 map final fix dari server
const REGULAR_MAPS = [
    'Desert Ruins',
    'Industrial Yard',
    'Snow Outpost',
    'Jungle Bunker',
    'Urban Crossroad',
    'Canyon Bridge'
];
const FINAL_MAP = 'Cyber Fortress (Final Map)';

// Penyimpanan room & profil sementara
const rooms = {};
const playerProfiles = {}; // Menyimpan data skin & statistik pemain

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
            unlockedSkins: ['none', 'basic'], // Basic langsung didapat saat login pertama
            selectedSkin: 'basic',
            winsAgainst: {},
            totalPlaySeconds: 0
        };
    }
    return playerProfiles[nickname];
}

io.on('connection', (socket) => {
    console.log(`Client terhubung: ${socket.id}`);

    // 1. Login Nickname (maks 20 karakter: huruf, angka, simbol)
    socket.on('login', (rawNickname) => {
        const nickname = (rawNickname || '').trim().slice(0, 20);
        if (!nickname) {
            socket.emit('errorMsg', 'Nickname tidak boleh kosong!');
            return;
        }
        socket.data.nickname = nickname;
        const profile = getOrCreateProfile(nickname);
        socket.emit('loginSuccess', {
            profile,
            regularMaps: REGULAR_MAPS,
            finalMap: FINAL_MAP
        });
    });

    // 2. Buat Room Custom (4 digit kode + pilih 2 map awal atau acak server)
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
            hostSocketId: socket.id,
            roundMaps,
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

    // 3. Join Enemy Room menggunakan 4 digit kode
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

        // Otomatis ambil tim yang kosong jika tim pilihan sudah dipakai lawan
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

    // 4. Ganti sisi Tim (Biru / Merah) di dalam Room
    socket.on('switchTeam', (targetTeam) => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.players[socket.id]) return;

        const desired = targetTeam === 'RED' ? 'RED' : 'BLUE';
        const otherPlayer = Object.values(room.players).find((p) => p.id !== socket.id);

        if (otherPlayer && otherPlayer.team === desired) {
            // Tukar sisi otomatis jika lawan sudah di tim tersebut
            otherPlayer.team = room.players[socket.id].team;
        }
        room.players[socket.id].team = desired;
        io.to(roomCode).emit('roomUpdated', room);
    });

    // 5. Ganti pilihan Skin yang sudah terbuka
    socket.on('selectSkin', (skinId) => {
        const nickname = socket.data.nickname;
        if (!nickname) return;
        const profile = getOrCreateProfile(nickname);
        if (profile.unlockedSkins.includes(skinId)) {
            profile.selectedSkin = skinId;
            const roomCode = socket.data.roomCode;
            if (roomCode && rooms[roomCode]?.players[socket.id]) {
                rooms[roomCode].players[socket.id].skin = skinId;
                io.to(roomCode).emit('roomUpdated', rooms[roomCode]);
            }
            socket.emit('skinUpdated', profile);
        }
    });

    // 6. Tombol Siap (Ready) untuk memulai match BO3
    socket.on('toggleReady', () => {
        const roomCode = socket.data.roomCode;
        const room = rooms[roomCode];
        if (!room || !room.players[socket.id]) return;

        room.players[socket.id].ready = !room.players[socket.id].ready;
        io.to(roomCode).emit('roomUpdated', room);

        const list = Object.values(room.players);
        if (list.length === 2 && list.every((p) => p.ready)) {
            io.to(roomCode).emit('matchReadyToStart', {
                message: 'Kedua pemain siap! Arena BO3 akan dimulai.',
                roundMaps: room.roundMaps
            });
        }
    });

    socket.on('disconnect', () => {
        const roomCode = socket.data.roomCode;
        if (roomCode && rooms[roomCode]) {
            delete rooms[roomCode].players[socket.id];
            if (Object.keys(rooms[roomCode].players).length === 0) {
                delete rooms[roomCode];
            } else {
                io.to(roomCode).emit('roomUpdated', rooms[roomCode]);
            }
        }
    });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Tank Battle 1vs1 berjalan di port ${PORT}`);
});
