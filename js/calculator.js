let positions = [];

function initCalculator() {
    const rows = document.getElementById('quoteRows');
    if (!rows || rows.dataset.ready) return;
    rows.dataset.ready = 'true';
    const cities = PriceUtils.getRegions();
    const total = document.getElementById('quoteTotal');
    const maxContact = document.getElementById('quoteMax');
    const telegram = document.getElementById('quoteTelegram');
    const copy = document.getElementById('copyQuote');
    const note = document.getElementById('quoteNote');
    let observed = false;

    function goal(name) {
        if (localStorage.getItem('cookiesAccepted') === 'true' && typeof window.ym === 'function')
            window.ym(100898517, 'reachGoal', name);
    }
    const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting) && !telegram.hidden && !observed &&
            localStorage.getItem('cookiesAccepted') === 'true' && typeof window.ym === 'function') {
            goal('calculator_result_view');
            observed = true;
            observer.disconnect();
        }
    });

    function options(select, values, placeholder, chosen) {
        select.replaceChildren(new Option(placeholder, ''), ...values.map(value =>
            new Option(value.replace('*', ' × '), value)));
        select.disabled = !values.length;
        select.value = values.includes(chosen) ? chosen : '';
    }

    function refresh() {
        positions = [];
        let complete = true;
        for (const [i,row] of [...rows.children].entries()) {
            row.querySelector('legend').textContent = 'Ковёр ' + (i + 1);
            row.querySelector('button').hidden = rows.children.length === 1;
            const region = row.elements.city.value, size = row.elements.size.value;
            const frequency = row.elements.frequency.value, quantity = row.elements.quantity.valueAsNumber;
            const pricePerReplacement = PriceUtils.getPrice(region,size,frequency);
            const valid = Number.isSafeInteger(quantity) && quantity > 0 && pricePerReplacement > 0;
            const costPer4Weeks = valid ? PriceUtils.calculateMonthlyCost(region,size,frequency,quantity) : 0;
            row.querySelector('.row-price').textContent = valid ?
                formatPrice(pricePerReplacement) + ' за замену одного ковра · ' + formatPrice(costPer4Weeks) + ' за 4 недели' : '';
            if (valid) positions.push({region,size,frequency,quantity,pricePerReplacement,costPer4Weeks});
            else complete = false;
        }
        total.textContent = complete ? formatPrice(positions.reduce((sum,p)=>sum+p.costPer4Weeks,0)) :
            (positions.length ? 'Заполните все строки или удалите лишние' : 'Выберите параметры ковра');
        telegram.hidden = copy.hidden = !complete;
        if (maxContact) maxContact.hidden = !complete;
        if (complete) {
            telegram.href = 'https://t.me/+79650099647?text=' + encodeURIComponent(createTelegramMessage());
            if (observer && !observed) { observer.unobserve(total); observer.observe(total); }
        } else telegram.removeAttribute('href');
        note.textContent = [...rows.children].some(row=>row.elements.city.value && !window.rentalPrices[row.elements.city.value]) ?
            'В выбранном регионе цена ориентировочная. Уточните стоимость и маршрут по адресу объекта.' : '';
        document.getElementById('copyStatus').textContent = '';
    }

    function addRow(city = '') {
        const row = document.getElementById('quoteRow').content.firstElementChild.cloneNode(true);
        rows.append(row);
        const f = row.elements;
        options(f.city,cities,'Выберите город',city);
        options(f.size,Object.keys(priceData[city] || {}),'Выберите размер');
        options(f.frequency,[],'Выберите график');
        row.addEventListener('change',e=>{
            if (e.target === f.city) options(f.size,Object.keys(priceData[f.city.value] || {}),'Выберите размер',f.size.value);
            if (e.target === f.city || e.target === f.size)
                options(f.frequency,Object.keys(priceData[f.city.value]?.[f.size.value] || {}),'Выберите график',f.frequency.value);
            refresh();
        });
        f.quantity.addEventListener('input',refresh);
        row.querySelector('button').addEventListener('click',()=>{row.remove();refresh();document.getElementById('addRow').focus({preventScroll: true})});
        refresh();
        return row;
    }
    addRow();
    document.getElementById('addRow').onclick = () => {
        const fields = addRow(rows.lastElementChild.elements.city.value).elements;
        (fields.city.value ? fields.size : fields.city).focus({preventScroll: true});
    };
    telegram.addEventListener('click',()=>goal('calculator_telegram_click'));
    copy.onclick = async ()=>{
        const text = createTelegramMessage();
        try { await navigator.clipboard.writeText(text); document.getElementById('copyStatus').textContent = 'Расчёт скопирован'; }
        catch { window.prompt('Скопируйте расчёт',text); }
    };
    const tenderCity = document.getElementById('tender-region');
    options(tenderCity,cities,'Выберите город');
    tenderCity.onchange = ()=>handleTenderRegionChange(tenderCity.value);
    initMonths();
    document.getElementById('calculateTenderBtn').onclick = calculateTender;
    document.getElementById('sendTenderToTelegram').onclick = sendTenderToTelegram;
    document.querySelector('#tender-calc').addEventListener('input',()=>{
        document.getElementById('tender-result').style.display='none';
        window.tenderCalculation=null;
    });
}

function createTelegramMessage() {
    const items = positions.map((item, i) =>
        (i + 1) + '. ' + item.region + ', ' + item.size.replace('*', ' × ') + ' см, ' +
        item.quantity + ' шт., ' + item.frequency + ' — ' + formatPrice(item.costPer4Weeks));
    const total = positions.reduce((sum, item) => sum + item.costPer4Weeks, 0);
    return ['Здравствуйте! Хочу уточнить условия аренды ковров.', ...items,
        'Итого за четыре недели без НДС: ' + formatPrice(total),
        'Подтвердите, пожалуйста, стоимость и возможность доставки на наш объект.'].join('\n');
}

// ============ ОТПРАВКА НА EMAIL ============

function getPriceForPosition(region, size, frequency) {
    let pricePerReplacement = 0;
    
    // Сначала проверяем window.priceData (из prices.js)
    if (window.priceData && window.priceData[region] && 
        window.priceData[region][size] && 
        window.priceData[region][size][frequency]) {
        pricePerReplacement = window.priceData[region][size][frequency];
    }
    // Затем проверяем PriceUtils
    else if (typeof window.PriceUtils !== 'undefined' && typeof window.PriceUtils.getPrice === 'function') {
        pricePerReplacement = window.PriceUtils.getPrice(region, size, frequency);
    }
    
    return pricePerReplacement;
}

function formatPrice(price) {
    return new Intl.NumberFormat('ru-RU', {
        style: 'currency',
        currency: 'RUB',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(price);
}


function handleTenderRegionChange(region) {
    console.log(`📍 Выбран регион для тендера: ${region}`);
    
    const sizeSelect = document.getElementById('tender-size');
    
    if (!sizeSelect) return;
    
    if (!region) {
        sizeSelect.innerHTML = '<option value="">Сначала выберите регион</option>';
        sizeSelect.disabled = true;
        return;
    }
    
    let sizes = [];
    
    // Пытаемся получить размеры из window.priceData
    if (window.priceData && window.priceData[region]) {
        try {
            sizes = Object.keys(window.priceData[region]);
            console.log(`✅ Найдено ${sizes.length} размеров для тендера в регионе ${region}`);
        } catch (error) {
            console.error('Ошибка при получении размеров для тендера из window.priceData:', error);
        }
    }
    
    // Если не нашли размеры, проверяем PriceUtils
    if (sizes.length === 0 && typeof window.PriceUtils !== 'undefined' && typeof window.PriceUtils.getSizesForRegion === 'function') {
        try {
            sizes = window.PriceUtils.getSizesForRegion(region);
            console.log(`✅ Найдено ${sizes.length} размеров через PriceUtils для тендера в регионе ${region}`);
        } catch (error) {
            console.error('Ошибка в PriceUtils.getSizesForRegion() для тендера:', error);
        }
    }
    
    // Сортируем размеры
    sizes.sort();
    
    // Заполняем селект размеров для тендера
    sizeSelect.innerHTML = '<option value="">Выберите размер ковра</option>';
    sizes.forEach(size => {
        const option = document.createElement('option');
        option.value = size;
        option.textContent = size;
        sizeSelect.appendChild(option);
    });
    
    sizeSelect.disabled = false;
}

// ============ ИНИЦИАЛИЗАЦИЯ МЕСЯЦЕВ ДЛЯ ТЕНДЕРА ============
function initMonths() {
    const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    const container = document.getElementById('monthInputs');
    
    if (!container) return;
    
    container.innerHTML = '';
    
    months.forEach(month => {
        const div = document.createElement('div');
        div.className = 'month-box';
        div.style.cssText = 'padding: 10px; background: #f8f9fa; border-radius: 6px; text-align: center;';
        div.innerHTML = `
            <label style="font-size: 12px; margin-bottom: 5px; display: block;">${month}</label>
            <input type="number" min="0" placeholder="Кол-во" id="${month}-qty" style="padding: 8px; font-size: 14px; margin-bottom: 5px; width: 100%; border: 1px solid #ddd; border-radius: 4px;">
            <input type="number" min="0" placeholder="Замены" id="${month}-changes" style="padding: 8px; font-size: 14px; width: 100%; border: 1px solid #ddd; border-radius: 4px;">
        `;
        container.appendChild(div);
    });
}

// ============ РАСЧЕТ ТЕНДЕРА ============
function calculateTender() {
    const region = document.getElementById('tender-region') ? document.getElementById('tender-region').value : '';
    const size = document.getElementById('tender-size') ? document.getElementById('tender-size').value : '';
    
    if (!region || !size) {
        alert('Пожалуйста, выберите регион и размер');
        return;
    }
    
    const pricePerReplacement = getPriceForPosition(region, size, "1 раз в неделю");
    
    if (pricePerReplacement === 0) {
        alert('Не удалось определить цену для выбранных параметров');
        return;
    }
    
    const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    let totalCost = 0;
    let tenderPositions = [];
    
    months.forEach(month => {
        const qtyInput = document.getElementById(`${month}-qty`);
        const changesInput = document.getElementById(`${month}-changes`);
        
        const qty = qtyInput ? parseInt(qtyInput.value) || 0 : 0;
        const changes = changesInput ? parseInt(changesInput.value) || 0 : 0;
        
        if (qty > 0 && changes > 0) {
            const cost = pricePerReplacement * qty * changes;
            totalCost += cost;
            
            tenderPositions.push({
                month,
                size,
                quantity: qty,
                changes,
                cost
            });
        }
    });
    
    if (tenderPositions.length === 0) {
        alert('Пожалуйста, укажите данные хотя бы для одного месяца');
        return;
    }
    
    displayTenderResults(tenderPositions, totalCost, region, size, pricePerReplacement);
}

// ============ ОТОБРАЖЕНИЕ РЕЗУЛЬТАТОВ ТЕНДЕРА ============
function displayTenderResults(tenderPositions, totalCost, region, size, pricePerReplacement) {
    const tenderResultDiv = document.getElementById('tender-result');
    const tenderPositionsContainer = document.getElementById('tenderPositions');
    const tenderTotalValue = document.getElementById('tenderTotalValue');
    
    if (!tenderResultDiv || !tenderPositionsContainer) return;
    
    let html = `
        <div class="result-item">
            <div class="result-label">Регион</div>
            <div class="result-value">${region}</div>
        </div>
        
        <div class="result-item">
            <div class="result-label">Размер ковра</div>
            <div class="result-value">${size.replace('*', '×')}</div>
        </div>
        
        <div class="result-item">
            <div class="result-label">Цена за замену</div>
            <div class="result-value">${formatPrice(pricePerReplacement)}</div>
        </div>
        
        <div style="margin-top: 20px;">
            <h4 style="color: white; margin-bottom: 10px;">Детализация по месяцам:</h4>
    `;
    
    tenderPositions.forEach(position => {
        html += `
            <div class="result-item" style="margin-bottom: 8px;">
                <div class="result-label">${position.month}</div>
                <div class="result-value">${position.quantity} ковров × ${position.changes} замен = ${formatPrice(position.cost)}</div>
            </div>
        `;
    });
    
    tenderPositionsContainer.innerHTML = html;
    
    if (tenderTotalValue) {
        tenderTotalValue.textContent = formatPrice(totalCost);
    }
    
    tenderResultDiv.style.display = 'block';
    
    window.tenderCalculation = {
        positions: tenderPositions,
        totalCost,
        region,
        size,
        pricePerReplacement
    };
    
    tenderResultDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============ ОТПРАВКА ТЕНДЕРА В TELEGRAM ============
function sendTenderToTelegram() {
    if (!window.tenderCalculation) {
        alert('Сначала выполните расчет тендера');
        return;
    }
    
    try {
        const calc = window.tenderCalculation;
        
        let message = `📋 ТЕНДЕРНЫЙ РАСЧЕТ АРЕНДЫ КОВРОВ МИРУМ\n\n`;
        
        message += `📍 Регион: ${calc.region}\n`;
        message += `📏 Размер ковра: ${calc.size.replace('*', '×')}\n`;
        message += `💰 Цена за замену: ${formatPrice(calc.pricePerReplacement)}\n`;
        message += `💰 Общая стоимость без НДС: ${formatPrice(calc.totalCost)}\n\n`;
        
        message += `📅 Детализация по месяцам:\n`;
        calc.positions.forEach(position => {
            message += `• ${position.month}: ${position.quantity} ковров × ${position.changes} замен = ${formatPrice(position.cost)}\n`;
        });
        
        message += `\n📄 Для заключения договора потребуются:\n`;
        message += `• Реквизиты компании\n`;
        message += `• Подписант (ФИО, основание полномочий)\n`;
        message += `• Точный адрес объекта и название, вывеска\n`;
        message += `• Режим работы объекта\n`;
        message += `• Контактное лицо (ФИО, телефон) для связи с курьером\n\n`;
        
        message += `⚡ Договор заключаем в день обращения\n`;
        message += `💳 Возможна оплата по карте и по безналичному расчету\n`;
        message += `📄 Можем работать по ЭДО, если вам так удобно\n`;
        message += `👤 Можем оформить договор с физлицом\n\n`;
        
        message += `📞 СВЯЗЬ:\n`;
        message += `Telegram: t.me/+79650099647\n`;
        message += `Email: matservice@yandex.ru\n`;
        message += `Сайт: arenda-kovrov-mirum.ru`;
        
        // Используем метод копирования текста
        const tempTextArea = document.createElement('textarea');
        tempTextArea.value = message;
        tempTextArea.style.position = 'fixed';
        tempTextArea.style.left = '-9999px';
        document.body.appendChild(tempTextArea);
        tempTextArea.select();
        
        try {
            const successful = document.execCommand('copy');
            if (successful) {
                const telegramUrl = `https://t.me/+79650099647`;
                window.open(telegramUrl, '_blank');
                
                setTimeout(() => {
                    alert('✅ Текст тендерного расчета скопирован!\n\n' +
                          '1. В открывшемся Telegram нажмите на поле ввода сообщения\n' +
                          '2. Вставьте текст (Ctrl+V или долгое нажатие → Вставить)\n' +
                          '3. Отправьте сообщение\n\n' +
                          'Свяжемся с вами, как можно скорее!');
                }, 1000);
            } else {
                const encodedMessage = encodeURIComponent(message);
                const fallbackUrl = `https://t.me/+79650099647?text=${encodedMessage}`;
                window.open(fallbackUrl, '_blank');
                
                setTimeout(() => {
                    alert('Telegram открыт! Нажмите "Отправить" чтобы отправить тендерный расчет.\n\n' +
                          'Свяжемся с вами, как можно скорее!');
                }, 1000);
            }
        } catch (err) {
            console.error('Не удалось скопировать текст:', err);
            
            const encodedMessage = encodeURIComponent(message);
            const fallbackUrl = `https://t.me/+79650099647?text=${encodedMessage}`;
            window.open(fallbackUrl, '_blank');
            
            setTimeout(() => {
                alert('Telegram открыт! Нажмите "Отправить" чтобы отправить тендерный расчет.\n\n' +
                      'Свяжемся с вами, как можно скорее!');
            }, 1000);
        } finally {
            document.body.removeChild(tempTextArea);
        }
        
    } catch (error) {
        console.error('Ошибка отправки тендера в Telegram:', error);
        alert('Произошла ошибка. Пожалуйста, свяжитесь с нами напрямую через Telegram: @+79650099647');
    }
}


window.Calculator = {init: initCalculator, calculateTender, sendTenderToTelegram};
document.addEventListener('DOMContentLoaded',initCalculator);
