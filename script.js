// --- Конфигурация ---
const YANDEX_API_BASE = 'https://cloud-api.yandex.net/v1/disk';
const MUSIC_FOLDER = '/music';
const RECORDS_URL = 'records.json'; // путь к JSON с записями
const RECORDS_ACCESS_CODE = '1234'; // код для доступа к вкладке "ЗАПИСИ"

// --- Состояние приложения ---
let albums = [];
let currentAlbum = null;
let token = '';

// --- DOM элементы ---
const authSection = document.getElementById('auth-section');
const tokenInput = document.getElementById('token-input');
const authBtn = document.getElementById('auth-btn');
const authError = document.getElementById('auth-error');
const content = document.getElementById('content');
const albumGrid = document.getElementById('album-grid');
const player = document.getElementById('player');
const albumTitle = document.getElementById('album-title');
const albumCover = document.getElementById('album-cover');
const trackList = document.getElementById('track-list');
const audioPlayer = document.getElementById('audio-player');
const backBtn = document.getElementById('back-btn');

// --- Установка громкости по умолчанию 50% ---
audioPlayer.volume = 0.5;

// --- Переключение вкладок ---
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');
const recordsTabBtn = document.querySelector('.tab-btn[data-tab="records"]');
const audioTabBtn = document.querySelector('.tab-btn[data-tab="audio"]');
const videoTabBtn = document.querySelector('.tab-btn[data-tab="video"]');

// Вкладка "ЗАПИСИ" по умолчанию скрыта
recordsTabBtn.style.display = 'none';

function activateTab(name) {
    tabButtons.forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    tabPanes.forEach(p => p.classList.toggle('active', p.id === `${name}-tab`));
}

tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        activateTab(btn.dataset.tab);
    });
});

// --- Вспомогательные функции API ---

async function apiRequest(endpoint, method = 'GET', body = null) {
    const url = `${YANDEX_API_BASE}${endpoint}`;
    const headers = {
        'Authorization': `${token}`,
        'Accept': 'application/json'
    };
    if (body) {
        headers['Content-Type'] = 'application/json';
    }
    const options = {
        method,
        headers,
    };
    if (body) {
        options.body = JSON.stringify(body);
    }
    const response = await fetch(url, options);
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Ошибка ${response.status}`);
    }
    return response.json();
}

async function getFolderContents(path) {
    const data = await apiRequest(`/resources?path=${encodeURIComponent(path)}&limit=1000`);
    return data._embedded.items;
}

async function getDownloadLink(path) {
    const data = await apiRequest(`/resources/download?path=${encodeURIComponent(path)}`);
    return data.href;
}

// --- Загрузка альбомов ---

async function loadAlbums() {
    try {
        const items = await getFolderContents(MUSIC_FOLDER);
        albums = items.filter(item => item.type === 'dir');
        renderAlbums();
    } catch (error) {
        console.error('Ошибка загрузки альбомов:', error);
        albumGrid.innerHTML = `<p style="color:red;">Не удалось загрузить альбомы: ${error.message}</p>`;
    }
}

function renderAlbums() {
    albumGrid.innerHTML = '';
    if (albums.length === 0) {
        albumGrid.innerHTML = '<p>В папке "music" нет папок-альбомов.</p>';
        return;
    }
    albums.forEach(album => {
        const card = document.createElement('div');
        card.className = 'album-card';
        card.innerHTML = `
            <img src="placeholder.jpg" alt="${album.name}" data-path="${album.path}">
            <h3>${album.name}</h3>
        `;
        card.addEventListener('click', () => openAlbum(album));
        albumGrid.appendChild(card);

        loadCover(album.path, card.querySelector('img'));
    });
}

// --- Загрузка обложки через /resources/download ---
async function loadCover(albumPath, imgElement) {
    try {
        const items = await getFolderContents(albumPath);
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];
        const imageFiles = items.filter(item =>
            item.type === 'file' && imageExtensions.some(ext => item.name.toLowerCase().endsWith(ext))
        );
        if (imageFiles.length === 0) return;

        imageFiles.sort((a, b) => {
            const aName = a.name.toLowerCase();
            const bName = b.name.toLowerCase();
            const aPriority = (aName.includes('cover') || aName.includes('folder')) ? 0 : 1;
            const bPriority = (bName.includes('cover') || bName.includes('folder')) ? 0 : 1;
            return aPriority - bPriority;
        });

        const firstImage = imageFiles[0];
        const downloadUrl = await getDownloadLink(firstImage.path);
        imgElement.src = downloadUrl;
    } catch (error) {
        console.warn('Не удалось загрузить обложку для', albumPath, error);
    }
}

// --- Открытие альбома ---

async function openAlbum(album) {
    try {
        const items = await getFolderContents(album.path);
        const trackFiles = items.filter(item =>
            item.type === 'file' && /\.(mp3|wav|ogg|flac|m4a)$/i.test(item.name)
        );
        trackFiles.sort((a, b) => a.name.localeCompare(b.name));

        currentAlbum = {
            ...album,
            tracks: trackFiles
        };

        showPlayer();
    } catch (error) {
        console.error('Ошибка загрузки треков:', error);
        alert(`Не удалось загрузить треки: ${error.message}`);
    }
}

async function showPlayer() {
    albumGrid.style.display = 'none';
    player.style.display = 'block';

    albumTitle.textContent = currentAlbum.name;
    albumCover.src = 'placeholder.jpg';

    loadCover(currentAlbum.path, albumCover);

    trackList.innerHTML = '';
    for (const track of currentAlbum.tracks) {
        const li = document.createElement('li');
        li.textContent = track.name.replace(/\.[^.]+$/, '');
        li.dataset.trackPath = track.path;
        li.addEventListener('click', async () => {
            await playTrack(li);
        });
        trackList.appendChild(li);
    }
}

async function playTrack(liElement) {
    const trackPath = liElement.dataset.trackPath;
    try {
        const downloadUrl = await getDownloadLink(trackPath);
        audioPlayer.src = downloadUrl;
        audioPlayer.load();
        audioPlayer.play();
        trackList.querySelectorAll('li').forEach(li => li.classList.remove('active'));
        liElement.classList.add('active');
    } catch (error) {
        console.error('Ошибка воспроизведения:', error);
        alert(`Не удалось получить ссылку на трек: ${error.message}`);
    }
}

// --- Автопереключение на следующий трек по окончании ---
audioPlayer.addEventListener('ended', function () {
    const activeLi = trackList.querySelector('li.active');
    if (activeLi) {
        const nextLi = activeLi.nextElementSibling;
        if (nextLi) {
            playTrack(nextLi);
        }
    }
});

// --- Навигация ---

backBtn.addEventListener('click', () => {
    player.style.display = 'none';
    albumGrid.style.display = 'grid';
    audioPlayer.pause();
    audioPlayer.src = '';
    trackList.querySelectorAll('li').forEach(li => li.classList.remove('active'));
});

// --- Авторизация ---

authBtn.addEventListener('click', async () => {
    const entered = tokenInput.value.trim();
    if (!entered) {
        authError.textContent = 'Пожалуйста, введите ключ.';
        return;
    }
    authError.textContent = '';

    // Специальный код для доступа к вкладке "ЗАПИСИ"
    if (entered === RECORDS_ACCESS_CODE) {
        token = '';
        authSection.style.display = 'none';
        content.style.display = 'block';

        // Показываем только вкладку "ЗАПИСИ"
        audioTabBtn.style.display = 'none';
        videoTabBtn.style.display = 'none';
        recordsTabBtn.style.display = '';

        unlockRecords();
        return;
    }

    // Обычная авторизация Яндекса (аудио/видео)
    token = entered;
    try {
        const response = await fetch(`${YANDEX_API_BASE}/`, {
            headers: { 'Authorization': `OAuth ${token}` }
        });
        if (!response.ok) {
            throw new Error('Неверный токен или истек срок действия.');
        }
        authSection.style.display = 'none';
        content.style.display = 'block';

        // Показываем аудио/видео, скрываем "ЗАПИСИ"
        audioTabBtn.style.display = '';
        videoTabBtn.style.display = '';
        recordsTabBtn.style.display = 'none';
        activateTab('audio');

        await loadAlbums();
    } catch (error) {
        authError.textContent = `Ошибка авторизации: ${error.message}`;
        token = '';
    }
});

tokenInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        authBtn.click();
    }
});

// ============================================================
//  ЗАПИСИ: календарь + встроенные видео VK
// ============================================================

const recordsList = document.getElementById('records-list');
const calendarGrid = document.getElementById('calendar-grid');
const calendarWeekdays = document.getElementById('calendar-weekdays');
const calMonthLabel = document.getElementById('cal-month-label');
const calPrev = document.getElementById('cal-prev');
const calNext = document.getElementById('cal-next');

const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
                     'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WEEKDAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

let records = [];
let recordsByDay = {};
let selectedDayKey = null;
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0..11
let recordsLoadError = null;
let recordsInitialized = false;

function pad2(n) {
    return String(n).padStart(2, '0');
}

function dateKeyFromParts(y, m, d) {
    return `${y}-${pad2(m)}-${pad2(d)}`;
}

// "дд.мм.гггг" -> { y, m, d }
function parseRecordDate(str) {
    if (typeof str !== 'string') return null;
    const m = str.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!m) return null;
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { y, m: mo, d };
}

// Приводим запись к единой структуре (русские и англ. ключи)
function normalizeRecord(raw) {
    const pick = (...keys) => {
        for (const k of keys) {
            if (raw && raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
                return String(raw[k]);
            }
        }
        return '';
    };
    return {
        date: pick('дата', 'date'),
        time: pick('время', 'time'),
        match: pick('матч', 'match'),
        name: pick('имя', 'name'),
        link: pick('ссылка', 'link', 'url')
    };
}

function buildRecordsIndex() {
    recordsByDay = {};
    for (const rec of records) {
        const p = parseRecordDate(rec.date);
        if (!p) {
            console.warn('Пропущена запись с некорректной датой:', rec);
            continue;
        }
        const key = dateKeyFromParts(p.y, p.m, p.d);
        rec.key = key;
        if (!recordsByDay[key]) recordsByDay[key] = [];
        recordsByDay[key].push(rec);
    }
    Object.values(recordsByDay).forEach(arr =>
        arr.sort((a, b) => a.time.localeCompare(b.time))
    );
}

async function loadRecords() {
    try {
        const resp = await fetch(RECORDS_URL, { cache: 'no-cache' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const list = Array.isArray(data)
            ? data
            : (data && Array.isArray(data.records) ? data.records : null);
        if (!list) throw new Error('JSON должен быть массивом записей');
        records = list.map(normalizeRecord);
    } catch (e) {
        console.error('Ошибка загрузки записей:', e);
        records = [];
        recordsLoadError = e.message;
    }
    buildRecordsIndex();
}

// Ссылка VK Video -> URL для iframe
function getVkEmbedUrl(link) {
    if (!link) return null;
    const url = String(link).trim();
    if (/video_ext\.php/i.test(url)) return url; // уже embed
    const m = url.match(/video(-?\d+)_(\d+)/i);
    if (m) {
        return `https://vk.com/video_ext.php?oid=${m[1]}&id=${m[2]}`;
    }
    return null;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderCalendar() {
    calMonthLabel.textContent = `${MONTH_NAMES[calMonth]} ${calYear}`;
    calendarWeekdays.innerHTML = WEEKDAY_NAMES.map(w => `<span>${w}</span>`).join('');

    const firstDay = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const offset = (firstDay.getDay() + 6) % 7; // понедельник = 0

    const today = new Date();
    const todayKey = dateKeyFromParts(today.getFullYear(), today.getMonth() + 1, today.getDate());

    let html = '';
    for (let i = 0; i < offset; i++) html += '<div class="cal-day empty"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
        const key = dateKeyFromParts(calYear, calMonth + 1, d);
        const classes = ['cal-day'];
        if (recordsByDay[key]) classes.push('has-records');
        if (key === todayKey) classes.push('today');
        if (key === selectedDayKey) classes.push('selected');
        html += `<div class="${classes.join(' ')}" data-key="${key}">${d}</div>`;
    }
    calendarGrid.innerHTML = html;

    calendarGrid.querySelectorAll('.cal-day:not(.empty)').forEach(cell => {
        cell.addEventListener('click', () => selectDay(cell.dataset.key));
    });
}

function selectDay(key) {
    selectedDayKey = key;
    const [y, m] = key.split('-').map(Number);
    if (y !== calYear || m - 1 !== calMonth) {
        calYear = y;
        calMonth = m - 1;
    }
    renderCalendar();
    renderDayRecords(key);
}

function renderDayRecords(key) {
    if (recordsLoadError) {
        recordsList.innerHTML =
            `<p class="no-records">Не удалось загрузить записи: ${escapeHtml(recordsLoadError)}</p>`;
        return;
    }

    const dayRecords = recordsByDay[key] || [];
    if (dayRecords.length === 0) {
        recordsList.innerHTML = '<p class="no-records">На этот день записей нет.</p>';
        return;
    }

    recordsList.innerHTML = '';
    for (const rec of dayRecords) {
        const card = document.createElement('div');
        card.className = 'record-card';

        const head = document.createElement('div');
        head.className = 'record-head';
        head.innerHTML = `
            <span class="record-time">${escapeHtml(rec.time)}</span>
            <span class="record-match">${escapeHtml(rec.match)}</span>
            <span class="record-name">${escapeHtml(rec.name)}</span>
        `;
        card.appendChild(head);

// Если поле "ссылка" пустое — показываем "нет ссылки"
        if (!rec.link || !rec.link.trim()) {
            const p = document.createElement('p');
            p.className = 'no-records';
            p.textContent = 'нет ссылки';
            card.appendChild(p);
        } else {
            const embedUrl = getVkEmbedUrl(rec.link);
            if (embedUrl) {
                const iframe = document.createElement('iframe');
                iframe.src = embedUrl;
                iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;';
                iframe.allowFullscreen = true;
                iframe.loading = 'lazy';
                card.appendChild(iframe);
            } else {
                const p = document.createElement('p');
                p.className = 'no-records';
                p.textContent = 'Не удалось распознать ссылку VK Video: ' + rec.link;
                card.appendChild(p);
            }
        }

        recordsList.appendChild(card);
    }
}

calPrev.addEventListener('click', () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderCalendar();
});

calNext.addEventListener('click', () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
});

async function initRecords() {
    await loadRecords();
    const now = new Date();
    const todayKey = dateKeyFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    selectedDayKey = todayKey; // автоматически выбран текущий день
    renderCalendar();
    renderDayRecords(todayKey);
}

// Разблокировка вкладки "ЗАПИСИ" (вызывается после ввода кода 1234)
function unlockRecords() {
    if (!recordsInitialized) {
        recordsInitialized = true;
        initRecords();
    }
    activateTab('records');
}
