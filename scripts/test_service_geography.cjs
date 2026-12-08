const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const citiesByRegion = require("../js/service-cities.js");
const geography = require("../js/service-geography.js");

const site = path.resolve(__dirname, "..");
const quiet = { log() {} };
const calculator = vm.createContext({ window: {}, console: quiet });
for (const filename of ["rental-prices.js", "prices.js"]) {
    vm.runInContext(fs.readFileSync(path.join(site, "js", filename), "utf8"), calculator);
}
const prices = calculator.window.priceData;

const cases = [
    ["Работаете в Подольске?", "covered", "Подольск", "Московская область", "Московская область"],
    ["Работаете в Ахтубинске?", "covered", "Ахтубинск", "Астраханская область", "Астраханская область"],
    ["А в Нижнем Тагиле можно?", "covered", "Нижний Тагил", "Свердловская область", "Свердловская область"],
    ["в Нижнем Новгороде", "covered", "Нижний Новгород", "Нижегородская область", "Нижний Новгород"],
    ["в Питере", "covered", "Санкт-Петербург", "Санкт-Петербург", "Санкт-Петербург"],
    ["Киров", "ambiguous", null, null, null],
    ["В Кирове, Кировская область?", "covered", "Киров", "Кировская область", null],
    ["В Кирове Калужской области?", "uncovered", "Киров", "Калужская область", null],
    ["В Благовещенске работают?", "ambiguous", null, null, null],
    ["г. Подольск, Московская обл., ул. Чехова 7", "covered", "Подольск", "Московская область", "Московская область"],
    ["Советский, ХМАО", "covered", "Советский", "Ханты-Мансийский автономный округ — Югра", "ХМАО"],
    ["в Краснодарском крае", "covered", null, "Краснодарский край", null],
    ["в Ленинградской области", "covered", null, "Ленинградская область", "Ленинградская область"],
    ["в Ленинградской обл.", "covered", null, "Ленинградская область", "Ленинградская область"],
    ["Клин", "covered", "Клин", "Московская область", "Московская область"],
    ["Если у нас холл 5х3 м в Москве", "covered", "Москва", "Москва", "Москва"],
    ["Адрес: Графский пер. д. 8а\n5 шт.\n1 — 240 на 240\n2 —160 на 300", "unknown", null, null, null],
    ["Нужен ковер 1 раз в неделю", "unknown", null, null, null],
    ["Цена аренды ковров", "unknown", null, null, null],
    ["Цена аренды ковров в Москве", "covered", "Москва", "Москва", "Москва"],
    ["Работаете в Коврове?", "covered", "Ковров", "Владимирская область", "Владимирская область"],
    ["Архангельская область", "uncovered", null, "Архангельская область", null],
    ["А в Башкортостане?", "covered", null, "Республика Башкортостан", "Республика Башкортостан"]
];

for (const [phrase, ...expected] of cases) {
    test(phrase, () => {
        const { status, city, region, priceKey } = geography.resolve(phrase, prices);
        assert.deepEqual([status, city, region, priceKey], expected);
    });
}

test("все города в справочнике распознаются", () => {
    for (const [region, cities] of Object.entries(citiesByRegion)) {
        for (const city of cities) {
            const result = geography.resolve(city, prices);
            const exact = result.city === city && result.region === region;
            const candidatePresent = result.candidates?.some(candidate => candidate.city === city && candidate.region === region);
            assert.ok(exact || candidatePresent, `${city}, ${region}`);
        }
    }
});

test("все зоны из перечня сайта поддерживаются", () => {
    const header = fs.readFileSync(path.join(site, "includes", "header.js"), "utf8");
    const list = /<p>(Москва, Московская область, Балашиха, Реутов, Подольск,[^<]+)\.<\/p>/.exec(header);
    assert.ok(list, "В шапке не найден перечень городов и регионов");
    for (const place of list[1].split(", ")) {
        const result = geography.resolve(place, prices);
        const coveredInterpretation = result.candidates?.some(candidate =>
            geography.resolve(`${candidate.city}, ${candidate.region}`, prices).status === "covered");
        assert.ok(result.status === "covered" || coveredInterpretation, place);
    }
});
