import type { project } from '../data/projects';
import type { BtsPhotoItem } from '../data/bts-gallery';

export interface PressKitLaurelEntry {
  selection: string;
  filmTitle: string;
  year: number;
  format: string;
  isDirectorsCut: boolean;
}

export interface PressKitGearEntry {
  category: string;
  primary: string;
  details: string;
}

export interface PressKitSkillEntry {
  index: string;
  discipline: string;
  summary: string;
  focus: string;
}

export interface PressKitPayload {
  name: string;
  role: string;
  email: string;
  youtubeUrl: string;
  substackUrl: string;
  letterboxdUrl: string;
  instagramUrl: string;
  shortBio: string;
  fullBioParagraphs: string[];
  portraitUrl: string;
  metrics: Array<{ label: string; value: string }>;
  laurels: PressKitLaurelEntry[];
  filmography: project[];
  gear: PressKitGearEntry[];
  skills: PressKitSkillEntry[];
  btsPhotos?: BtsPhotoItem[];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchImageAsDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function buildLaurelSvg(): string {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
    <path d="M12 20c-4.5 0-8-3.6-8-8.2 0-2.5 1-4.8 2.6-6.5" />
    <path d="M12 20c4.5 0 8-3.6 8-8.2 0-2.5-1-4.8-2.6-6.5" />
    <circle cx="12" cy="11" r="2.2" />
  </svg>`;
}

export async function generatePrintablePressKitHtml(
  payload: PressKitPayload
): Promise<string> {
  const toAbsoluteUrl = (url: string): string =>
    typeof window !== 'undefined' ? new URL(url, window.location.origin).toString() : url;

  const btsPhotoItems = payload.btsPhotos ?? [];
  const [embeddedPortrait, embeddedBtsSources] = await Promise.all([
    fetchImageAsDataUri(payload.portraitUrl),
    Promise.all(
      btsPhotoItems.map(async (photo) => {
        const dataUri = await fetchImageAsDataUri(photo.src);
        return dataUri || toAbsoluteUrl(photo.src);
      })
    ),
  ]);
  const imgSrc = embeddedPortrait || toAbsoluteUrl(payload.portraitUrl);
  const generatedDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const bioHtml = payload.fullBioParagraphs
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('\n          ');

  const metricsHtml = payload.metrics
    .map(
      (m) => `
        <div class="metric">
          <div class="metric-label">${escapeHtml(m.label)}</div>
          <div class="metric-value">${escapeHtml(m.value)}</div>
        </div>`
    )
    .join('');

  const laurelsHtml = payload.laurels
    .map(
      (entry) => `
        <div class="card">
          <div class="card-top">
            <span class="laurel-year">${buildLaurelSvg()} <span>${entry.year}</span></span>
            ${entry.isDirectorsCut ? '<span class="dc-tag">Director&rsquo;s Cut</span>' : ''}
          </div>
          <div class="card-title">${escapeHtml(entry.selection)}</div>
          <div class="card-meta">${escapeHtml(entry.filmTitle)} &middot; ${escapeHtml(entry.format)}</div>
        </div>`
    )
    .join('');

  const filmographyRows = payload.filmography
    .map((film) => {
      const shortTitle = film.title.split('|')[0].trim();
      const format = [film.filmFormat, film.aspectRatio].filter(Boolean).join(' · ') || 'Digital';
      const edition = film.isDirectorsCut ? "Director's Cut" : 'Original Cut';
      return `
        <tr>
          <td class="film-title">${escapeHtml(shortTitle)}</td>
          <td class="num">${film.year}</td>
          <td class="num">${escapeHtml(film.duration || 'Short Film')}</td>
          <td>${escapeHtml(format)}</td>
          <td class="${film.isDirectorsCut ? 'dc-cell' : ''}">${escapeHtml(edition)}</td>
        </tr>`;
    })
    .join('');

  const gearRows = payload.gear
    .map(
      (item) => `
        <div class="gear-row">
          <div class="gear-cat">${escapeHtml(item.category)}</div>
          <div class="gear-primary">${escapeHtml(item.primary)}</div>
          <div class="gear-details">${escapeHtml(item.details)}</div>
        </div>`
    )
    .join('');

  const skillsHtml = payload.skills
    .map(
      (skill) => `
        <div class="skill-card">
          <div class="skill-title">${escapeHtml(skill.index)}. ${escapeHtml(skill.discipline)}</div>
          <p class="skill-summary">${escapeHtml(skill.summary)}</p>
          <div class="skill-focus">${escapeHtml(skill.focus)}</div>
        </div>`
    )
    .join('');

  const btsSectionHtml =
    btsPhotoItems.length > 0
      ? `
    <section class="bts-section">
      <div class="eyebrow">Stills &amp; Production Archive</div>
      <h2>Behind-the-Scenes Stills</h2>
      <div class="bts-grid">
        ${btsPhotoItems
          .map(
            (photo, idx) => `
        <figure class="bts-card">
          <div class="bts-frame">
            <img src="${embeddedBtsSources[idx]}" alt="${escapeHtml(photo.title)} — ${escapeHtml(photo.filmRef)}" referrerpolicy="no-referrer" />
          </div>
          <figcaption class="bts-caption">
            <div class="bts-meta">
              <span class="bts-phase">${escapeHtml(photo.phase)}</span>
              <span class="num">${photo.year} &middot; ${escapeHtml(photo.filmRef)}</span>
            </div>
            <div class="bts-title">${escapeHtml(photo.title)}</div>
            <p class="bts-text">${escapeHtml(photo.caption)}</p>
          </figcaption>
        </figure>`
          )
          .join('')}
      </div>
    </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.name)} — Electronic Press Kit</title>
  <style>
    @page {
      size: letter;
      margin: 14mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111114;
      background: #f4f4f2;
      line-height: 1.5;
      padding: 28px 18px 48px;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #4b4b52;
    }
    .print-btn {
      background: #111114;
      color: #ffffff;
      border: 1px solid #111114;
      padding: 10px 16px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      cursor: pointer;
    }
    .print-btn:hover {
      background: #ff3e00;
      border-color: #ff3e00;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #d4d4d8;
      padding: 36px 40px;
    }
    .header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 18px;
      border-bottom: 2px solid #111114;
      margin-bottom: 26px;
    }
    .eyebrow {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.18em;
      color: #ff3e00;
      margin-bottom: 6px;
    }
    h1 {
      font-size: 38px;
      line-height: 0.92;
      letter-spacing: -0.04em;
      text-transform: uppercase;
      font-weight: 800;
    }
    .header-meta {
      text-align: right;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #3f3f46;
      line-height: 1.65;
    }
    .hero {
      display: grid;
      grid-template-columns: 1.65fr 1fr;
      gap: 28px;
      padding-bottom: 24px;
      border-bottom: 1px solid #d4d4d8;
      align-items: stretch;
    }
    .bio p {
      font-size: 13px;
      color: #27272a;
      line-height: 1.65;
      margin-bottom: 12px;
    }
    .bio p:first-child {
      color: #111114;
      font-weight: 500;
    }
    .short-bio-box {
      margin-top: 14px;
      padding: 12px 14px;
      background: #f8f8f7;
      border-left: 2px solid #ff3e00;
      border-top: 1px solid #e4e4e7;
      border-right: 1px solid #e4e4e7;
      border-bottom: 1px solid #e4e4e7;
    }
    .short-bio-label {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #52525b;
      margin-bottom: 4px;
    }
    .short-bio-box p {
      font-size: 11.5px;
      color: #111114;
      margin-bottom: 0;
    }
    .portrait-card {
      border: 1px solid #d4d4d8;
      display: flex;
      flex-direction: column;
      background: #fafafa;
    }
    .portrait-card img {
      width: 100%;
      height: 270px;
      object-fit: cover;
      object-position: center;
      display: block;
    }
    .portrait-caption {
      padding: 8px 10px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      justify-content: space-between;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #52525b;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      padding: 18px 0;
      border-bottom: 1px solid #d4d4d8;
    }
    .metric-label {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.13em;
      color: #52525b;
      margin-bottom: 4px;
    }
    .metric-value {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    section {
      padding: 20px 0;
      border-bottom: 1px solid #d4d4d8;
      break-inside: avoid;
    }
    section:last-of-type {
      border-bottom: none;
    }
    h2 {
      font-size: 16px;
      text-transform: uppercase;
      letter-spacing: -0.02em;
      font-weight: 800;
      margin-bottom: 12px;
    }
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }
    .card {
      border: 1px solid #d4d4d8;
      padding: 11px 12px;
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #52525b;
    }
    .laurel-year {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-variant-numeric: tabular-nums;
    }
    .dc-tag {
      color: #ff3e00;
      font-weight: 700;
    }
    .card-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      margin-bottom: 4px;
      line-height: 1.3;
    }
    .card-meta {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      color: #52525b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
    }
    th {
      text-align: left;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #52525b;
      padding: 8px 6px;
      border-bottom: 1px solid #111114;
      font-weight: 600;
    }
    td {
      padding: 9px 6px;
      border-bottom: 1px solid #e4e4e7;
    }
    .film-title {
      font-weight: 700;
    }
    .num {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .dc-cell {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      color: #ff3e00;
      font-weight: 700;
    }
    .gear-table {
      border: 1px solid #d4d4d8;
    }
    .gear-row {
      display: grid;
      grid-template-columns: 165px 1fr 1fr;
      gap: 12px;
      padding: 9px 12px;
      border-bottom: 1px solid #e4e4e7;
      align-items: baseline;
    }
    .gear-row:last-child {
      border-bottom: none;
    }
    .gear-cat {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #ff3e00;
    }
    .gear-primary {
      font-size: 11.5px;
      font-weight: 600;
    }
    .gear-details {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      color: #52525b;
    }
    .skill-card {
      border: 1px solid #d4d4d8;
      padding: 11px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .skill-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 5px;
    }
    .skill-summary {
      font-size: 10.5px;
      color: #3f3f46;
      line-height: 1.5;
    }
    .skill-focus {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 8.5px;
      color: #52525b;
      padding-top: 6px;
      border-top: 1px solid #e4e4e7;
    }
    .bts-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }
    .bts-card {
      border: 1px solid #d4d4d8;
      background: #fafafa;
      display: flex;
      flex-direction: column;
      break-inside: avoid;
    }
    .bts-frame {
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #111114;
      overflow: hidden;
    }
    .bts-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
      display: block;
    }
    .bts-caption {
      padding: 9px 11px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .bts-meta {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #52525b;
    }
    .bts-phase {
      color: #ff3e00;
      font-weight: 700;
    }
    .bts-title {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: -0.01em;
      color: #111114;
    }
    .bts-text {
      font-size: 9.5px;
      line-height: 1.45;
      color: #3f3f46;
    }
    .footer {
      margin-top: 20px;
      padding-top: 12px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #52525b;
    }
    .footer a {
      color: #111114;
      text-decoration: none;
    }
    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .toolbar {
        display: none !important;
      }
      .sheet {
        border: none;
        padding: 0;
        max-width: none;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Electronic Press Kit &middot; Print-Ready One-Sheet</span>
    <button type="button" class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <header class="header">
      <div>
        <div class="eyebrow">Electronic Press Kit &middot; One-Sheet</div>
        <h1>${escapeHtml(payload.name)}</h1>
      </div>
      <div class="header-meta">
        <div>${escapeHtml(payload.role)}</div>
        <div>${escapeHtml(payload.email)}</div>
        <div>Generated ${escapeHtml(generatedDate)}</div>
      </div>
    </header>

    <div class="hero">
      <div class="bio">
        ${bioHtml}
        <div class="short-bio-box">
          <div class="short-bio-label">Approved Short Program Bio</div>
          <p>${escapeHtml(payload.shortBio)}</p>
        </div>
      </div>
      <figure class="portrait-card">
        <img src="${imgSrc}" alt="Headshot portrait of ${escapeHtml(payload.name)}" />
        <figcaption class="portrait-caption">
          <span>${escapeHtml(payload.name)}</span>
          <span>Headshot</span>
        </figcaption>
      </figure>
    </div>

    <div class="metrics">
      ${metricsHtml}
    </div>

    <section>
      <div class="eyebrow">Recognition &amp; Releases</div>
      <h2>Selections, Laurels &amp; Editions</h2>
      <div class="grid-3">
        ${laurelsHtml}
      </div>
    </section>
    ${btsSectionHtml}
    <section>
      <div class="eyebrow">Filmography</div>
      <h2>Selected Short Films</h2>
      <table>
        <thead>
          <tr>
            <th>Title</th>
            <th>Year</th>
            <th>Runtime</th>
            <th>Format</th>
            <th>Edition</th>
          </tr>
        </thead>
        <tbody>
          ${filmographyRows}
        </tbody>
      </table>
    </section>

    <section>
      <div class="eyebrow">Technical Profile</div>
      <h2>Camera &amp; Production Kit</h2>
      <div class="gear-table">
        ${gearRows}
      </div>
    </section>

    <section>
      <div class="eyebrow">Capabilities</div>
      <h2>Skills &amp; Filmmaking Expertise</h2>
      <div class="grid-3">
        ${skillsHtml}
      </div>
    </section>

    <footer class="footer">
      <div>Inquiries: <a href="mailto:${escapeHtml(payload.email)}">${escapeHtml(payload.email)}</a></div>
      <div>
        <a href="${escapeHtml(payload.youtubeUrl)}">YouTube</a> &middot;
        <a href="${escapeHtml(payload.substackUrl)}">Substack</a> &middot;
        <a href="${escapeHtml(payload.letterboxdUrl)}">Letterboxd</a> &middot;
        <a href="${escapeHtml(payload.instagramUrl)}">Instagram</a>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export async function downloadPrintablePressKit(payload: PressKitPayload): Promise<void> {
  const html = await generatePrintablePressKitHtml(payload);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hussain-ahmad-press-kit.html';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
