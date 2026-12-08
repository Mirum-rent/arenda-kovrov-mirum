(function (root, factory) {
    if (typeof module !== "undefined" && module.exports) {
        module.exports = factory(require("./service-cities.js"));
    } else {
        root.MirumServiceGeography = factory(root.MirumCitiesByRegion);
    }
})(globalThis, function (citiesByRegion) {
    "use strict";

    const khmao = "Ханты-Мансийский автономный округ — Югра";
    // География аренды из перечня сайта и опубликованного справочника калькулятора.
    const covered = new Set([
        "Москва", "Московская область", "Балашиха", "Реутов", "Подольск", "Санкт-Петербург",
        "Ленинградская область", "Екатеринбург", "Свердловская область", "Новосибирск",
        "Новосибирская область", "Уфа", "Республика Башкортостан", "Казань", "Республика Татарстан",
        "Краснодар", "Краснодарский край", "Ростов-на-Дону", "Ростовская область", "Сургут", khmao,
        "Тюмень", "Тюменская область", "Челябинск", "Челябинская область", "Нижний Новгород",
        "Нижегородская область", "Самара", "Самарская область", "Воронеж", "Воронежская область",
        "Волгоград", "Волгоградская область", "Пермь", "Пермский край", "Астрахань", "Астраханская область",
        "Саратов", "Саратовская область", "Омск", "Омская область", "Красноярск", "Красноярский край",
        "Владивосток", "Приморский край", "Иркутск", "Иркутская область", "Улан-Удэ", "Республика Бурятия",
        "Кемерово", "Кемеровская область", "Томск", "Томская область", "Ярославль", "Тула", "Тверь",
        "Брянск", "Белгород", "Калуга", "Рязань", "Рязанская область", "Липецк", "Иваново", "Кострома",
        "Псков", "Великий Новгород", "Калининград", "Мурманск", "Архангельск", "Петрозаводск", "Сыктывкар",
        "Вологда", "Ставрополь", "Грозный", "Махачкала", "Нальчик", "Владикавказ", "Черкесск", "Магас",
        "Йошкар-Ола", "Саранск", "Чебоксары", "Республика Чувашия", "Киров", "Оренбург", "Курган",
        "Ханты-Мансийск", "Чита", "Благовещенск", "Хабаровск", "Когалым", "Лянтор", "Пыть-Ях",
        "Владимир", "Муром", "Владимирская область"
    ]);
    const homonymousCityCoverage = {
        "Киров": "Кировская область",
        "Благовещенск": "Амурская область"
    };
    const shortNames = {
        "Москва": ["мск", "moscow"],
        "Московская область": ["подмосковье", "мо"],
        "Санкт-Петербург": ["петербург", "питер", "спб", "saint petersburg"],
        "Ленинградская область": ["ленобласть", "лен область"],
        "Екатеринбург": ["екб"],
        "Нижний Новгород": ["н новгород", "нн"],
        "Ростов-на-Дону": ["ростов на д", "ростов"],
        "Сергиев Посад": ["сергиевом посаде", "сергиева посада", "сергиеву посаду"],
        "Кемеровская область": ["кузбасс", "кемеровская область кузбасс"],
        "Республика Чувашия": ["чувашия", "чувашская республика"],
        "Республика Северная Осетия — Алания": ["северная осетия", "рсо алания", "алания"],
        [khmao]: ["хмао", "хмао югра", "югра", "ханты мансийский автономный округ", "ханты мансийский ао"]
    };
    const inflectionPrepositions = new Set(["на", "при", "у", "в", "под"]);
    const externalAddressWords = new Set(["улица", "ул", "улице", "проспект", "проспекте", "пр", "переулок", "переулке", "пер", "проезд", "шоссе", "площадь", "набережная"]);
    const placeIntroducers = new Set(["в", "из", "по", "до", "г", "город", "городе", "города", "работаете"]);
    const fixedWords = new Set(["обл", "респ", "хмао", "мск", "спб"]);
    const regionIndex = new Map();
    const cityIndex = new Map();

    function normalize(text) {
        return String(text ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^а-яa-z0-9]+/g, " ").trim();
    }

    function wordForms(word) {
        const forms = (length, endings) => [word, ...endings.map(ending => word.slice(0, -length) + ending)];
        if (inflectionPrepositions.has(word) || fixedWords.has(word) || !/^[а-я]{3,}$/.test(word)) return Array(6).fill(word);
        if (word.endsWith("ая")) return forms(2, ["ой", "ой", "ую", "ой", "ой"]);
        if (word.endsWith("яя")) return forms(2, ["ей", "ей", "юю", "ей", "ей"]);
        if (word.endsWith("ский") || word.endsWith("цкий")) return forms(2, ["ого", "ому", "ий", "им", "ом"]);
        if (word.endsWith("ий")) return forms(2, ["его", "ему", "ий", "им", "ем"]);
        if (/(ый|ой)$/.test(word)) return forms(2, ["ого", "ому", word.slice(-2), "ым", "ом"]);
        if (word.endsWith("ия")) return forms(1, ["и", "и", "ю", "ей", "и"]);
        if (word.endsWith("а")) return forms(1, [/[гкхжчшщ]а$/.test(word) ? "и" : "ы", "е", "у", "ой", "е"]);
        if (word.endsWith("я")) return forms(1, ["и", "е", "ю", "ей", "е"]);
        if (word.endsWith("ль") || word.endsWith("брь")) return forms(1, ["я", "ю", "ь", "ем", "е"]);
        if (word.endsWith("ь")) return forms(1, ["и", "и", "ь", "ью", "и"]);
        if (word.endsWith("й")) return forms(1, ["я", "ю", "й", "ем", "е"]);
        if (word.endsWith("о")) return forms(1, ["а", "у", "о", "ом", "е"]);
        if (word.endsWith("ы") || word.endsWith("и")) {
            const hard = /[гкхжчшщцы]и$/.test(word) || word.endsWith("ы");
            return forms(1, ["", hard ? "ам" : "ям", word.slice(-1), hard ? "ами" : "ями", hard ? "ах" : "ях"]);
        }
        if (/[бвгджзклмнпрстфхцчшщ]$/.test(word)) return [word, word + "а", word + "у", word, word + "ом", word + "е"];
        return Array(6).fill(word);
    }

    function nameForms(name) {
        const words = normalize(name).split(" ");
        const prepositionAt = words.findIndex(word => inflectionPrepositions.has(word));
        const forms = words.map((word, index) => prepositionAt >= 0 && index >= prepositionAt
            ? Array(6).fill(word) : wordForms(word));
        const variants = new Set(forms[0].map((_, form) => forms.map(word => word[form]).join(" ")));
        if (forms.length > 1 && prepositionAt < 0) {
            for (const ending of forms[forms.length - 1]) variants.add([...words.slice(0, -1), ending].join(" "));
        }
        return variants;
    }

    function add(index, phrase, location) {
        for (const alias of nameForms(phrase)) {
            const entries = index.get(alias) || [];
            if (!entries.includes(location)) entries.push(location);
            index.set(alias, entries);
        }
    }

    for (const [region, cities] of Object.entries(citiesByRegion || {})) {
        const regionLocation = { city: null, region };
        if (!cities.includes(region)) {
            add(regionIndex, region, regionLocation);
            if (region.endsWith(" область")) add(regionIndex, region.replace(/ область$/, " обл"), regionLocation);
            if (region.startsWith("Республика ")) {
                add(regionIndex, region.replace(/^Республика /, "респ "), regionLocation);
                add(regionIndex, region.replace(/^Республика /, ""), regionLocation);
            }
            for (const alias of shortNames[region] || []) add(regionIndex, alias, regionLocation);
        }
        for (const city of cities) {
            const location = { city, region };
            add(cityIndex, city, location);
            for (const alias of shortNames[city] || []) add(cityIndex, alias, location);
        }
    }

    function spans(words, index) {
        const matches = [];
        for (let start = 0; start < words.length; start++) {
            for (let end = Math.min(start + 6, words.length); end > start; end--) {
                const key = words.slice(start, end).join(" ");
                const entries = index.get(key);
                if (!entries) continue;
                matches.push({ start, end, entries });
                start = end - 1;
                break;
            }
        }
        return matches;
    }

    function isCityMention(span, words) {
        const previous = words[span.start - 1];
        if (externalAddressWords.has(previous)) return false;
        const name = words.slice(span.start, span.end).join(" ");
        // В вопросах об аренде слово «ковров» обычно означает предмет, а не город.
        return name !== "ковров" || words.length === 1 || placeIntroducers.has(previous);
    }

    function deduplicate(entries) {
        return [...new Set(entries)];
    }

    function priceKeyFor({ city, region }, priceData) {
        const keys = new Map(Object.keys(priceData || {}).map(key => [normalize(key), key]));
        // В калькуляторе название округа сокращено до ХМАО.
        return keys.get(normalize(city)) || keys.get(normalize(region)) || (region === khmao ? keys.get("хмао") : null) || null;
    }

    function locate({ city, region }, priceData) {
        const expectedRegion = homonymousCityCoverage[city];
        const servesCity = covered.has(city) && (!expectedRegion || region === expectedRegion);
        const serves = servesCity || covered.has(region);
        return { status: serves ? "covered" : "uncovered", city, region, priceKey: serves ? priceKeyFor({ city, region }, priceData) : null };
    }

    function empty(status, candidates) {
        const result = { status, city: null, region: null, priceKey: null };
        if (candidates?.length) result.candidates = candidates;
        return result;
    }

    function resolve(text, priceData) {
        const words = normalize(text).split(" ").slice(0, 100);
        const possibleCities = spans(words, cityIndex).filter(span => isCityMention(span, words));
        const regionSpans = spans(words, regionIndex).filter(region => !possibleCities.some(city =>
            city.start <= region.start && city.end >= region.end && city.end - city.start > region.end - region.start));
        const regions = deduplicate(regionSpans.flatMap(span => span.entries));
        const citySpans = possibleCities.filter(city =>
            !regionSpans.some(region => city.start < region.end && city.end > region.start));
        const cities = deduplicate(citySpans.flatMap(span => span.entries));
        const qualified = !regions.length ? cities : cities.filter(city => regions.some(region => city.region === region.region));

        if (qualified.length === 1) return locate(qualified[0], priceData);
        if (cities.length) return empty("ambiguous", qualified.length > 1 ? qualified : cities);
        if (regions.length === 1) return locate(regions[0], priceData);
        return empty(regions.length ? "ambiguous" : "unknown", regions);
    }

    return Object.freeze({ resolve });
});
