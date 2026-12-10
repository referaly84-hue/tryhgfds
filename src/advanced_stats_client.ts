/* Клиентский модуль расширенной статистики: xPTS, дуэты, джокеры, вратари (Save% и сухие минуты), ВАР/ЭСК, посещаемость, Книга рекордов */

export {};

declare global {
  interface Window {
    __RPL_ADV_STATS__?: {
      renderAnalyticsTab: (host: HTMLElement, comp: string, helpers: AdvStatsHelpers) => Promise<void>;
      renderVarEskTab: (host: HTMLElement, comp: string, helpers: AdvStatsHelpers) => Promise<void>;
      renderAttendanceTab: (host: HTMLElement, comp: string, helpers: AdvStatsHelpers) => Promise<void>;
      renderRecordsTab: (host: HTMLElement, comp: string, helpers: AdvStatsHelpers) => Promise<void>;
    };
  }
}

export interface AdvStatsHelpers {
  api: (path: string, body?: any) => Promise<any>;
  e: (s: any) => string;
  fmtD: (d: string) => string;
  compName: (id: string) => string;
}

const STATE = {
  attTopMode: "abs" as "abs" | "pct",
  recScope: "season" as "season" | "all",
};

function ensureAdvStatsStyles() {
  if (typeof document === "undefined") return;
  let st = document.getElementById("rpl_adv_stats_styles") as HTMLStyleElement | null;
  if (!st) {
    st = document.createElement("style");
    st.id = "rpl_adv_stats_styles";
    document.head.appendChild(st);
  }
  st.textContent = `
    .adv-stack{display:flex;flex-direction:column;gap:16px}
    .adv-hero{
      background:linear-gradient(135deg,#0d2f21 0%,#174c35 100%);
      color:#fff;border-radius:12px;padding:18px 20px;border:1px solid #1e6243;
      display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;
    }
    .adv-hero h2{margin:0 0 4px;font:700 18px Unbounded,sans-serif;color:#fff}
    .adv-hero-sub{font-size:13px;color:#cfe3d6;line-height:1.45;max-width:68ch}
    .adv-kpi-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px}
    .adv-kpi{
      background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:13px 15px;
      font-variant-numeric:tabular-nums;
    }
    .adv-kpi-lbl{font-size:12px;color:var(--muted);font-weight:600}
    .adv-kpi-val{font:700 22px Unbounded,sans-serif;color:var(--deep);margin-top:4px;line-height:1.15}
    .adv-kpi-sub{font-size:12px;color:var(--muted);margin-top:4px}
    .adv-sec-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
    .adv-sec-head h3{margin:0;font-size:15.5px;display:flex;align-items:center;gap:7px}
    .adv-delta{display:inline-flex;align-items:center;gap:3px;font-weight:700;font-size:12px;padding:2px 7px;border-radius:5px;font-variant-numeric:tabular-nums}
    .adv-delta.pos{background:#dcfce7;color:#166534;border:1px solid #bbf7d0}
    .adv-delta.neg{background:#fee2e2;color:#991b1b;border:1px solid #fecaca}
    .adv-delta.neu{background:var(--soft);color:var(--muted);border:1px solid var(--line)}
    .adv-bar-track{width:84px;height:7px;background:var(--line);border-radius:4px;overflow:hidden;display:inline-block;vertical-align:middle;margin-right:6px}
    .adv-bar-fill{height:100%;border-radius:4px}
    .adv-grid-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
    @media(max-width:860px){.adv-grid-2{grid-template-columns:minmax(0,1fr)}}
    .adv-rec-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:14px}
    .adv-rec-card{
      background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:15px 16px;
      border-top:4px solid var(--green);display:flex;flex-direction:column;justify-content:space-between;gap:10px;
      transition:box-shadow .15s,border-color .15s;
    }
    .adv-rec-card:hover{box-shadow:0 4px 14px rgba(13,47,33,.08);border-color:var(--green2)}
    .adv-rec-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .adv-rec-title{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
    .adv-rec-val{font:800 22px Unbounded,sans-serif;color:var(--deep);font-variant-numeric:tabular-nums}
    .adv-rec-main{font-size:14.5px;font-weight:700;color:var(--ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .adv-rec-meta{font-size:12.5px;color:var(--muted);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px dashed var(--line)}
    .adv-click{cursor:pointer;font-weight:600;color:var(--ink)}
    .adv-click:hover{color:var(--green);text-decoration:underline}
    .adv-num{font-variant-numeric:tabular-nums}
  `;
}

function fmtNum(n: any): string {
  return Number(n || 0).toLocaleString("ru-RU");
}

function fmtSigned(n: number, decimals = 0): string {
  const v = Number(n || 0);
  const str = decimals > 0 ? Math.abs(v).toFixed(decimals) : String(Math.abs(v));
  if (v > 0) return "+" + str;
  if (v < 0) return "−" + str;
  return decimals > 0 ? (0).toFixed(decimals) : "0";
}

function deltaBadgeHtml(val: number, decimals = 0, suffix = ""): string {
  const cls = val > 0 ? "pos" : val < 0 ? "neg" : "neu";
  return `<span class="adv-delta ${cls}">${fmtSigned(val, decimals)}${suffix}</span>`;
}

function playerCellHtml(e: (s: any) => string, pid: string, name: string): string {
  if (pid && !String(pid).startsWith("match_")) {
    return `<span class="adv-click" data-player-stats="${e(pid)}">${e(name)}</span>`;
  }
  return `<b>${e(name)}</b>`;
}

function teamCellHtml(e: (s: any) => string, tid: string, name: string, logo: string): string {
  return `<div class="t-cell ${tid ? "team-clickable" : ""}" ${tid ? `data-open-team-stats="${e(tid)}"` : ""} title="Открыть статистику команды">${logo ? `<img class="t-logo" src="${e(logo)}" alt=""/>` : ""}<span>${e(name)}</span></div>`;
}

function renderTabError(host: HTMLElement, e: (s: any) => string, err: any, onRetry: () => void) {
  host.innerHTML = `<div class="panel" style="text-align:center;padding:24px"><div class="empty" style="margin-bottom:10px">Не удалось загрузить раздел: ${e(err?.message || "ошибка сети")}</div><button type="button" class="btn sm" data-adv-retry="1">Повторить</button></div>`;
  const btn = host.querySelector("[data-adv-retry]") as HTMLElement | null;
  if (btn) btn.onclick = onRetry;
}

async function renderAnalyticsTab(host: HTMLElement, comp: string, helpers: AdvStatsHelpers) {
  ensureAdvStatsStyles();
  const { api, e } = helpers;
  host.innerHTML = `<div class="panel"><div class="empty">Загрузка аналитики (ожидаемые очки, дуэты, джокеры, вратари)…</div></div>`;

  let d: any;
  try {
    d = await api(`/stats/analytics?comp=${encodeURIComponent(comp)}&scope=comp`);
  } catch (err) {
    renderTabError(host, e, err, () => { void renderAnalyticsTab(host, comp, helpers); });
    return;
  }
  const xpts = Array.isArray(d.xptsTable) ? d.xptsTable : [];
  const duos = Array.isArray(d.duos) ? d.duos : [];
  const jokers = Array.isArray(d.jokers) ? d.jokers : [];
  const goalkeepers = Array.isArray(d.goalkeepers) ? d.goalkeepers : [];

  const maxLucky = [...xpts].filter((x) => x.m > 0).sort((a, b) => b.ptsDiff - a.ptsDiff)[0];
  const maxUnlucky = [...xpts].filter((x) => x.m > 0).sort((a, b) => a.ptsDiff - b.ptsDiff)[0];
  const topDuo = duos[0];
  const topJoker = jokers[0];
  const bestStreakGk = [...goalkeepers].sort((a, b) => b.bestCleanStreakMin - a.bestCleanStreakMin)[0];

  host.innerHTML = `
  <div class="adv-stack">
    <div class="adv-hero">
      <div>
        <h2>📈 Справедливая таблица (xPTS) и Аналитика · ${e(d.compName || helpers.compName(comp))}</h2>
        <div class="adv-hero-sub">
          Показывает, кто в турнире по качеству игры заслуживал больше очков, а кому повезло с реализацией. Ниже — самые опасные связки игроков, лучшие «джокеры» со скамейки и рейтинг надёжности вратарей.
        </div>
      </div>
    </div>

    <div class="adv-kpi-row">
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🍀 Повезло больше всех</div>
        <div class="adv-kpi-val" style="font-size:17px">${maxLucky ? e(maxLucky.team) : "—"}</div>
        <div class="adv-kpi-sub">${maxLucky ? `Набрали ${maxLucky.pts} очков, хотя по моментам наиграли на ${maxLucky.xPts.toFixed(2)} (${fmtSigned(maxLucky.ptsDiff, 2)})` : "Нет данных"}</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">😤 Недобор очков</div>
        <div class="adv-kpi-val" style="font-size:17px">${maxUnlucky ? e(maxUnlucky.team) : "—"}</div>
        <div class="adv-kpi-sub">${maxUnlucky ? `Набрали ${maxUnlucky.pts} очков, хотя по игре заслуживали ${maxUnlucky.xPts.toFixed(2)} (${fmtSigned(maxUnlucky.ptsDiff, 2)})` : "Нет данных"}</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🤝 Лучшая связка «Пас → Гол»</div>
        <div class="adv-kpi-val" style="font-size:16px">${topDuo ? `${e(topDuo.primaryName)} + ${e(topDuo.secondaryName)}` : "—"}</div>
        <div class="adv-kpi-sub">${topDuo ? `${topDuo.totalGoals} совместных голов (${e(topDuo.team)})` : "Пока нет голевых связок"}</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">${topJoker ? "🃏 Лучший запасной (джокер)" : "🧤 Рекорд вратаря без голов"}</div>
        <div class="adv-kpi-val" style="font-size:16px">${topJoker ? `${e(topJoker.name)} (${topJoker.subGa} Г+П)` : bestStreakGk ? `${e(bestStreakGk.name)}` : "—"}</div>
        <div class="adv-kpi-sub">${bestStreakGk ? `Макс. серия без голов: ${bestStreakGk.bestCleanStreakMin} мин (${e(bestStreakGk.name)})` : "Нет данных"}</div>
      </div>
    </div>

    <!-- Таблица ожидаемых очков (xPTS) -->
    <div class="panel">
      <div class="adv-sec-head">
        <h3>⚖️ Таблица ожидаемых очков (xPTS) · ${e(d.compName || comp)}</h3>
        <span class="small muted">На каком месте должна быть команда, если бы матчи заканчивались строго по голевым моментам</span>
      </div>
      ${xpts.length && xpts.some((x: any) => x.m > 0) ? `
      <div class="scroll-hint"><span>👉 Прокручивайте таблицу вправо</span></div>
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr>
              <th title="Место команды по качеству созданных моментов">По игре</th>
              <th class="l">Команда</th>
              <th title="Сыгранные матчи">Матчи</th>
              <th title="Настоящие очки команды в таблице">Реал. очки</th>
              <th title="Ожидаемые очки — сколько очков команда заслужила по опасности ударов (xG)">Ожид. очки (xPTS)</th>
              <th title="Разница между реальными и ожидаемыми очками">Перебор / Недобор</th>
              <th title="Текущее место в реальной таблице">Реал. место</th>
              <th title="Разница между местом по игре и реальным местом">+ / − мест</th>
              <th title="Сколько голов команда должна была забить по качеству своих ударов">Моменты в атаке (xG)</th>
              <th title="Сколько голов соперники должны были забить в ворота этой команды">Моменты у своих ворот (xGA)</th>
              <th title="Разница моментов: xG минус xGA">Баланс моментов</th>
            </tr>
          </thead>
          <tbody>
            ${xpts.map((r: any) => `
              <tr>
                <td><span class="pos">${r.xPos}</span></td>
                <td class="l">${teamCellHtml(e, r.tid, r.team, r.teamLogo)}</td>
                <td>${r.m}</td>
                <td><b>${r.pts}</b></td>
                <td><b style="color:var(--green)">${Number(r.xPts).toFixed(2)}</b></td>
                <td>${deltaBadgeHtml(r.ptsDiff, 2)}</td>
                <td class="muted">${r.actualPos}-е</td>
                <td>${r.m > 0 ? deltaBadgeHtml(r.posDiff, 0) : "—"}</td>
                <td>${Number(r.xg).toFixed(2)}</td>
                <td>${Number(r.xga).toFixed(2)}</td>
                <td>${fmtSigned(r.xgd, 2)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      <div style="margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--soft);border:1px solid var(--line);font-size:12.5px;color:var(--muted);line-height:1.55">
        <b style="color:var(--ink)">Как читать эту таблицу:</b><br>
        • <b>Ожид. очки (xPTS)</b> — сколько очков команда заслуживала набрать исходя из опасности ударов в каждом матче (xG).<br>
        • <b>Перебор / Недобор</b>: <span style="color:#166534;font-weight:700">зелёный «+»</span> значит команда выжала больше очков, чем наиграла (отличная реализация или везение); <span style="color:#991b1b;font-weight:700">красный «−»</span> значит команда теряет очки там, где по игре должна была выигрывать.<br>
        • <b>+ / − мест</b> — насколько реальное место в таблице выше (<span style="color:#166534;font-weight:600">+</span>) или ниже (<span style="color:#991b1b;font-weight:600">−</span>) справедливого.<br>
        • <b>Моменты в атаке (xG)</b> и <b>у своих ворот (xGA)</b> показывают остроту моментов команды и её соперников.
      </div>` : `<div class="empty">Нет завершённых матчей для расчёта ожидаемых очков.</div>`}
    </div>

    <!-- Дуэты и Джокеры -->
    <div class="adv-grid-2">
      <div class="panel" style="margin-bottom:0">
        <div class="adv-sec-head">
          <h3>🤝 Топ результативных дуэтов</h3>
          <span class="small muted">Один игрок отдал голевой пас — второй забил</span>
        </div>
        ${duos.length ? `
        <div class="wrap">
          <table class="adv-num">
            <thead>
              <tr>
                <th>#</th>
                <th class="l">Пара игроков</th>
                <th class="l">Клуб</th>
                <th title="Сколько голов пара организовала вместе">Совм. голов</th>
                <th title="Сколько голов забил первый игрок с паса второго : сколько второй с паса первого">Вклад (1:2)</th>
              </tr>
            </thead>
            <tbody>
              ${duos.slice(0, 20).map((x: any, i: number) => `
                <tr>
                  <td class="pos">${i + 1}</td>
                  <td class="l">
                    <div>${playerCellHtml(e, x.primaryId, x.primaryName)} + ${playerCellHtml(e, x.secondaryId, x.secondaryName)}</div>
                  </td>
                  <td class="l muted">${teamCellHtml(e, x.teamId, x.team, x.teamLogo)}</td>
                  <td><b>${x.totalGoals}</b></td>
                  <td class="small muted" title="${e(x.primaryName)} забил ${x.primaryScored}, ${e(x.secondaryName)} забил ${x.secondaryScored}">${x.primaryScored} : ${x.secondaryScored}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>` : `<div class="empty">Пока нет совместных голов с ассистом в сыгранных матчах.</div>`}
      </div>

      <div class="panel" style="margin-bottom:0">
        <div class="adv-sec-head">
          <h3>🃏 Рейтинг «Джокеров»</h3>
          <span class="small muted">Кто лучше всех усиливает игру после выхода на замену</span>
        </div>
        ${jokers.length ? `
        <div class="wrap">
          <table class="adv-num">
            <thead>
              <tr>
                <th>#</th>
                <th class="l">Игрок</th>
                <th class="l">Клуб</th>
                <th title="Сколько раз выходил со скамейки">Замен</th>
                <th title="Минут сыграно после выхода на замену">Мин</th>
                <th title="Голы после выхода на замену">Г</th>
                <th title="Голевые передачи после выхода на замену">П</th>
                <th title="Гол + Пас после выхода на замену">Г+П</th>
                <th title="Сколько голов+пасов набирает в пересчёте на полный 90-минутный матч">Г+П / 90</th>
              </tr>
            </thead>
            <tbody>
              ${jokers.slice(0, 20).map((j: any, i: number) => `
                <tr>
                  <td class="pos">${i + 1}</td>
                  <td class="l">${playerCellHtml(e, j.pid, j.name)}</td>
                  <td class="l muted">${teamCellHtml(e, j.teamId, j.team, j.teamLogo)}</td>
                  <td>${j.subIns}</td>
                  <td class="muted">${j.subMin}'</td>
                  <td>${j.subGoals}</td>
                  <td>${j.subAssists}</td>
                  <td><b>${j.subGa}</b></td>
                  <td><span class="tag sm">${Number(j.subGaPer90).toFixed(2)}</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>` : `<div class="empty">Пока нет голов или ассистов игроков, вышедших на замену.</div>`}
      </div>
    </div>

    <!-- Вратари: Save% и сухая серия в минутах -->
    <div class="panel">
      <div class="adv-sec-head">
        <h3>🧤 Надёжность вратарей: % отбитых ударов и минуты без голов</h3>
        <span class="small muted">Какую долю ударов в створ тащит вратарь и сколько минут подряд держит ворота «сухими»</span>
      </div>
      ${goalkeepers.length ? `
      <div class="scroll-hint"><span>👉 Прокручивайте таблицу вправо</span></div>
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr>
              <th>#</th>
              <th class="l">Вратарь</th>
              <th class="l">Клуб</th>
              <th>И</th>
              <th>Мин</th>
              <th>Сейвы</th>
              <th>Проп.</th>
              <th title="Процент отбитых ударов = Сейвы / (Сейвы + Пропущенные)">% отбитых (Save %)</th>
              <th title="Самая длинная серия подряд без пропущенных мячей в минутах">Рекорд без голов</th>
              <th title="Сколько минут вратарь не пропускает прямо сейчас (серия продолжается)">Сейчас без голов</th>
              <th title="Матчи, в которых вратарь не пропустил ни одного гола">На ноль</th>
            </tr>
          </thead>
          <tbody>
            ${goalkeepers.slice(0, 30).map((g: any, i: number) => {
              const sp = g.savePct;
              const barCol = sp == null ? "#94a3b8" : sp >= 78 ? "#16a34a" : sp >= 65 ? "#d97706" : "#dc2626";
              return `
              <tr>
                <td class="pos">${i + 1}</td>
                <td class="l">${playerCellHtml(e, g.pid, g.name)}</td>
                <td class="l muted">${teamCellHtml(e, g.teamId, g.team, g.teamLogo)}</td>
                <td>${g.games}</td>
                <td class="muted">${g.minutes}'</td>
                <td>${g.saves}</td>
                <td>${g.conceded}</td>
                <td>
                  ${sp != null ? `<span class="adv-bar-track"><span class="adv-bar-fill" style="width:${Math.min(100, sp)}%;background:${barCol}"></span></span><b>${sp.toFixed(1)}%</b>` : "—"}
                </td>
                <td><b style="color:var(--green)">${g.bestCleanStreakMin}'</b></td>
                <td>${g.currentCleanStreakMin > 0 ? `<span class="tag sm" style="background:#f0fdf4;color:#166534;border-color:#86efac;font-weight:700">${g.currentCleanStreakMin}' 🔥</span>` : `<span class="muted">0'</span>`}</td>
                <td>${g.cleanSheets}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>` : `<div class="empty">Вратарская статистика появится после первых сыгранных матчей.</div>`}
    </div>
  </div>`;
}

async function renderVarEskTab(host: HTMLElement, comp: string, helpers: AdvStatsHelpers) {
  ensureAdvStatsStyles();
  const { api, e, fmtD } = helpers;
  host.innerHTML = `<div class="panel"><div class="empty">Загрузка баланса ВАР и ЭСК РФС…</div></div>`;

  let d: any;
  try {
    d = await api(`/stats/var-esk?comp=${encodeURIComponent(comp)}&all=0`);
  } catch (err) {
    renderTabError(host, e, err, () => { void renderVarEskTab(host, comp, helpers); });
    return;
  }
  const clubs = Array.isArray(d.clubs) ? d.clubs : [];
  const episodes = Array.isArray(d.notableVarEpisodes) ? d.notableVarEpisodes : [];
  const eskCases = Array.isArray(d.eskCases) ? d.eskCases : [];
  const tot = d.totals || {};

  host.innerHTML = `
  <div class="adv-stack">
    <div class="adv-hero">
      <div>
        <h2>📺 Баланс ВАР и ЭСК РФС · ${e(d.compName || helpers.compName(comp))}</h2>
        <div class="adv-hero-sub">
          Сводный учёт вмешательств видеоассистентов (ВАР+ в пользу / ВАР− против), судейских ошибок из протоколов матчей и вердиктов ЭСК РФС в выбранном турнире.
        </div>
      </div>
    </div>

    <div class="adv-kpi-row">
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">📺 Эпизодов ВАР</div>
        <div class="adv-kpi-val">${fmtNum(tot.varEpisodes)}</div>
        <div class="adv-kpi-sub">В ${fmtNum(tot.matches)} сыгранных матчах</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🔄 Изменено решений ВАР</div>
        <div class="adv-kpi-val">${fmtNum(tot.varOverturns)}</div>
        <div class="adv-kpi-sub">Отмены голов, пенальти, карточек</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">⚖️ Ошибок арбитров в играх</div>
        <div class="adv-kpi-val">${fmtNum(tot.refErrors)}</div>
        <div class="adv-kpi-sub">Зафиксировано в трансляциях</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🏛️ Разборов ЭСК РФС</div>
        <div class="adv-kpi-val">${fmtNum(tot.eskCases)}</div>
        <div class="adv-kpi-sub">Официальные обращения клубов</div>
      </div>
    </div>

    <div class="panel">
      <div class="adv-sec-head">
        <h3>⚖️ Сводная таблица баланса ВАР и ЭСК · ${e(d.compName || comp)}</h3>
        <span class="small muted">Итоговый баланс = (ВАР+ − ВАР−) + (Суд+ − Суд−)</span>
      </div>
      ${clubs.length ? `
      <div class="scroll-hint"><span>👉 Прокручивайте таблицу вправо</span></div>
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr>
              <th>#</th>
              <th class="l">Команда</th>
              <th>И</th>
              <th>ВАР всего</th>
              <th>ВАР+</th>
              <th>ВАР−</th>
              <th>Баланс ВАР</th>
              <th>Суд+ / Суд−</th>
              <th>Пен+ / Пен−</th>
              <th>ЭСК (Ошиб./Всего)</th>
              <th>Общий баланс</th>
            </tr>
          </thead>
          <tbody>
            ${clubs.map((c: any, i: number) => `
              <tr>
                <td class="pos">${i + 1}</td>
                <td class="l">${teamCellHtml(e, c.tid, c.team, c.teamLogo)}</td>
                <td>${c.matches}</td>
                <td>${c.varEpisodes}</td>
                <td style="color:#166534;font-weight:600">${c.varFavor}</td>
                <td style="color:#991b1b;font-weight:600">${c.varAgainst}</td>
                <td>${deltaBadgeHtml(c.netVar)}</td>
                <td>${c.refFavor} / ${c.refAgainst}</td>
                <td>${c.penFavor} / ${c.penAgainst}</td>
                <td>${c.eskTotal ? `${c.eskIncorrect} / ${c.eskTotal}` : "0"}</td>
                <td>${deltaBadgeHtml(c.netBalance)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      <p class="small muted" style="margin:10px 0 0">
        <b>ВАР+</b> — видеоассистент отменил гол/пенальти соперника или назначил пенальти в пользу клуба. <b>ВАР−</b> — отменил гол клуба или поставил пенальти в его ворота. <b>Суд+ / Суд−</b> — судейские ошибки без вмешательства ВАР.
      </p>` : `<div class="empty">Нет данных по матчам выбранного турнира.</div>`}
    </div>

    <div class="adv-grid-2">
      <div class="panel" style="margin-bottom:0">
        <div class="adv-sec-head">
          <h3>🎬 Последние ключевые эпизоды ВАР</h3>
        </div>
        ${episodes.length ? `
        <div style="display:flex;flex-direction:column;gap:10px">
          ${episodes.slice(0, 10).map((ep: any) => `
            <a href="#/match/${e(ep.matchId)}" style="display:block;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--soft);color:inherit;text-decoration:none">
              <div class="row sp" style="font-size:12px;margin-bottom:4px">
                <span class="tag sm">${ep.minute}' · ${e(ep.compName)}</span>
                <span class="muted">${ep.date ? fmtD(ep.date) : ""} · <b>${e(ep.homeName)} ${e(ep.score)} ${e(ep.awayName)}</b></span>
              </div>
              <div style="font-size:13px;line-height:1.45">${e(ep.text)}</div>
            </a>
          `).join("")}
        </div>` : `<div class="empty">Пока не зафиксировано ни одной ВАР-паузы в матчах.</div>`}
      </div>

      <div class="panel" style="margin-bottom:0">
        <div class="adv-sec-head">
          <h3>🏛️ Решения ЭСК РФС</h3>
        </div>
        ${eskCases.length ? `
        <div style="display:flex;flex-direction:column;gap:10px">
          ${eskCases.slice(0, 10).map((c: any) => `
            <div style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--soft)">
              <div class="row sp" style="font-size:12px;margin-bottom:4px">
                <span><b>${e(c.clubClaimant || "Клуб")}</b> · Арбитр: ${e(c.referee || "—")}</span>
                <span class="tag sm" style="background:${c.verdict === "incorrect" ? "#fee2e2" : c.verdict === "correct" ? "#dcfce7" : "#fef3c7"};color:${c.verdict === "incorrect" ? "#991b1b" : c.verdict === "correct" ? "#166534" : "#92400e"}">
                  ${c.verdict === "incorrect" ? "Ошибка судьи" : c.verdict === "correct" ? "Судья прав" : "На рассмотрении"}
                </span>
              </div>
              <div style="font-size:13px;font-weight:600">${e(c.episode)}</div>
              ${c.officialComment ? `<div class="small muted" style="margin-top:4px">${e(c.officialComment)}</div>` : ""}
            </div>
          `).join("")}
        </div>` : `<div class="empty">Пока нет зарегистрированных кейсов ЭСК РФС.</div>`}
      </div>
    </div>
  </div>`;
}

async function renderAttendanceTab(host: HTMLElement, comp: string, helpers: AdvStatsHelpers) {
  ensureAdvStatsStyles();
  const { api, e, fmtD } = helpers;
  host.innerHTML = `<div class="panel"><div class="empty">Загрузка статистики посещаемости…</div></div>`;

  let d: any;
  try {
    d = await api(`/stats/attendance?comp=${encodeURIComponent(comp)}&all=0`);
  } catch (err) {
    renderTabError(host, e, err, () => { void renderAttendanceTab(host, comp, helpers); });
    return;
  }
  const sum = d.summary || {};
  const clubs = Array.isArray(d.clubs) ? d.clubs : [];
  const topList = STATE.attTopMode === "pct" ? (d.topByFillPct || []) : (d.topByAttendance || []);

  host.innerHTML = `
  <div class="adv-stack">
    <div class="adv-hero">
      <div>
        <h2>🏟️ Посещаемость и заполняемость трибун · ${e(d.compName || helpers.compName(comp))}</h2>
        <div class="adv-hero-sub">
          Официальная посещаемость арен, процент заполняемости трибун, гостевые сектора и самые аншлаговые матчи выбранного турнира.
        </div>
      </div>
    </div>

    <div class="adv-kpi-row">
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🎟️ Всего зрителей</div>
        <div class="adv-kpi-val">${fmtNum(sum.totalAttendance)}</div>
        <div class="adv-kpi-sub">Учтено матчей: ${fmtNum(sum.matchesCount)}</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">👥 Средняя посещаемость</div>
        <div class="adv-kpi-val">${fmtNum(sum.avgAttendance)}</div>
        <div class="adv-kpi-sub">Зрителей на матче</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">📊 Заполняемость арен</div>
        <div class="adv-kpi-val">${sum.avgFillPct || 0}%</div>
        <div class="adv-kpi-sub">Средняя по стадиону</div>
      </div>
      <div class="adv-kpi">
        <div class="adv-kpi-lbl">🏆 Рекорд выборки</div>
        <div class="adv-kpi-val" style="font-size:18px">${sum.maxMatch ? fmtNum(sum.maxMatch.totalAttendance) : "—"}</div>
        <div class="adv-kpi-sub">${sum.maxMatch ? `${e(sum.maxMatch.homeName)} — ${e(sum.maxMatch.awayName)} (${sum.maxMatch.fillPct}%)` : "Нет данных"}</div>
      </div>
    </div>

    <div class="panel">
      <div class="adv-sec-head">
        <h3>📊 Рейтинг клубов и стадионов по посещаемости · ${e(d.compName || comp)}</h3>
        <span class="small muted">Нажмите на стадион, чтобы открыть его паспорт</span>
      </div>
      ${clubs.length ? `
      <div class="scroll-hint"><span>👉 Прокручивайте таблицу вправо</span></div>
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr>
              <th>#</th>
              <th class="l">Клуб</th>
              <th class="l">Стадион</th>
              <th>Вмест.</th>
              <th>Матчи</th>
              <th>Ср. посещ.</th>
              <th>Заполн. %</th>
              <th>Всего зрителей</th>
              <th>Ср. выезд</th>
              <th>Макс. матч</th>
            </tr>
          </thead>
          <tbody>
            ${clubs.map((c: any, i: number) => {
              const barCol = c.avgFillPct >= 80 ? "#16a34a" : c.avgFillPct >= 50 ? "#0284c7" : "#d97706";
              return `
              <tr>
                <td class="pos">${i + 1}</td>
                <td class="l">${teamCellHtml(e, c.tid, c.team, c.teamLogo)}</td>
                <td class="l">
                  ${c.stadiumId ? `<button type="button" class="tag sm" data-open-stadium="${e(c.stadiumId)}" style="cursor:pointer">🏟 ${e(c.stadiumName)}</button>` : e(c.stadiumName)}
                </td>
                <td class="muted">${c.capacity ? fmtNum(c.capacity) : "—"}</td>
                <td>${c.matches}</td>
                <td><b>${fmtNum(c.avgAttendance)}</b></td>
                <td>
                  <span class="adv-bar-track"><span class="adv-bar-fill" style="width:${Math.min(100, c.avgFillPct)}%;background:${barCol}"></span></span>
                  <b>${c.avgFillPct}%</b>
                </td>
                <td class="muted">${fmtNum(c.totalAttendance)}</td>
                <td class="muted">${fmtNum(c.avgAwayFans)}</td>
                <td>
                  ${c.maxMatchId ? `<a href="#/match/${e(c.maxMatchId)}">${fmtNum(c.maxAttendance)} (${e(c.maxOpponent)})</a>` : fmtNum(c.maxAttendance)}
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>` : `<div class="empty">Данные о посещаемости появятся после расчёта матчей в разделе Matchday стадионов.</div>`}
    </div>

    <div class="panel">
      <div class="adv-sec-head">
        <h3>🔥 Самые посещаемые матчи</h3>
        <div class="row" style="gap:6px">
          <button type="button" class="btn sm ${STATE.attTopMode === "abs" ? "" : "alt"}" data-att-top="abs">По зрителям</button>
          <button type="button" class="btn sm ${STATE.attTopMode === "pct" ? "" : "alt"}" data-att-top="pct">По % заполняемости</button>
        </div>
      </div>
      ${topList.length ? `
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr>
              <th>#</th>
              <th class="l">Матч</th>
              <th>Счёт</th>
              <th class="l">Стадион</th>
              <th>Дата</th>
              <th>Зрители</th>
              <th>Гости</th>
              <th>Заполн.</th>
            </tr>
          </thead>
          <tbody>
            ${topList.map((m: any, i: number) => `
              <tr>
                <td class="pos">${i + 1}</td>
                <td class="l">
                  <a href="#/match/${e(m.matchId)}" style="font-weight:600">${e(m.homeName)} — ${e(m.awayName)}</a>
                </td>
                <td><b>${e(m.score)}</b></td>
                <td class="l muted">${e(m.stadiumName)}</td>
                <td class="muted">${m.date ? fmtD(m.date) : "—"}</td>
                <td><b>${fmtNum(m.totalAttendance)}</b></td>
                <td class="muted">${fmtNum(m.awayFans)}</td>
                <td><span class="tag sm" style="font-weight:700">${m.fillPct}%</span></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : `<div class="empty">Пока нет матчей с расчётной посещаемостью в выбранном фильтре.</div>`}
    </div>
  </div>`;

  host.querySelectorAll("[data-att-top]").forEach((b) => {
    (b as HTMLElement).onclick = () => {
      STATE.attTopMode = ((b as HTMLElement).getAttribute("data-att-top") as "abs" | "pct") || "abs";
      renderAttendanceTab(host, comp, helpers);
    };
  });
}

function recordCardHtml(opts: {
  icon: string;
  title: string;
  accent: string;
  value: string;
  mainHtml: string;
  subHtml: string;
  footerLeft: string;
  footerRight?: string;
}): string {
  return `
    <div class="adv-rec-card" style="border-top-color:${opts.accent}">
      <div>
        <div class="adv-rec-top">
          <span class="adv-rec-title">${opts.icon} ${opts.title}</span>
          <span class="adv-rec-val" style="color:${opts.accent}">${opts.value}</span>
        </div>
        <div class="adv-rec-main" style="margin-top:8px">${opts.mainHtml}</div>
        <div class="small muted" style="margin-top:4px;line-height:1.4">${opts.subHtml}</div>
      </div>
      <div class="adv-rec-meta">
        <span>${opts.footerLeft}</span>
        ${opts.footerRight ? `<span>${opts.footerRight}</span>` : ""}
      </div>
    </div>
  `;
}

async function renderRecordsTab(host: HTMLElement, comp: string, helpers: AdvStatsHelpers) {
  ensureAdvStatsStyles();
  const { api, e, fmtD } = helpers;
  host.innerHTML = `<div class="panel"><div class="empty">Сканирование всех матчей для Книги рекордов…</div></div>`;

  let d: any;
  try {
    d = await api(`/stats/records?comp=${encodeURIComponent(comp)}&scope=${encodeURIComponent(STATE.recScope)}`);
  } catch (err) {
    renderTabError(host, e, err, () => { void renderRecordsTab(host, comp, helpers); });
    return;
  }
  const rec = d.records || {};
  const lb = d.leaderboards || {};

  const fg = rec.fastestGoal;
  const lg = rec.latestGoal;
  const bw = rec.biggestWin;
  const hs = rec.highestScoringMatch;
  const mgr = rec.mostGoalsRound;
  const lws = rec.longestWinStreak;
  const lus = rec.longestUnbeatenStreak;
  const lgs = rec.longestGoallessStreak;
  const lcs = rec.longestTeamCleanSheetStreak;
  const gks = rec.bestGkCleanStreak;
  const ham = rec.highestAttendanceMatch;
  const mcm = rec.mostCardsMatch;

  const renderStreakCard = (
    icon: string,
    title: string,
    accent: string,
    s: any,
    unit = "матчей"
  ) =>
    recordCardHtml({
      icon,
      title,
      accent,
      value: s ? `${s.length}` : "—",
      mainHtml: s
        ? `${teamCellHtml(e, s.teamId, s.teamName, s.teamLogo)}${s.active ? `<span class="tag sm" style="background:#dcfce7;color:#166534;border-color:#86efac">Идёт сейчас</span>` : ""}`
        : `<span class="muted">Нет данных</span>`,
      subHtml: s
        ? `${s.length} ${unit} подряд${s.fromDate && s.toDate ? ` (${fmtD(s.fromDate)} — ${fmtD(s.toDate)})` : ""}`
        : "Появится после серии матчей",
      footerLeft: s ? e(s.compName || "") : "",
      footerRight: s?.season ? `Сезон ${e(s.season)}` : "",
    });

  const renderStreakTable = (title: string, list: any[]) => `
    <div class="panel" style="margin-bottom:0">
      <div class="adv-sec-head">
        <h3>${title}</h3>
      </div>
      ${list?.length ? `
      <div class="wrap">
        <table class="adv-num">
          <thead>
            <tr><th>#</th><th class="l">Команда</th><th>Серия</th><th>Статус</th><th class="l">Турнир</th></tr>
          </thead>
          <tbody>
            ${list.slice(0, 6).map((x: any, i: number) => `
              <tr>
                <td class="pos">${i + 1}</td>
                <td class="l">${teamCellHtml(e, x.teamId, x.teamName, x.teamLogo)}</td>
                <td><b>${x.length}</b></td>
                <td>${x.active ? `<span class="tag sm" style="background:#dcfce7;color:#166534">Активна</span>` : `<span class="muted small">Завершена</span>`}</td>
                <td class="l muted small">${e(x.compName || "")} ${x.season ? `(${e(x.season)})` : ""}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : `<div class="empty">Пока нет серий.</div>`}
    </div>`;

  host.innerHTML = `
  <div class="adv-stack">
    <div class="adv-hero">
      <div>
        <h2>🏆 Книга рекордов ${STATE.recScope === "all" ? "всей истории" : `сезона ${e(d.season || "")}`} · ${e(d.compName || helpers.compName(comp))}</h2>
        <div class="adv-hero-sub">
          Исторические и сезонные достижения по ${fmtNum(d.matchesScanned)} завершённым матчам выбранного турнира: самые быстрые и поздние голы, разгромы, голевые туры и рекордные серии команд.
        </div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button type="button" class="btn sm ${STATE.recScope === "season" ? "" : "alt"}" data-rec-scope="season">📅 Текущий сезон</button>
        <button type="button" class="btn sm ${STATE.recScope === "all" ? "" : "alt"}" data-rec-scope="all">♾️ Вся история</button>
      </div>
    </div>

    <div class="adv-rec-grid">
      ${recordCardHtml({
        icon: "⚡",
        title: "Самый быстрый гол",
        accent: "#d97706",
        value: fg ? `${fg.min}'` : "—",
        mainHtml: fg
          ? `${fg.teamLogo ? `<img class="t-logo" src="${e(fg.teamLogo)}" alt=""/>` : ""}${playerCellHtml(e, fg.playerId, fg.playerName)}`
          : `<span class="muted">Нет голов</span>`,
        subHtml: fg
          ? `<a href="#/match/${e(fg.matchId)}">${e(fg.matchLabel)} (${e(fg.score)})</a>${fg.sec ? ` · ${fg.min}:${String(fg.sec).padStart(2, "0")}` : ""}`
          : "Появится после первых голов",
        footerLeft: fg ? e(fg.compName) : "",
        footerRight: fg ? `${fmtD(fg.date)} · ${e(fg.season)}` : "",
      })}

      ${recordCardHtml({
        icon: "⏱️",
        title: "Самый поздний гол",
        accent: "#dc2626",
        value: lg ? `${lg.min}'` : "—",
        mainHtml: lg
          ? `${lg.teamLogo ? `<img class="t-logo" src="${e(lg.teamLogo)}" alt=""/>` : ""}${playerCellHtml(e, lg.playerId, lg.playerName)}`
          : `<span class="muted">Нет голов</span>`,
        subHtml: lg
          ? `<a href="#/match/${e(lg.matchId)}">${e(lg.matchLabel)} (${e(lg.score)})</a>${lg.sec ? ` · ${lg.min}:${String(lg.sec).padStart(2, "0")}` : ""}`
          : "Появится после первых голов",
        footerLeft: lg ? e(lg.compName) : "",
        footerRight: lg ? `${fmtD(lg.date)} · ${e(lg.season)}` : "",
      })}

      ${recordCardHtml({
        icon: "💥",
        title: "Самая крупная победа",
        accent: "#16a34a",
        value: bw ? `+${bw.diff}` : "—",
        mainHtml: bw
          ? `${teamCellHtml(e, bw.winnerId, bw.winnerName, bw.winnerLogo)}`
          : `<span class="muted">Нет побед</span>`,
        subHtml: bw
          ? `<a href="#/match/${e(bw.matchId)}">Победа <b>${e(bw.score)}</b> над «${e(bw.loserName)}»</a>`
          : "Появится после первых побед",
        footerLeft: bw ? e(bw.compName) : "",
        footerRight: bw ? `${fmtD(bw.date)} · ${e(bw.season)}` : "",
      })}

      ${recordCardHtml({
        icon: "🎆",
        title: "Самый результативный матч",
        accent: "#0284c7",
        value: hs ? `${hs.totalGoals} г.` : "—",
        mainHtml: hs
          ? `<a href="#/match/${e(hs.matchId)}">${e(hs.homeName)} — ${e(hs.awayName)}</a>`
          : `<span class="muted">Нет данных</span>`,
        subHtml: hs ? `Счёт матча: <b>${e(hs.score)}</b>` : "Нет сыгранных матчей",
        footerLeft: hs ? e(hs.compName) : "",
        footerRight: hs ? `${fmtD(hs.date)} · ${e(hs.season)}` : "",
      })}

      ${recordCardHtml({
        icon: "🔥",
        title: "Самый результативный тур",
        accent: "#ea580c",
        value: mgr ? `${mgr.totalGoals} г.` : "—",
        mainHtml: mgr ? `<span>${e(mgr.roundLabel)}</span>` : `<span class="muted">Нет данных</span>`,
        subHtml: mgr
          ? `${mgr.matchesCount} матчей · в среднем <b>${mgr.avgGoals}</b> гола за игру`
          : "Появится после завершения туров",
        footerLeft: mgr ? e(mgr.compName) : "",
        footerRight: mgr ? `Сезон ${e(mgr.season)}` : "",
      })}

      ${renderStreakCard("📈", "Самая длинная победная серия", "#15803d", lws)}
      ${renderStreakCard("🛡️", "Самая длинная беспроигрышная серия", "#0369a1", lus)}
      ${renderStreakCard("🧊", "Самая длинная безголевая серия", "#b91c1c", lgs)}

      ${recordCardHtml({
        icon: "🧤",
        title: "Рекорд «сухой» серии вратаря",
        accent: "#0f766e",
        value: gks ? `${gks.bestCleanStreakMin}'` : "—",
        mainHtml: gks
          ? `${gks.teamLogo ? `<img class="t-logo" src="${e(gks.teamLogo)}" alt=""/>` : ""}${playerCellHtml(e, gks.pid, gks.name)}`
          : `<span class="muted">Нет данных</span>`,
        subHtml: gks
          ? `${e(gks.streakTeamName || gks.team)} · Save %: <b>${gks.savePct != null ? gks.savePct + "%" : "—"}</b>`
          : "Появится после матчей",
        footerLeft: gks ? `Игр: ${gks.games}, Сейвов: ${gks.saves}` : "",
        footerRight: gks?.currentCleanStreakMin > 0 ? `Текущая: ${gks.currentCleanStreakMin}'` : "",
      })}

      ${renderStreakCard("🧱", "Сухая серия команды (матчи)", "#4f46e5", lcs)}

      ${recordCardHtml({
        icon: "🏟️",
        title: "Рекорд посещаемости",
        accent: "#7c3aed",
        value: ham ? fmtNum(ham.totalAttendance) : "—",
        mainHtml: ham
          ? `<a href="#/match/${e(ham.matchId)}">${e(ham.homeName)} — ${e(ham.awayName)}</a>`
          : `<span class="muted">Нет данных</span>`,
        subHtml: ham
          ? `🏟 ${e(ham.stadiumName)} · заполняемость <b>${ham.fillPct}%</b> (${e(ham.score)})`
          : "Нет матчей с учётом посещаемости",
        footerLeft: ham ? e(ham.compName) : "",
        footerRight: ham ? `${fmtD(ham.date)} · ${e(ham.season)}` : "",
      })}

      ${recordCardHtml({
        icon: "🟨",
        title: "Самый грубый матч",
        accent: "#b45309",
        value: mcm ? `${mcm.totalCards}` : "—",
        mainHtml: mcm
          ? `<a href="#/match/${e(mcm.matchId)}">${e(mcm.homeName)} — ${e(mcm.awayName)}</a>`
          : `<span class="muted">Нет данных</span>`,
        subHtml: mcm ? `${mcm.yc} жёлтых и ${mcm.rc} красных карточек (${e(mcm.score)})` : "Нет карточек",
        footerLeft: mcm ? e(mcm.compName) : "",
        footerRight: mcm ? `${fmtD(mcm.date)} · ${e(mcm.season)}` : "",
      })}
    </div>

    <div class="adv-grid-2">
      ${renderStreakTable("📈 Топ победных серий", lb.winStreaks || [])}
      ${renderStreakTable("🛡️ Топ беспроигрышных серий", lb.unbeatenStreaks || [])}
      ${renderStreakTable("🧊 Топ безголевых серий", lb.goallessStreaks || [])}
      ${renderStreakTable("🧱 Топ сухих серий команд (матчи)", lb.cleanStreaks || [])}
    </div>
  </div>`;

  host.querySelectorAll("[data-rec-scope]").forEach((b) => {
    (b as HTMLElement).onclick = () => {
      STATE.recScope = ((b as HTMLElement).getAttribute("data-rec-scope") as "season" | "all") || "season";
      renderRecordsTab(host, comp, helpers);
    };
  });
}

window.__RPL_ADV_STATS__ = {
  renderAnalyticsTab,
  renderVarEskTab,
  renderAttendanceTab,
  renderRecordsTab,
};
