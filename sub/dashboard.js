"use strict";

const api = "https://api.github.com/repos/kanzoh/fx-performance/contents/sub-stats.json?ref=live";
const num = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const annualPct = new Intl.NumberFormat("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const get = id => document.getElementById(id);
let current = null;
let loading = false;
let unit = "day";

// 日ごとの累積損益率（市場営業日）を、選んだ区切りの終わりの値にまとめる。始まりの 0% を先頭に置く。
function seriesFor(points) {
  const keyOf = day => {
    if (unit === "day") return day;
    if (unit === "month") return day.slice(0, 7);
    if (unit === "year") return day.slice(0, 4);
    const date = new Date(day + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    return date.toISOString().slice(0, 10);
  };
  const ends = new Map();
  points.forEach(point => ends.set(keyOf(point.day), point));
  return [{ day: "開始", pct: 0 }, ...ends.values()];
}

function signed(value, formatter, unit) {
  return (value > 0 ? "+" : "") + formatter.format(value) + unit;
}

function setValue(element, text, sign = 0) {
  element.textContent = text;
  element.classList.toggle("positive", sign > 0);
  element.classList.toggle("negative", sign < 0);
}

function chart() {
  const canvas = get("growth");
  const empty = get("growth-empty");
  const points = seriesFor(current.growth);
  canvas.hidden = current.trades === 0 || points.length < 2;
  empty.hidden = !canvas.hidden;
  if (canvas.hidden) {
    empty.textContent = "決済の記録がたまると推移を表示します。";
    return;
  }

  const ratio = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  context.scale(ratio, ratio);
  const values = points.map(point => point.pct);
  const highest = Math.max(0, ...values);
  const lowest = Math.min(0, ...values);
  const last = values.at(-1);
  const rateLabel = signed(last, pct, "%");
  context.font = '12px "Yu Gothic UI", Meiryo, sans-serif';
  const left = Math.max(42, Math.ceil(context.measureText(rateLabel).width) + 10);
  const right = width - 13, top = 14, bottom = height - 25;
  const x = index => left + index / (values.length - 1) * (right - left);
  const y = value => lowest === highest ? (top + bottom) / 2 : bottom - (value - lowest) / (highest - lowest) * (bottom - top);
  context.fillStyle = "#59586a";
  context.setLineDash([3, 4]);
  context.strokeStyle = "#a7b3c2";
  context.beginPath();
  context.moveTo(left, y(0));
  context.lineTo(right, y(0));
  context.stroke();
  context.setLineDash([]);
  context.fillText("0%", 3, y(0) + 3);
  const label = day => day === "開始" ? day : unit === "year" ? day.slice(0, 4) + "年" : unit === "month" ? day.slice(0, 7).replace("-", "/") : day.slice(5).replace("-", "/");
  context.fillText(label(points[0].day), left, height - 4);
  context.textAlign = "right";
  context.fillText(label(points.at(-1).day), right, height - 4);
  if (Math.abs(y(last) - y(0)) > 16) context.fillText(rateLabel, left - 7, y(last) + 3);
  // トップと同じく、線と 0% のあいだを線の色の薄い色で塗る
  context.fillStyle = last < 0 ? "rgba(166,43,63,.14)" : "rgba(29,78,216,.12)";
  context.beginPath();
  context.moveTo(x(0), y(0));
  values.forEach((value, index) => context.lineTo(x(index), y(value)));
  context.lineTo(x(values.length - 1), y(0));
  context.closePath();
  context.fill();
  context.strokeStyle = last < 0 ? "#a62b3f" : "#1d4ed8";
  context.lineWidth = 2;
  context.lineJoin = "round";
  context.beginPath();
  values.forEach((value, index) => index ? context.lineTo(x(index), y(value)) : context.moveTo(x(index), y(value)));
  context.stroke();
}

function render(data) {
  current = data;
  get("updated").textContent = "データ反映 " + data.updated_jst.slice(0, 16).replace("T", " ") + "（日本時間）";
  setValue(get("balance"), num.format(data.balance) + "円");
  setValue(get("equity"), Number.isFinite(data.equity) ? num.format(data.equity) + "円" : "—");
  setValue(get("floating"), Number.isFinite(data.floating) ? signed(data.floating, num, "円") : "—", data.floating);
  setValue(get("realized"), signed(data.realized, num, "円"), data.realized);
  setValue(get("market-realized"), signed(data.market_realized, num, "円"), data.market_realized);
  setValue(get("return-pct"), signed(data.return_pct, pct, "%"), data.return_pct);
  const hasAnnual = Number.isFinite(data.annual_pct);
  setValue(get("annual-pct"), hasAnnual ? signed(data.annual_pct, annualPct, "%") : "—", data.annual_pct);
  get("annual-note").textContent = !hasAnnual ? "集計中"
    : data.annual_days > 0 && data.annual_days < 365 ? data.annual_days + "日分を年換算" : "";
  const thisMonth = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit" }).format(new Date());
  const monthRow = data.months.find(month => month.month === thisMonth);
  const monthPct = monthRow ? monthRow.return_pct : 0;
  setValue(get("month-pct"), signed(monthPct, pct, "%"), monthPct);
  get("market-start").textContent = data.market_start_jst.slice(5, 16).replace("-", "/").replace("T", " ") + " から";
  const rows = data.months.map(month => {
    const row = document.createElement("tr");
    setValue(row.insertCell(), month.month.replace("-", "/"));
    setValue(row.insertCell(), signed(month.realized, num, "円"), month.realized);
    setValue(row.insertCell(), signed(month.return_pct, pct, "%"), month.return_pct);
    return row;
  });
  get("months").replaceChildren(...rows);
  chart();
}

async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const response = await fetch(api, { cache: "no-cache", headers: { Accept: "application/vnd.github.raw+json" } });
    if (!response.ok) throw new Error("Data unavailable");
    const data = await response.json();
    if (data.version !== 1 || !data.updated_jst) throw new Error("Unexpected data format");
    render(data);
  } catch {
    if (!current) {
      get("updated").textContent = "データを取得できませんでした";
      get("growth-empty").textContent = "次の更新をお待ちください。";
      get("months").querySelector("td").textContent = "データを取得できませんでした。";
    } else {
      get("updated").textContent = "前回取得 " + current.updated_jst.slice(0, 16).replace("T", " ") + "（日本時間）";
    }
  } finally {
    loading = false;
  }
}

document.querySelectorAll(".range button").forEach(button => button.addEventListener("click", () => {
  unit = button.dataset.unit;
  document.querySelectorAll(".range button").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
  if (current) chart();
}));
window.addEventListener("resize", () => { if (current) chart(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(refresh, 60_000);
refresh();
