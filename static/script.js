const API_URL = '/api';
        
// Управление состоянием (State)
let state = {
    token: localStorage.getItem('token') || null,
    role: localStorage.getItem('role') || null
};

// Инициализация приложения
function init() {
    updateNav();
    navigate('home');
}

// Управление видимостью страниц (Роутинг)
function navigate(viewId) {
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    document.getElementById(`view-${viewId}`).classList.remove('hidden');
    
    if (viewId === 'home') {
        loadCampaigns();
    }
}

// Обновление навигации на основе авторизации
function updateNav() {
    const navGuest = document.getElementById('nav-guest');
    const navAuth = document.getElementById('nav-auth');
    const dashBtn = document.getElementById('nav-dashboard-btn');
    const userInfo = document.getElementById('userInfo');

    if (state.token) {
        navGuest.classList.add('hidden');
        navAuth.classList.remove('hidden');
        
        // Локализация роли
        const roleNames = {
            'admin': 'Администратор',
            'manager': 'Менеджер',
            'donor': 'Благотворитель'
        };
        userInfo.textContent = `Роль: ${roleNames[state.role] || state.role}`;

        if (state.role === 'admin' || state.role === 'manager') {
            dashBtn.classList.remove('hidden');
        } else {
            dashBtn.classList.add('hidden');
        }
    } else {
        navGuest.classList.remove('hidden');
        navAuth.classList.add('hidden');
    }
}

// Авторизация (Login)
async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errEl = document.getElementById('loginError');

    try {
        const res = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || 'Ошибка входа');

        state.token = data.token;
        state.role = data.role;
        localStorage.setItem('token', state.token);
        localStorage.setItem('role', state.role);

        errEl.classList.add('hidden');
        updateNav();
        navigate('home');
    } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
    }
}

// Выход (Logout)
function logout() {
    state.token = null;
    state.role = null;
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    updateNav();
    navigate('home');
}

// Загрузка и отображение кампаний
async function loadCampaigns() {
    const search = document.getElementById('searchInput').value;
    const sortBy = document.getElementById('sortSelect').value;
    
    const res = await fetch(`${API_URL}/campaigns?search=${search}&sort_by=${sortBy}&order=DESC`);
    const data = await res.json();
    
    const list = document.getElementById('campaignsList');
    list.innerHTML = '';
    
    if (!data || data.length === 0) {
        list.innerHTML = '<div class="col-span-full text-center text-gray-500 py-10">Сборы не найдены.</div>';
        return;
    }
    
    const gradients = [
        'from-blue-500 to-indigo-600',
        'from-emerald-400 to-teal-500',
        'from-rose-400 to-red-500',
        'from-purple-500 to-pink-500',
        'from-amber-400 to-orange-500'
    ];

    data.forEach(camp => {
        const progress = Math.min(100, Math.round((camp.collected_amount / camp.target_amount) * 100));
        const statusColor = camp.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800';
        const statusText = camp.status === 'active' ? 'Активен' : 'Завершен';

        let actionButtons = `<button onclick="openDonateModal(${camp.id})" class="mt-5 w-full bg-indigo-50 text-indigo-700 font-semibold py-2 rounded-lg hover:bg-indigo-100 transition">Поддержать</button>`;
        if (state.role === 'admin' || state.role === 'manager') {
            // Экранируем кавычки в строках
            const safeTitle = camp.title.replace(/'/g, "\\'");
            const safeDesc = (camp.description || '').replace(/'/g, "\\'");
            actionButtons += `<button onclick="openEditModal(${camp.id}, '${safeTitle}', '${safeDesc}', ${camp.target_amount})" class="mt-2 w-full bg-yellow-50 text-yellow-700 font-semibold py-2 rounded-lg hover:bg-yellow-100 transition">Редактировать</button>`;
            
            actionButtons += `<div class="flex gap-2 mt-2">
                <button onclick="exportCampaign(${camp.id}, 'txt')" class="w-1/2 bg-gray-100 text-gray-700 font-semibold py-1.5 rounded-lg hover:bg-gray-200 transition text-sm text-center">TXT Отчет</button>
                <button onclick="exportCampaign(${camp.id}, 'json')" class="w-1/2 bg-blue-50 text-blue-700 font-semibold py-1.5 rounded-lg hover:bg-blue-100 transition text-sm text-center">JSON Отчет</button>
            </div>`;
        }
        
        const gradient = gradients[camp.id % gradients.length];
        const shortDesc = camp.description ? (camp.description.length > 80 ? camp.description.substring(0, 80) + '...' : camp.description) : 'Присоединяйтесь к сбору средств, ваша помощь очень важна...';

        list.innerHTML += `
            <div class="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden hover:shadow-lg transition-shadow duration-300 flex flex-col">
                <div class="h-48 bg-gradient-to-br ${gradient} flex items-center justify-center relative">
                    <div class="absolute inset-0 bg-black opacity-10"></div>
                    <i class="fas fa-hand-holding-heart text-5xl text-white opacity-80 z-10"></i>
                </div>
                <div class="p-5 flex flex-col flex-grow">
                    <div class="flex justify-between items-start mb-3 gap-2">
                        <h4 class="text-lg font-bold text-gray-900 line-clamp-2 leading-tight" title="${camp.title}">${camp.title}</h4>
                        <span class="px-2 py-1 text-xs font-semibold rounded-full shrink-0 ${statusColor}">${statusText}</span>
                    </div>
                    <p class="text-sm text-gray-600 mb-4 flex-grow">${shortDesc}</p>
                    
                    <div class="mt-auto">
                        <div class="flex justify-between text-sm mb-1 text-gray-600 font-medium">
                            <span>Собрано: <span class="text-gray-900">${camp.collected_amount} ₽</span></span>
                            <span>Цель: <span class="text-gray-900">${camp.target_amount} ₽</span></span>
                        </div>
                        <div class="w-full bg-gray-100 rounded-full h-2.5 mb-1 overflow-hidden">
                            <div class="bg-indigo-500 h-2.5 rounded-full" style="width: ${progress}%"></div>
                        </div>
                        <div class="text-right text-xs text-gray-500 mb-4">${progress}% собрано</div>
                    </div>
                    ${actionButtons}
                </div>
            </div>
        `;
    });
}

// Создание кампании (Защищенный роут)
async function handleCreateCampaign(e) {
    e.preventDefault();
    const title = document.getElementById('campTitle').value;
    const description = document.getElementById('campDesc').value;
    const category_id = parseInt(document.getElementById('campCat').value);
    const target_amount = parseFloat(document.getElementById('campTarget').value);

    const res = await fetch(`${API_URL}/campaigns`, {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${state.token}`
        },
        body: JSON.stringify({ title, description, category_id, target_amount })
    });

    if (res.ok) {
        const msg = document.getElementById('createMsg');
        msg.classList.remove('hidden');
        document.getElementById('createCampaignForm').reset();
        setTimeout(() => msg.classList.add('hidden'), 3000);
    } else {
        alert('Ошибка создания кампании. Проверьте права.');
    }
}

// Модальные окна
function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

function openDonateModal(campaignId) {
    if (!state.token) {
        alert('Пожалуйста, войдите в систему, чтобы сделать пожертвование.');
        navigate('login');
        return;
    }
    document.getElementById('donateCampId').value = campaignId;
    document.getElementById('donateAmount').value = '';
    document.getElementById('donateModal').classList.remove('hidden');
}

async function submitDonation(e) {
    e.preventDefault();
    const campaign_id = parseInt(document.getElementById('donateCampId').value);
    const amount = parseFloat(document.getElementById('donateAmount').value);

    const res = await fetch(`${API_URL}/donations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.token}` },
        body: JSON.stringify({ campaign_id, amount })
    });
    if (res.ok) {
        closeModal('donateModal');
        loadCampaigns(); // Перезагружаем карточки, чтобы обновить суммы
    } else alert('Ошибка при совершении пожертвования.');
}

function openEditModal(id, title, desc, target) {
    document.getElementById('editCampId').value = id;
    document.getElementById('editCampTitle').value = title;
    document.getElementById('editCampDesc').value = desc;
    document.getElementById('editCampTarget').value = target;
    document.getElementById('editError').classList.add('hidden');
    document.getElementById('editModal').classList.remove('hidden');
}

async function submitEditCampaign(e) {
    e.preventDefault();
    const id = document.getElementById('editCampId').value;
    const data = {
        title: document.getElementById('editCampTitle').value,
        description: document.getElementById('editCampDesc').value,
        target_amount: parseFloat(document.getElementById('editCampTarget').value)
    };

    const res = await fetch(`${API_URL}/campaigns/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.token}` },
        body: JSON.stringify(data)
    });
    if (res.ok) {
        closeModal('editModal');
        loadCampaigns();
    } else {
        document.getElementById('editError').textContent = 'Ошибка сохранения!';
        document.getElementById('editError').classList.remove('hidden');
    }
}

// Экспорт отдельной кампании в TXT/PDF
function exportCampaign(id, format) {
    if (!state.token) return;
    fetch(`${API_URL}/campaigns/${id}/export/${format}`, {
        headers: { 'Authorization': `Bearer ${state.token}` }
    })
    .then(res => {
        if (!res.ok) throw new Error('Ошибка экспорта');
        return res.blob();
    })
    .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `campaign_${id}.${format}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
    })
    .catch(err => alert(err.message));
}

// Экспорт отчета
function exportReport() {
    if (!state.token) return;
    
    fetch(`${API_URL}/reports/export`, {
        headers: { 'Authorization': `Bearer ${state.token}` }
    })
    .then(res => res.blob())
    .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'report.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
    })
    .catch(err => console.error('Ошибка выгрузки отчета:', err));
}

// Старт
init();