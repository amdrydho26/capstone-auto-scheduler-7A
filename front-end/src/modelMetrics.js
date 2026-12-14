export const METRICS_SHEET = 'Ringkasan & Metrik';

export function parseMetrics(rows) {
  const sections = [];
  for (const row of rows) {
    const cells = [...row];
    while (cells.length && cells.at(-1) == null) cells.pop();
    if (!cells.length) continue;
    if (cells.length === 1 && typeof cells[0] === 'string') {
      sections.push({ title: cells[0], rows: [] });
    } else {
      sections.at(-1)?.rows.push(cells);
    }
  }
  return sections;
}

const percentage = (value) => {
  const match = String(value).match(/^([\d.,]+)\s*%/);
  return match ? Number(match[1].replace(',', '.')) : null;
};
const percentMeter = (value, label, esc) => `<meter min="0" max="100" value="${Math.min(100, Math.max(0, value))}" aria-label="${esc(label)}"></meter>`;

function indicatorGraphic(label, value, esc) {
  if (/silhouette/i.test(label)) {
    const score = Number(value);
    if (!Number.isFinite(score) || Math.abs(score) > 1) return '';
    return `<div class="silhouette-axis" aria-hidden="true"><i style="--position:${(score + 1) * 50}%"></i></div><div class="axis-labels" aria-hidden="true"><span>−1</span><span>0</span><span>1</span></div>`;
  }
  const percent = percentage(value);
  const fraction = String(value).match(/^(\d+)\s*\/\s*(\d+)$/);
  if (percent !== null && !/dari 0 Pasangan/i.test(value)) return percentMeter(percent, label, esc);
  if (fraction && Number(fraction[2])) return percentMeter(100 * Number(fraction[1]) / Number(fraction[2]), label, esc);
  return '';
}

function indicator(label, value, esc) {
  return `<div class="model-indicator"><dt>${esc(label)}</dt><dd><strong>${esc(value)}</strong>${indicatorGraphic(label, value, esc)}</dd></div>`;
}

export function dashboardMetrics(sections, esc) {
  const indicators = sections.find(({ rows }) => rows[0]?.[0] === 'Indikator Kualitas Jadwal')?.rows.slice(1) ?? [];
  const keys = [/Silhouette/i, /Persentase Ketercapaian/i, /Kesesuaian Lab/i, /Prioritas MK Wajib/i];
  const rows = keys.map((match) => indicators.find(([label]) => match.test(label))).filter(Boolean);
  return rows.length ? `<dl class="dashboard-metrics">${rows.map(([label, value]) => indicator(label, value, esc)).join('')}</dl>`
    : '<p class="audit-description">Indikator tidak tersedia di workbook.</p>';
}

export function workbookSections(sections, esc) {
  return sections.map(({ title, rows }) => {
    const [heads, ...values] = rows;
    if (!heads) return `<section><h4>${esc(title)}</h4></section>`;
    const utilization = heads.findIndex((column) => /tingkat utilisasi/i.test(column));
    const clusterSize = heads[0] === 'Klaster Peminatan' ? heads.indexOf('Jumlah MK') : -1;
    const clusterMax = Math.max(1, ...values.map((row) => Number(row[clusterSize]) || 0));
    const content = heads[0] === 'Indikator Kualitas Jadwal' && heads.length === 2
      ? `<dl class="workbook-indicators" aria-label="${esc(heads.join(' · '))}">${values.map(([label, value]) => indicator(label, value, esc)).join('')}</dl>`
      : `<div class="table-responsive model-table" tabindex="0" aria-label="${esc(title)}"><table class="campus-table"><thead><tr>${heads.map((head) => `<th scope="col">${esc(head)}</th>`).join('')}</tr></thead><tbody>${values.map((row) => `<tr>${heads.map((_, i) => {
        const value = row[i];
        const graph = i === utilization && percentage(value) !== null ? percentMeter(percentage(value), `Utilisasi ${row[0]}`, esc)
          : i === clusterSize && typeof value === 'number' ? `<meter min="0" max="${clusterMax}" value="${value}" aria-label="${esc(row[0])}: ${value} MK"></meter>` : '';
        return i === 0 ? `<th scope="row">${esc(value)}</th>` : `<td>${esc(value)}${graph}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<section><h4>${esc(title)}</h4>${content}</section>`;
  }).join('');
}