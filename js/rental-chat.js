(function () {
    'use strict';

    const destinations = {
        max: { label: 'MAX', url: 'https://max.ru/id3019008619_bot' },
        telegram: { label: 'Telegram', url: 'https://t.me/+79650099647' }
    };

    let chat;

    function loadStyle() {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/css/rental-chat.css?v=20261208';
        document.head.append(link);
    }

    function loadScript(path) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = path;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error('Не удалось загрузить ' + path));
            };
            document.head.append(script);
        });
    }

    async function initAssistant() {
        if (!window.priceData) {
            if (!window.rentalPrices) await loadScript('/js/rental-prices.js');
            await loadScript('/js/prices.js');
        }
        if (!window.MirumServiceGeography) {
            if (!window.MirumCitiesByRegion) {
                await loadScript('/js/service-cities.js?v=20261208');
            }
            await loadScript('/js/service-geography.js?v=20261208');
        }
        await window.MirumServiceGeography.load?.();
        if (!window.RentalAssistant) await loadScript('/js/rental-assistant.js?v=20261208');
        return window.RentalAssistant.create({ priceData: window.priceData });
    }

    function createChat() {
        const dialog = document.createElement('dialog');
        dialog.className = 'rental-chat ym-hide-content';
        dialog.setAttribute('aria-labelledby', 'rentalChatTitle');
        dialog.innerHTML = `
            <header class="rental-chat__header">
                <h2 id="rentalChatTitle">Помощник по аренде ковров</h2>
                <button type="button" class="rental-chat__close" aria-label="Закрыть чат">×</button>
            </header>
            <div class="rental-chat__body">
                <div class="rental-chat__messages" aria-label="История чата" role="log" aria-live="polite"></div>
                <div class="rental-chat__suggestions" hidden>
                    <button type="button" class="rental-chat__action">Подобрать ковёр</button>
                    <button type="button" class="rental-chat__action">Рассчитать стоимость</button>
                    <button type="button" class="rental-chat__action">Что нужно для договора?</button>
                </div>
                <form class="rental-chat__handoff" hidden>
                    <h3 tabindex="-1">Передать вопрос оператору</h3>
                    <p>Оператор ответит в выбранном мессенджере, как только освободится.</p>
                    <label>Как к вам обращаться?
                        <input class="ym-disable-keys" name="name" autocomplete="name" maxlength="120" required>
                    </label>
                    <label>Телефон или электронная почта
                        <input class="ym-disable-keys" name="contact" autocomplete="off" maxlength="160" required>
                    </label>
                    <fieldset>
                        <legend>Где продолжить разговор?</legend>
                        <label><input type="radio" name="channel" value="max" required> MAX</label>
                        <label><input type="radio" name="channel" value="telegram"> Telegram</label>
                    </fieldset>
                    <label class="rental-chat__consent"><input type="checkbox" name="consent" required>
                        <span>Согласен передать оператору имя, контакты и историю чата для ответа на мой вопрос.</span>
                    </label>
                    <p><a href="/privacy-policy.html#personal-data" target="_blank" rel="noopener noreferrer">Обработка персональных данных</a></p>
                    <div class="rental-chat__actions">
                        <button class="rental-chat__primary" type="submit">Подготовить передачу</button>
                        <button class="rental-chat__action" type="button" data-cancel-handoff>Вернуться в чат</button>
                    </div>
                </form>
                <section class="rental-chat__transfer" hidden aria-labelledby="rentalChatTransferTitle">
                    <h3 id="rentalChatTransferTitle" tabindex="-1">История готова к отправке</h3>
                    <p data-transfer-help></p>
                    <div class="rental-chat__actions">
                        <button class="rental-chat__primary" type="button" data-copy-history>Скопировать историю</button>
                        <a class="rental-chat__action" data-open-messenger target="_blank" rel="noopener noreferrer"></a>
                        <button class="rental-chat__action" type="button" data-download-history hidden>Скачать историю</button>
                    </div>
                    <p role="status" data-transfer-status></p>
                    <details data-history-preview>
                        <summary>Посмотреть, что будет передано</summary>
                        <textarea class="ym-disable-keys" aria-label="Полная история для оператора" rows="6" readonly></textarea>
                    </details>
                    <button class="rental-chat__action" type="button" data-edit-handoff>Изменить контакты или мессенджер</button>
                </section>
            </div>
            <form class="rental-chat__compose">
                <label for="rentalChatQuestion">Ваш вопрос</label>
                <div class="rental-chat__compose-row">
                    <textarea id="rentalChatQuestion" class="ym-disable-keys" rows="2" maxlength="6000" placeholder="Например, нужны ковры для двух входов в Подольске" disabled required></textarea>
                    <button type="submit" class="rental-chat__primary" disabled>Отправить</button>
                </div>
                <button class="rental-chat__operator" type="button" data-request-operator>Позвать оператора</button>
            </form>`;
        document.body.append(dialog);

        const elements = {
            body: dialog.querySelector('.rental-chat__body'),
            log: dialog.querySelector('.rental-chat__messages'),
            suggestions: dialog.querySelector('.rental-chat__suggestions'),
            compose: dialog.querySelector('.rental-chat__compose'),
            question: dialog.querySelector('#rentalChatQuestion'),
            send: dialog.querySelector('.rental-chat__compose button[type="submit"]'),
            operator: dialog.querySelector('[data-request-operator]'),
            handoff: dialog.querySelector('.rental-chat__handoff'),
            transfer: dialog.querySelector('.rental-chat__transfer'),
            preview: dialog.querySelector('[data-history-preview]'),
            prepared: dialog.querySelector('[data-history-preview] textarea'),
            copy: dialog.querySelector('[data-copy-history]'),
            download: dialog.querySelector('[data-download-history]'),
            messenger: dialog.querySelector('[data-open-messenger]'),
            help: dialog.querySelector('[data-transfer-help]'),
            status: dialog.querySelector('[data-transfer-status]')
        };
        const messages = [];
        let assistant;
        let initializing;
        let transferText = '';

        function scrollToLatest() {
            elements.body.scrollTop = elements.body.scrollHeight;
        }

        function addMessage(role, text) {
            messages.push({ role, text });
            const block = document.createElement('div');
            block.className = 'rental-chat__message';
            block.dataset.role = role;
            const label = document.createElement('strong');
            label.textContent = role === 'customer' ? 'Вы' : 'Помощник МИРУМ';
            const message = document.createElement('p');
            message.textContent = text;
            block.append(label, message);
            elements.log.append(block);
            scrollToLatest();
        }

        function prefillContact() {
            const fields = elements.handoff.elements;
            const previous = messages.filter(message => message.role === 'customer').map(message => message.text).reverse();
            if (!fields.contact.value) {
                for (const text of previous) {
                    const email = text.match(/[\w.+-]+@[\w.-]+\.[a-zа-я]{2,}/iu)?.[0];
                    const phone = text.match(/(?<![\d+])(?:\+7|8)[ \t(-]*\d{3}[ \t)-]*\d{3}[ \t-]*\d{2}[ \t-]*\d{2}(?!\d)/u)?.[0];
                    if (email || phone) {
                        fields.contact.value = [email, phone].filter(Boolean).join(', ');
                        break;
                    }
                }
            }
            if (!fields.name.value) {
                for (const text of previous) {
                    const name = text.match(/(?:меня зовут|зовите меня|можно обращаться)\s+([а-яёa-z-]+(?:[ \t]+[а-яёa-z-]+){0,2})(?=[,!.\n]|$)/iu)?.[1];
                    if (name) {
                        fields.name.value = name;
                        break;
                    }
                }
            }
        }

        function showHandoff() {
            prefillContact();
            elements.transfer.hidden = true;
            elements.handoff.hidden = false;
            elements.compose.hidden = true;
            elements.suggestions.hidden = true;
            elements.handoff.querySelector('h3').focus();
            elements.handoff.scrollIntoView({ block: 'nearest' });
        }

        function reply(text) {
            if (!assistant || !text) return;
            addMessage('customer', text);
            elements.suggestions.hidden = true;
            elements.question.value = '';
            const result = assistant.reply(text);
            addMessage('assistant', result.text);
            if (result.handoff) showHandoff();
            else elements.question.focus();
        }

        dialog.querySelector('.rental-chat__close').addEventListener('click', () => dialog.close());
        elements.compose.addEventListener('submit', event => {
            event.preventDefault();
            reply(elements.question.value.trim());
        });
        elements.question.addEventListener('keydown', event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                elements.compose.requestSubmit();
            }
        });
        elements.suggestions.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (button) reply(button.textContent);
        });
        elements.operator.addEventListener('click', showHandoff);
        dialog.querySelector('[data-cancel-handoff]').addEventListener('click', () => {
            elements.handoff.hidden = true;
            elements.compose.hidden = false;
            (assistant ? elements.question : elements.operator).focus();
        });
        dialog.querySelector('[data-edit-handoff]').addEventListener('click', showHandoff);

        elements.handoff.addEventListener('submit', event => {
            event.preventDefault();
            const data = new FormData(elements.handoff);
            const name = data.get('name').trim();
            const contact = data.get('contact').trim();
            const destination = destinations[data.get('channel')];
            if (!name || !contact || !destination || !data.has('consent')) return;

            const history = messages.map(entry => (entry.role === 'customer' ? 'Клиент: ' : 'Помощник: ') + entry.text);
            transferText = [
                'Обращение с сайта МИРУМ',
                'Как обращаться: ' + name,
                'Контакты: ' + contact,
                'Продолжить в ' + destination.label,
                ...(history.length ? ['', 'История переписки', ...history] : [])
            ].join('\n');
            elements.prepared.value = transferText;
            elements.preview.open = false;
            elements.messenger.href = destination.url;
            elements.messenger.textContent = 'Открыть ' + destination.label;
            elements.download.hidden = transferText.length <= 3500;
            elements.status.textContent = '';
            elements.help.textContent = 'Скопируйте историю, откройте ' + destination.label + ' и отправьте её в чат.';
            if (!elements.download.hidden) elements.help.textContent += ' Длинную историю можно прикрепить файлом.';
            elements.handoff.hidden = true;
            elements.transfer.hidden = false;
            elements.transfer.querySelector('h3').focus();
            elements.transfer.scrollIntoView({ block: 'nearest' });
        });

        elements.copy.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(transferText);
                elements.status.textContent = 'История скопирована. Вставьте её в сообщение и отправьте.';
            } catch {
                elements.preview.open = true;
                elements.prepared.focus();
                elements.prepared.select();
                elements.status.textContent = 'Текст выделен. Скопируйте его с помощью клавиатуры или меню.';
            }
        });

        elements.download.addEventListener('click', () => {
            const url = URL.createObjectURL(new Blob([transferText], { type: 'text/plain;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'mirum-chat.txt';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        return {
            open() {
                if (!dialog.open) dialog.showModal();
                if (assistant || initializing) return;
                elements.log.textContent = 'Загружаем помощника…';
                initializing = initAssistant().then(instance => {
                    assistant = instance;
                    elements.log.textContent = '';
                    addMessage('assistant', window.RentalAssistant.WELCOME);
                    elements.question.disabled = false;
                    elements.send.disabled = false;
                    elements.suggestions.hidden = elements.compose.hidden;
                }).catch(() => {
                    elements.log.textContent = 'Помощник пока недоступен. Вы можете обратиться к оператору.';
                }).finally(() => { initializing = null; });
            }
        };
    }

    function openChat() {
        if (!chat) chat = createChat();
        chat.open();
    }

    loadStyle();
    document.addEventListener('click', event => {
        if (event.target.closest('[data-rental-chat-open]')) openChat();
    });
    if (['open', 'max'].includes(new URLSearchParams(location.search).get('chat'))) openChat();
}());
