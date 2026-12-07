(function () {
    'use strict';

    const email = 'matservice@yandex.ru';
    const subject = 'Обращение с сайта';
    const telegram = 'https://t.me/+79650099647';

    function openDraft(data, form, channel) {
        const lines = [
            'Как обращаться: ' + data.name,
            data.phone && 'Телефон: ' + data.phone,
            data.email && 'Почта: ' + data.email,
            data.category && 'Категория: ' + data.category,
            data.message && '\r\nСообщение:\r\n' + data.message,
            '\r\nСтраница: ' + window.location.origin + window.location.pathname
        ].filter(Boolean);
        const body = lines.join('\r\n');
        const link = document.createElement('a');
        if (channel === 'telegram') {
            link.href = telegram + '?text=' + encodeURIComponent(subject + '\r\n\r\n' + body);
            link.target = '_blank';
            link.rel = 'noopener';
        } else {
            link.href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) +
                '&body=' + encodeURIComponent(body);
        }
        link.click();

        const status = form.querySelector('[data-draft-status]');
        if (status) {
            status.textContent = channel === 'telegram' ?
                'Отправьте подготовленное сообщение в Telegram.' :
                'Отправьте черновик в почтовой программе. Если она не открылась, напишите на ' + email + '.';
        }
        if (localStorage.getItem('cookiesAccepted') === 'true' && typeof window.ym === 'function') {
            window.ym(100898517, 'reachGoal', 'form_consent_given');
        }
    }

    function bindForm(form) {
        const { name, phone, email, consent, category, message } = form.elements;
        name.addEventListener('input', () => name.setCustomValidity(''));
        phone.addEventListener('input', () => phone.setCustomValidity(''));
        email.addEventListener('input', () => phone.setCustomValidity(''));

        form.addEventListener('submit', event => {
            event.preventDefault();
            if (!consent.checked || !form.reportValidity()) return;

            const data = {
                name: name.value.trim(),
                phone: phone.value.trim(),
                email: email.value.trim(),
                message: message.value.trim(),
                category: category?.value ? category.selectedOptions[0].textContent : ''
            };
            if (!data.name) {
                name.setCustomValidity('Укажите, как к вам обращаться.');
                name.reportValidity();
                return;
            }
            if (!data.phone && !data.email) {
                phone.setCustomValidity('Укажите телефон или электронную почту.');
                phone.reportValidity();
                return;
            }
            const validPhone = /^\+?[\d\s().-]+$/.test(data.phone) &&
                /^\d{10,15}$/.test(data.phone.replace(/\D/g, ''));
            if (data.phone && !validPhone) {
                phone.setCustomValidity('Проверьте номер телефона.');
                phone.reportValidity();
                return;
            }
            openDraft(data, form, event.submitter?.value);
        });
    }

    // Совместимость с подтверждением формы в общем футере.
    window.FormsManager = {
        submitFormWithConsent: (data, form) => {
            openDraft({ ...data, message: data.message || data.question }, form, 'telegram');
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('form[data-contact-draft]').forEach(bindForm);
    });
})();
