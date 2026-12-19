import { syncOverlayMountPoint } from "./ui.js";

export const RULES_CONTENT = {
    en: {
        title: "How to Play Chinese Checkers",
        closeLabel: "Got it",
        intro: "Race to move all 10 of your marbles from your starting triangle across the star board into the directly opposite triangle.",
        sections: [
            {
                heading: "🎯 Objective & Setup",
                items: [
                    { lead: "Players:", text: "2, 3, 4, or 6 players each start with 10 marbles in one star point." },
                    { lead: "Winning:", text: "The first player to occupy all 10 holes of their opposite home triangle wins." },
                    { lead: "No Capturing:", text: "Marbles are never removed from the board — you simply move or jump over them." }
                ]
            },
            {
                heading: "♟️ Valid Moves",
                items: [
                    { lead: "Single Step:", text: "Move one marble to any adjacent empty hole along the grid lines." },
                    { lead: "Standard Hops & Chains:", text: "Jump over an adjacent marble (yours or an opponent's) into the empty hole directly behind it. You may chain multiple hops in a single turn." },
                    { lead: "Symmetric Long Jumps:", text: "You can jump in a straight line over a single marble across an equal number of empty holes on both sides (up to 4 spaces to the jumped marble), as long as the path is clear. Long jumps can be combined into hop chains." }
                ]
            },
            {
                heading: "🕹️ Controls & Host Options",
                items: [
                    { lead: "Moving:", text: "Click or tap one of your marbles on your turn, then select a valid destination hole." },
                    { lead: "Hide Hints (Host Only):", text: "The room host (★) can toggle Hide Hints to disable highlighted destination rings for every player in the match." }
                ]
            }
        ]
    },
    ru: {
        title: "Правила игры — Китайские шашки",
        closeLabel: "Понятно",
        intro: "Переместите все 10 своих фишек из стартового треугольника через звездчатое поле в противоположный треугольник раньше соперников.",
        sections: [
            {
                heading: "🎯 Цель и начало игры",
                items: [
                    { lead: "Игроки:", text: "участвуют 2, 3, 4 или 6 игроков. У каждого по 10 фишек в своём луче звезды." },
                    { lead: "Победа:", text: "побеждает игрок, первым заполнивший все 10 лунок противоположного треугольника." },
                    { lead: "Без взятий:", text: "фишки никогда не снимаются с доски — их можно только перепрыгивать." }
                ]
            },
            {
                heading: "♟️ Как ходить",
                items: [
                    { lead: "Обычный шаг:", text: "передвиньте одну фишку на любую соседнюю свободную лунку по линии сетки." },
                    { lead: "Прыжки и цепочки:", text: "перепрыгните через соседнюю фишку (свою или чужую) в свободную лунку сразу за ней. За один ход можно выполнить целую цепочку прыжков." },
                    { lead: "Дальние симметричные прыжки:", text: "разрешено прыгать по прямой через одну фишку на равное число пустых лунок с обеих сторон (до 4 шагов до перепрыгиваемой фишки), если на пути нет других фишек. Дальние прыжки можно объединять в цепочки." }
                ]
            },
            {
                heading: "🕹️ Управление и настройки хоста",
                items: [
                    { lead: "Ход:", text: "в свой ход нажмите на свою фишку, а затем выберите доступную целевую лунку." },
                    { lead: "Скрыть подсказки (только хост):", text: "создатель комнаты (★) может включить режим Hide Hints, чтобы отключить подсветку возможных ходов для всех участников матча." }
                ]
            }
        ]
    },
    de: {
        title: "Spielregeln — Chinesisches Dame (Sternhalma)",
        closeLabel: "Verstanden",
        intro: "Bringe alle 10 deiner Murmeln als Erster aus deinem Startdreieck quer über das Sternbrett in das direkt gegenüberliegende Zieldreieck.",
        sections: [
            {
                heading: "🎯 Spielziel & Aufbau",
                items: [
                    { lead: "Spieler:", text: "2, 3, 4 oder 6 Spieler starten mit jeweils 10 Murmeln in einer Sternspitze." },
                    { lead: "Sieg:", text: "Wer zuerst alle 10 Felder des gegenüberliegenden Dreiecks mit seinen Murmeln besetzt, gewinnt." },
                    { lead: "Kein Schlagen:", text: "Murmeln werden nie vom Brett genommen — sie werden lediglich übersprungen." }
                ]
            },
            {
                heading: "♟️ Erlaubte Züge",
                items: [
                    { lead: "Einzelschritt:", text: "Bewege eine Murmel auf ein direkt benachbartes freies Feld entlang der Linien." },
                    { lead: "Sprünge & Sprungketten:", text: "Überspringe eine benachbarte Murmel (eigene oder gegnerische) auf das freie Feld dahinter. Mehrere Sprünge lassen sich in einem Zug verketten." },
                    { lead: "Symmetrische Weitsprünge:", text: "Du darfst in gerader Linie über eine einzelne Murmel springen, wenn davor und dahinter gleich viele freie Felder liegen (bis zu 4 Felder Abstand zur übersprungenen Murmel) und der Weg frei ist. Auch Weitsprünge sind als Kette kombinierbar." }
                ]
            },
            {
                heading: "🕹️ Steuerung & Host-Optionen",
                items: [
                    { lead: "Ziehen:", text: "Klicke oder tippe in deinem Zug auf eine eigene Murmel und wähle anschließend das Zielfeld." },
                    { lead: "Hinweise ausblenden (nur Host):", text: "Der Raum-Host (★) kann Hide Hints aktivieren, um die Zugmarkierungen für alle Spieler im Match auszublenden." }
                ]
            }
        ]
    }
};

function detectDefaultLang() {
    const saved = localStorage.getItem("cc_rules_lang");
    if (saved && RULES_CONTENT[saved]) return saved;
    const browserLang = (navigator.language || "en").slice(0, 2).toLowerCase();
    return RULES_CONTENT[browserLang] ? browserLang : "en";
}

let currentLang = detectDefaultLang();

export function renderRulesLanguage(lang) {
    currentLang = RULES_CONTENT[lang] ? lang : "en";
    localStorage.setItem("cc_rules_lang", currentLang);
    const content = RULES_CONTENT[currentLang];

    document.getElementById("rules-modal-title").textContent = content.title;
    document.getElementById("rules-got-it-btn").textContent = content.closeLabel;

    document.querySelectorAll(".lang-tab").forEach((tab) => {
        const isActive = tab.dataset.lang === currentLang;
        tab.classList.toggle("is-active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
    });

    const body = document.getElementById("rules-modal-body");
    body.innerHTML = "";

    const intro = document.createElement("p");
    intro.className = "rules-intro";
    intro.textContent = content.intro;
    body.appendChild(intro);

    content.sections.forEach((sec) => {
        const sectionEl = document.createElement("div");
        sectionEl.className = "rules-section";

        const h3 = document.createElement("h3");
        h3.textContent = sec.heading;
        sectionEl.appendChild(h3);

        const ul = document.createElement("ul");
        sec.items.forEach(({ lead, text }) => {
            const li = document.createElement("li");
            const strong = document.createElement("strong");
            strong.textContent = lead;
            li.append(strong, ` ${text}`);
            ul.appendChild(li);
        });
        sectionEl.appendChild(ul);
        body.appendChild(sectionEl);
    });
}

export function openRulesModal() {
    syncOverlayMountPoint();
    renderRulesLanguage(currentLang);
    document.getElementById("rules-modal-overlay").classList.remove("hidden");
    document.getElementById("close-rules-btn").focus();
}

export function closeRulesModal() {
    const overlay = document.getElementById("rules-modal-overlay");
    if (!overlay || overlay.classList.contains("hidden")) return false;
    overlay.classList.add("hidden");
    return true;
}

export function initRulesModal() {
    document.getElementById("open-rules-btn").addEventListener("click", openRulesModal);
    document.getElementById("sidebar-rules-btn").addEventListener("click", openRulesModal);
    document.getElementById("close-rules-btn").addEventListener("click", closeRulesModal);
    document.getElementById("rules-got-it-btn").addEventListener("click", closeRulesModal);

    document.getElementById("rules-modal-overlay").addEventListener("click", (event) => {
        if (event.target.id === "rules-modal-overlay") {
            closeRulesModal();
        }
    });

    document.querySelectorAll(".lang-tab").forEach((tab) => {
        tab.addEventListener("click", () => renderRulesLanguage(tab.dataset.lang));
    });
}