(function (root) {
    'use strict';

    const WELCOME = 'Здравствуйте! Помогу подобрать грязезащитные ковры и рассчитать аренду. Напишите город и размеры ковров или опишите входы.';
    const CONTRACT = [
        'Для договора пришлите данные по всем коврам и объектам. Если объектов несколько, можно приложить файл со списком.',
        '1. Размеры ковров.',
        '2. Количество ковров каждого размера.',
        '3. Как часто менять ковры.',
        '4. Адрес каждого объекта и ориентир, например название или вывеску.',
        '5. Имя и телефон контактного лица на каждом объекте.',
        '6. Реквизиты компании.',
        '7. Кто подписывает договор и на каком основании.',
        '8. Почтовый адрес, электронную почту и телефон для договора.'
    ].join('\n');

    const number = '\\d+(?:[.,]\\d+)?';
    const unit = '(миллиметр(?:а|ов|ах|ы)?|сантиметр(?:а|ов|ах|ы)?|метр(?:а|ов|ах|ы)?|мм|mm|см|cm|м|m)(?![а-яa-z])';
    const optionalUnit = `(?:${unit})?`;
    const dimensions = new RegExp(`(?<![\\d.,])(${number})\\s*${optionalUnit}\\s*(?:[×хx✕*]|на\\s+)\\s*(${number})\\s*${optionalUnit}`, 'gi');
    const wordNumber = { один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10 };
    const countToken = `(?:\\d+|${Object.keys(wordNumber).join('|')})`;
    const quantity = `(${countToken})\\s*(?:шт(?:ук(?:а|и)?|\\.)?|ков(?:е|ё)р|ковр(?:а|ов))(?![а-я])`;
    const quantityBefore = new RegExp(`${quantity}\\s*[,;:\\-—–]?\\s*$`, 'i');
    const quantityAfter = new RegExp(`^\\s*[,;:\\-—–]?\\s*\\(?(?:по\\s+)?${quantity}`, 'i');
    const roomPattern = /холл|тамбур|вестибюл|фойе|коридор|помещени/i;
    const entrancePattern = /вход|про[её]м|проход/i;
    const pricePattern = /стоим|стоит|цена|цену|тариф|рассчит|посчит|расчет|за месяц|за 4 недел|за четыре недел|одн[ауой]+ замен/i;
    const coveragePattern = /работа(?:ете|ем)|обслужива(?:ете|ем)|выезжа(?:ете|ем)|доставля(?:ете|ем)|доставка|географ/i;

    function normalize(text) {
        return text.toLowerCase().replaceAll('ё', 'е').trim();
    }

    function readCount(value) {
        const count = value ? wordNumber[normalize(value)] || Number(value) : 0;
        return Number.isSafeInteger(count) && count > 0 ? count : null;
    }

    function magnitude(value, units) {
        const numeric = Number(value.replace(',', '.'));
        if (!numeric || !Number.isFinite(numeric)) return null;
        if (/^(?:мм|mm|милли)/i.test(units)) return numeric / 10;
        if (/^(?:м$|m$|метр)/i.test(units)) return numeric * 100;
        return numeric;
    }

    function parseCadence(message) {
        const text = normalize(message);
        if (/(?:раз\s+в\s*(?:2|две)\s+недел|раз\s+в\s*14\s+дн|каждые\s+две\s+недел)/.test(text)) {
            return { label: '1 раз в две недели', visits: 2 };
        }
        if (/ежедневно|каждый\s+день/.test(text)) return { label: '7 раз в неделю', visits: 28 };
        if (/еженедельно|каждую\s+неделю/.test(text)) return { label: '1 раз в неделю', visits: 4 };
        const match = text.match(new RegExp(`(?:(${countToken})\\s+)?раз(?:а)?\\s*(?:в\\s+недел[юе]|/\\s*недел[юе]|/\\s*нед(?![а-я]))`));
        if (!match) return null;
        const count = match[1] ? readCount(match[1]) : 1;
        if (count < 1 || count > 7) return null;
        return { label: `${count} ${count >= 2 && count <= 4 ? 'раза' : 'раз'} в неделю`, visits: count * 4 };
    }

    function parseDimensions(message, defaultUnit) {
        const items = [];
        const totals = [];
        let room = null;
        let needsUnit = false;
        for (const rawLine of message.split(/[\r\n;]+/)) {
            const line = rawLine.replace(/^\s*\d+\s*(?:[)—–-]|\.\s)(?!\d)\s*/, '');
            const matches = Array.from(line.matchAll(dimensions));
            if (!matches.length) {
                const total = line.match(new RegExp(quantity, 'i'));
                if (total) totals.push(readCount(total[1]));
                continue;
            }
            for (const [index, match] of matches.entries()) {
                const [, widthValue, widthUnit, lengthValue, lengthUnit] = match;
                const impliedUnit = widthUnit || lengthUnit || defaultUnit;
                if (!impliedUnit && (/[.,]/.test(widthValue + lengthValue) || Math.max(Number(widthValue), Number(lengthValue)) <= 10)) {
                    needsUnit = true;
                    continue;
                }
                const width = magnitude(widthValue, widthUnit || impliedUnit);
                const length = magnitude(lengthValue, lengthUnit || impliedUnit);
                if (width === null || length === null) continue;
                const before = line.slice(index ? matches[index - 1].index + matches[index - 1][0].length : 0, match.index);
                const after = line.slice(match.index + match[0].length, matches[index + 1]?.index);
                const explicitQuantity = readCount((before.match(quantityBefore) || after.match(quantityAfter))?.[1]);
                const looksLikeMat = /ков(?:е|ё)?р|дорожк/i.test(before);
                if (roomPattern.test(before) && !looksLikeMat && explicitQuantity === null) {
                    room = [width, length];
                    continue;
                }
                items.push({ width, length, quantity: explicitQuantity });
            }
        }
        return { items, room, total: totals.length === 1 ? totals[0] : null, needsUnit };
    }

    function getConstraints(text) {
        const constraints = [];
        const limit = new RegExp(`(ширин[аыойу]|длин[аыойу])\\s*((?:не|как)\\s+(?:менее|более|минимум)|минимум|максимум|от|до|строго|ровно)\\s*(${number})\\s*${optionalUnit}`, 'gi');
        for (const [, dimension, condition, value, units] of text.matchAll(limit)) {
            const mode = normalize(condition);
            const min = /не\s+менее|как\s+минимум|^минимум$|^от$/.test(mode);
            const max = /не\s+более|^максимум$|^до$/.test(mode);
            constraints.push({ side: dimension.toLowerCase().startsWith('ширин') ? 0 : 1, min, max, value: magnitude(value, units || '') });
        }
        return constraints;
    }

    function dimensionsFit(pair, constraints) {
        return constraints.every(({ side, min, max, value }) => {
            if (min) return pair[side] >= value;
            if (max) return pair[side] <= value;
            return pair[side] === value;
        });
    }

    function getOptions(catalog, cadence) {
        return Object.keys(catalog).filter(key => !cadence || Number.isFinite(catalog[key][cadence.label])).map(key => {
            const pair = key.split('*').map(Number);
            return { key, pair };
        }).filter(({ pair }) => pair.length === 2 && pair.every(value => Number.isFinite(value) && value > 0));
    }

    function distances(pair, requested) {
        return pair.map((side, index) => Math.abs(side - requested[index]));
    }

    function closestSize(item, options, constraints) {
        const requested = [item.width, item.length];
        let best = null;
        for (const { key, pair } of options) {
            for (const orientation of [pair, [pair[1], pair[0]]]) {
                if (!dimensionsFit(orientation, constraints)) continue;
                const differences = distances(orientation, requested);
                const sum = differences[0] + differences[1];
                const longest = Math.max(...differences);
                if (!best || sum < best.sum || (sum === best.sum && longest < best.longest)) {
                    best = { key, pair: orientation, differences, sum, longest };
                }
            }
        }
        return best;
    }

    function findEntranceOptions(message, hall, pending) {
        const text = normalize(message);
        const entranceCount = new RegExp(`(${countToken})\\s*(?:вход(?:а|ов)?|проем(?:а|ов)?|проход(?:а|ов)?)(?![а-я])`, 'i');
        const countMatch = text.match(entranceCount);
        if (countMatch) hall.count = readCount(countMatch[1]);
        const widthsKeyword = /ширин[а-я]*(?:\s+(?:вход|проем|проход)[а-я]*)?\s*[:=]?\s*|(?:вход|проем|проход)[а-я]*\s*[:=]\s*/i;
        const keyword = text.match(widthsKeyword);
        let widthsText = keyword ? text.slice(keyword.index + keyword[0].length) : '';
        if (!widthsText && (pending || countMatch) && !roomPattern.test(text)) {
            widthsText = countMatch ? text.slice(countMatch.index + countMatch[0].length) : text;
        }
        const sameWidth = /^\s*по\s+/.test(widthsText);
        if (sameWidth) widthsText = widthsText.replace(/^\s*по\s+/, '');
        const values = [];
        const nextMeasurement = new RegExp(`^\\s*(${number})\\s*${optionalUnit}`, 'i');
        widthsText = widthsText.replace(/^[\s,:—–-]+/, '');
        while (widthsText.length) {
            const measurement = widthsText.match(nextMeasurement);
            if (!measurement) break;
            values.push(measurement);
            const rest = widthsText.slice(measurement[0].length);
            const separator = rest.match(/^\s*(?:[,;/]\s*|и\s+)(?=\d)/);
            if (!separator) break;
            widthsText = rest.slice(separator[0].length);
        }
        const trailingUnit = values.at(-1)?.[2] || '';
        const widths = values.map(([, value, valueUnit]) => {
            if (!valueUnit && !trailingUnit && /[.,]/.test(value)) return null;
            return magnitude(value, valueUnit || trailingUnit);
        });
        if (widths.length && widths.every(Boolean)) {
            if (!hall.count && widths.length === 1 && /ширин[а-я]+\s+(?:входа|проема|прохода)(?![а-я])/.test(text)) hall.count = 1;
            hall.widths = widths;
            hall.sameWidth = sameWidth && widths.length === 1 && hall.count > 1;
        }
    }

    function bestForEntrance(options, entranceWidth, room, constraints) {
        const target = entranceWidth + 30;
        const [roomWidth, roomLength] = room ? [...room].sort((a, b) => a - b) : [Infinity, Infinity];
        return options.filter(({ pair }) => {
            const [small, large] = [...pair].sort((a, b) => a - b);
            return pair[0] >= entranceWidth + 10 && pair[0] <= entranceWidth + 50 &&
                small <= roomWidth && large <= roomLength && dimensionsFit(pair, constraints);
        }).sort((a, b) => Math.abs(a.pair[0] - target) - Math.abs(b.pair[0] - target) || a.pair[1] - b.pair[1])[0];
    }

    function placeResult(place) {
        if (!place) return { status: 'unknown' };
        if (place.status) return place;
        return { ...place, status: place.ambiguous ? 'ambiguous' : place.supported ? 'covered' : 'uncovered' };
    }

    function formatSize(pair) {
        return `${pair[0]} × ${pair[1]} см`;
    }

    const currency = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const russianPlural = new Intl.PluralRules('ru-RU');
    function formatPrice(amount) {
        return `${currency.format(amount)} ₽`;
    }

    function formatReplacements(count) {
        const noun = { one: 'замена', few: 'замены', many: 'замен' }[russianPlural.select(count)];
        return `${count} ${noun}`;
    }

    function byTime(message, current) {
        if (/одн[ауой]+ замен|за замен|1 замен/i.test(message)) return 'replacement';
        if (/месяц/i.test(message)) return 'month';
        if (pricePattern.test(message)) return 'four-weeks';
        return current;
    }

    function defaultResolve(text, priceData) {
        if (root.MirumServiceGeography?.resolve) return root.MirumServiceGeography.resolve(text, priceData);
        const normalized = normalize(text).replace(/^[\s.!?]+|[\s.!?]+$/g, '');
        const key = Object.keys(priceData).find(place => normalize(place) === normalized);
        return key ? { status: 'covered', city: key, priceKey: key } : null;
    }

    function create({ priceData = root.priceData || {}, resolvePlace = defaultResolve } = {}) {
        const memory = { items: [], constraints: [], place: null, cadence: null, hall: null, pending: null, priceWindow: null, total: null, uncertainSizeMessage: null, ambiguousPlaceMessage: null };

        function respond(text, pending = null, handoff = false) {
            memory.pending = pending;
            return { text, handoff };
        }

        function priceFor(items, catalog, priceKey) {
            if (!memory.cadence) return respond('Как часто нужно менять ковры? От графика зависит стоимость одной замены. Например, раз в неделю или раз в две недели.', 'cadence');
            const count = items.reduce((sum, item) => sum + (item.quantity || 0), 0);
            if (!memory.hall && memory.total && count > 0 && !items.some(item => item.quantity === null) && count !== memory.total) {
                return respond(`Указано ${memory.total} шт., а по позициям получается ${count} шт. Уточните общее количество или пришлите количество по каждой позиции.`, 'quantity');
            }
            if (items.some(item => item.quantity === null)) {
                return respond(items.length === 1 ? 'Сколько ковров этого размера нужно?' : 'Сколько ковров нужно по каждому размеру? Можно указать количество по порядку списка.', 'quantity');
            }
            const total = items.reduce((sum, item) => sum + catalog[item.option.key][memory.cadence.label] * item.quantity, 0);
            const lines = [`График — ${memory.cadence.label}.`, `Одна замена ${count === 1 ? 'ковра' : 'всех ковров'} — ${formatPrice(total)}.`, `Четыре недели (${formatReplacements(memory.cadence.visits)} по этому графику) — ${formatPrice(total * memory.cadence.visits)}.`];
            if (memory.priceWindow === 'month') lines.push('За календарный месяц сумма зависит от количества замен по графику в этом месяце.');
            lines.push(priceKey === 'Москва' || priceKey === 'Санкт-Петербург' ? 'Цены без НДС.' : 'Цены ориентировочные, без НДС. Уточним стоимость и маршрут по адресу объекта.');
            return respond(lines.join('\n'));
        }

        function proposeMats(catalog, place) {
            const options = getOptions(catalog, memory.cadence);
            if (!options.length) return respond('По этому городу и графику нужно уточнить варианты у оператора. Могу передать вопрос.', null, true);
            const matches = memory.items.map(item => ({ ...item, option: closestSize(item, options, memory.constraints) }));
            const hasSubstitution = matches.some(item => item.option?.sum > 0);
            const lines = [];
            if (hasSubstitution) lines.push('В списке есть нестандартные для нашей линейки размеры. Вот ближайшие варианты.');
            for (const [index, item] of matches.entries()) {
                const requested = formatSize([item.width, item.length]);
                const offered = item.option ? formatSize(item.option.pair) : 'подходящий размер уточнит оператор';
                lines.push(`${index + 1}. ${requested} → ${offered}${item.quantity ? `, ${item.quantity} шт.` : ''}`);
            }
            if (matches.some(item => !item.option)) return respond([...lines, 'Могу передать запрос оператору.'].join('\n'), null, true);
            const narrow = matches.flatMap((item, index) => {
                const decrease = item.width - item.option.pair[0];
                return decrease >= 50 ? [`позиция ${index + 1} — уже на ${decrease} см`] : [];
            });
            if (narrow.length) lines.push(`Проверьте, подходит ли ширина: ${narrow.join(', ')}.`);
            lines.push('В отдельных городах фактические размеры могут отличаться примерно на 10 см.');
            if (memory.cadence || memory.priceWindow) {
                const pricing = priceFor(matches, catalog, place.priceKey);
                return { ...pricing, text: [...lines, '', pricing.text].join('\n') };
            }
            return respond(lines.join('\n'));
        }

        function proposeEntrances(catalog) {
            const { room, count, widths, sameWidth } = memory.hall;
            if (!count) return respond('Сколько входов нужно оборудовать и какова ширина каждого прохода? Например, два входа шириной 100 и 120 см.', 'entrances');
            if (widths.length !== count && !sameWidth) return respond(`Напишите ширину ${count === 1 ? 'прохода' : 'каждого из проходов'} в сантиметрах.`, 'entrances');
            const options = getOptions(catalog, memory.cadence);
            const optionsPerEntrance = widths.map(width => bestForEntrance(options, width, room, memory.constraints));
            const lines = ['Для каждого входа подбираю ковёр с запасом 5–25 см с каждой стороны.'];
            for (const [index, width] of widths.entries()) {
                const offer = optionsPerEntrance[index];
                const range = `ширина ковра ${width + 10}–${width + 50} см`;
                const description = offer ? `${formatSize(offer.pair)} (${range} для этого входа)` : `${range}, конкретный вариант уточнит оператор`;
                lines.push(sameWidth ? `${count} входов шириной ${width} см — ${description} для каждого.` : `${index + 1}. Проход ${width} см — ${description}.`);
            }
            if (optionsPerEntrance.some(option => !option)) return respond([...lines, 'Могу передать запрос оператору.'].join('\n'), null, true);
            lines.push('В отдельных городах фактические размеры могут отличаться примерно на 10 см.');
            if (memory.cadence || memory.priceWindow) {
                const items = optionsPerEntrance.map(option => ({ option, quantity: sameWidth ? count : 1 }));
                const pricing = priceFor(items, catalog, memory.place.priceKey);
                return { ...pricing, text: [...lines, '', pricing.text].join('\n') };
            }
            return respond(lines.join('\n'));
        }

        function updateQuantities(text, parsed) {
            if (parsed.items.length) {
                memory.items = parsed.items;
                memory.hall = null;
                memory.total = parsed.total;
            } else if (parsed.total) {
                memory.total = parsed.total;
            } else if (memory.pending === 'quantity') {
                const amounts = text.match(/^\s*\d+(?:\s*[,;]\s*\d+)*\s*$/)?.[0].match(/\d+/g)?.map(Number);
                if (amounts?.length === memory.items.length && amounts.every(amount => amount > 0)) {
                    memory.items.forEach((item, index) => { item.quantity = amounts[index]; });
                    memory.total = amounts.reduce((sum, amount) => sum + amount, 0);
                } else if (amounts?.length === 1 && amounts[0] > 0) {
                    memory.total = amounts[0];
                }
            }
            if (!memory.total || !memory.items.length) return;
            const unspecified = memory.items.filter(item => item.quantity === null);
            const known = memory.items.reduce((sum, item) => sum + (item.quantity || 0), 0);
            if (unspecified.length === 1 && memory.total > known) unspecified[0].quantity = memory.total - known;
            else if (memory.total - known === unspecified.length) unspecified.forEach(item => { item.quantity = 1; });
        }

        return {
            getContext() {
                return { city: memory.place?.city || null, region: memory.place?.region || null, cadence: memory.cadence?.label || null,
                    items: memory.items.map(item => ({ ...item })), entranceWidths: [...(memory.hall?.widths || [])] };
            },

            reply(value) {
                let text = String(value || '').trim();
                let normalized = normalize(text);
                if (!text || /^(здравствуйте|добрый (?:день|вечер)|привет)[!?., ]*$/.test(normalized)) return respond(WELCOME);
                if (/оператор|менеджер|живого человека|сотрудник|позовите человека/.test(normalized)) return respond('Могу передать ваш вопрос оператору.', null, true);
                if (/договор|реквизит|какие документы/.test(normalized)) return respond(CONTRACT);
                if (/^(спасибо|благодарю)[!. ]*$/.test(normalized)) return respond('Пожалуйста!');

                const pending = memory.pending;
                if (memory.ambiguousPlaceMessage && pending === 'ambiguous') {
                    text = `${text}\n${memory.ambiguousPlaceMessage}`;
                    normalized = normalize(text);
                }
                const place = placeResult(resolvePlace(text, priceData));
                if (place.status === 'ambiguous') {
                    const regions = (place.candidates || place.matches || []).map(candidate => typeof candidate === 'string' ? candidate : candidate.region).filter(Boolean);
                    memory.ambiguousPlaceMessage ||= text;
                    return respond(`Уточните регион${regions.length ? ` (${[...new Set(regions)].join(', ')})` : ''}.`, 'ambiguous');
                }
                memory.ambiguousPlaceMessage = null;
                if (place.status === 'covered') memory.place = place;
                if (place.status === 'uncovered') {
                    memory.place = null;
                    return respond(`Обслуживание ${place.city ? `в этом городе (${place.city})` : 'по вашему адресу'} уточнит оператор. Могу передать запрос.`, null, true);
                }

                let parsed = parseDimensions(text, '');
                const unitOnly = normalized.match(new RegExp(`^(?:в\\s+)?${unit}[.!]?$`, 'i'));
                if (memory.uncertainSizeMessage && unitOnly) {
                    parsed = parseDimensions(memory.uncertainSizeMessage, unitOnly[1]);
                    memory.uncertainSizeMessage = null;
                }
                if (parsed.needsUnit) {
                    memory.uncertainSizeMessage = text;
                    return respond('Уточните единицы размера: миллиметры, сантиметры или метры?', 'units');
                }
                const constraints = getConstraints(text);
                if (constraints.length) memory.constraints = constraints;
                const cadence = parseCadence(text);
                if (cadence) memory.cadence = cadence;
                memory.priceWindow = byTime(normalized, memory.priceWindow);
                updateQuantities(text, parsed);
                if (parsed.room) {
                    memory.items = [];
                    memory.hall = { room: parsed.room, count: null, widths: [] };
                } else if (!memory.hall && !parsed.items.length && (entrancePattern.test(text) || (roomPattern.test(text) && /ширин|подобра/i.test(text)))) {
                    memory.hall = { room: null, count: null, widths: [] };
                }
                if (memory.hall) findEntranceOptions(text, memory.hall, pending === 'entrances' || pending === 'place');

                const wantsCoverage = coveragePattern.test(normalized) || (pending === 'coverage' && place.status === 'covered');
                const hasNewRequestDetails = parsed.items.length || parsed.room || constraints.length || cadence || parsed.total ||
                    (memory.hall && entrancePattern.test(text));
                const wantsPrice = pricePattern.test(normalized);
                if (wantsCoverage && !hasNewRequestDetails && !wantsPrice) {
                    if (place.status !== 'covered') return respond('В каком городе находится объект? Если есть несколько одноимённых городов, укажите область.', 'coverage');
                    const location = place.city && place.region && place.city !== place.region
                        ? `${place.city} (${place.region})` : place.city || place.region;
                    return respond(`Да, работаем. ${location} входит в зону обслуживания. Пришлите адрес объекта, и мы подберём ковры и график замены.`);
                }

                const continuing = ['place', 'sizes', 'cadence', 'quantity', 'entrances', 'units'].includes(pending);
                if (!hasNewRequestDetails && !wantsPrice && !continuing && !/подбор|подобрать|какие размеры/.test(normalized)) {
                    if (place.status === 'covered') return respond('Да, работаем. Напишите нужные размеры ковров или ширину каждого входа.', 'sizes');
                    return respond('Могу помочь с размерами, ценами и договором или передать ваш вопрос оператору.', null, true);
                }

                if (!memory.place) {
                    const questions = ['В каком городе находится объект? Если есть несколько одноимённых городов, укажите область.'];
                    if (memory.hall && !memory.hall.count) questions.push('Сколько входов нужно оборудовать и какова ширина каждого прохода?');
                    return respond(questions.join(' '), 'place');
                }
                const catalog = priceData[memory.place.priceKey];
                if (!catalog) return respond('Да, работаем по этому направлению. Размеры и стоимость по вашему адресу уточнит оператор. Могу передать запрос.', null, true);
                if (memory.hall) return proposeEntrances(catalog);
                if (!memory.items.length) {
                    const intro = memory.priceWindow === 'month' ? 'За календарный месяц сумма зависит от количества замен по графику. ' : '';
                    return respond(`${intro}Укажите размеры и количество ковров или ширину входов. Например, 2 ковра 85 × 150 см.`, 'sizes');
                }
                return proposeMats(catalog, memory.place);
            }
        };
    }

    root.RentalAssistant = { WELCOME, create };
})(globalThis);
