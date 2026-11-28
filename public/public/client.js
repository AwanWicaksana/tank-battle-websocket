const socket = io();

const toast = document.getElementById('toast');
const loginSection = document.getElementById('loginSection');
const lobbySection = document.getElementById('lobbySection');
const roomSection = document.getElementById('roomSection');

const nicknameInput = document.getElementById('nicknameInput');
const loginBtn = document.getElementById('loginBtn');
const displayNickname = document.getElementById('displayNickname');
const skinSelect = document.getElementById('skinSelect');

const mapModeSelect = document.getElementById('mapModeSelect');
const customMapSelectors = document.getElementById('customMapSelectors');
const map1Select = document.getElementById('map1Select');
const map2Select = document.getElementById('map2Select');

function showToast(msg) {
    toast.textContent = msg;
}

loginBtn.addEventListener('click', () => {
    socket.emit('login', nicknameInput.value);
});

nicknameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') socket.emit('login', nicknameInput.value);
});

socket.on('loginSuccess', ({ profile, regularMaps }) => {
    showToast('');
    displayNickname.textContent = profile.nickname;
    loginSection.classList.add('hidden');
    lobbySection.classList.remove('hidden');

    // Isi dropdown 6 map reguler
    map1Select.innerHTML = '';
    map2Select.innerHTML = '';
    regularMaps.forEach((m, idx) => {
        map1Select.innerHTML += `<option value="${m}">${m}</option>`;
        map2Select.innerHTML += `<option value="${m}" ${idx === 1 ? 'selected' : ''}>${m}</option>`;
    });
});

mapModeSelect.addEventListener('change', () => {
    if (mapModeSelect.value === 'CUSTOM') {
        customMapSelectors.classList.remove('hidden');
    } else {
        customMapSelectors.classList.add('hidden');
    }
});

skinSelect.addEventListener('change', () => {
    socket.emit('selectSkin', skinSelect.value);
});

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

document.getElementById('switchBlueBtn').addEventListener('click', () => {
    socket.emit('switchTeam', 'BLUE');
});

document.getElementById('switchRedBtn').addEventListener('click', () => {
    socket.emit('switchTeam', 'RED');
});

document.getElementById('readyBtn').addEventListener('click', () => {
    socket.emit('toggleReady');
});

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

socket.on('matchReadyToStart', ({ message }) => {
    showToast(`🚀 ${message} (Arena kanvas akan kita pasang di Sesi 2!)`);
});

socket.on('errorMsg', (msg) => {
    showToast(`⚠️ ${msg}`);
});
