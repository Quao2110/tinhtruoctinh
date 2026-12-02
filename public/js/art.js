/* Hình minh họa dạng SVG (nhân vật "Ting" và minh họa từng Round).
 * Khi có bộ nhận diện/nhân vật chính thức của chiến dịch, thay các hàm dưới đây
 * bằng thẻ <img src="assets/..."> tương ứng.
 */
(function () {
  'use strict';
  const INK = '#1F1A3D', ORANGE = '#FF5B2E', YELLOW = '#FFC531', MINT = '#1FB89A', CREAM = '#FFF6E9', PINK = '#FF9FB2';

  function face(mood) {
    const eyes = mood === 'think'
      ? `<path d="M84 92h14M114 92h14" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`
      : `<circle cx="91" cy="92" r="8" fill="${INK}"/><circle cx="121" cy="92" r="8" fill="${INK}"/><circle cx="94" cy="89" r="2.6" fill="#fff"/><circle cx="124" cy="89" r="2.6" fill="#fff"/>`;
    const mouth = mood === 'wow'
      ? `<ellipse cx="106" cy="118" rx="8" ry="10" fill="${INK}"/>`
      : mood === 'think'
        ? `<path d="M96 120q10-6 20 0" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`
        : `<path d="M92 112q14 16 28 0" stroke="${INK}" stroke-width="5.5" fill="none" stroke-linecap="round"/>`;
    return eyes + mouth + `<circle cx="80" cy="108" r="7" fill="${PINK}" opacity=".8"/><circle cx="132" cy="108" r="7" fill="${PINK}" opacity=".8"/>`;
  }

  function mascot(opts) {
    const o = Object.assign({ mood: 'happy', bubble: 'TING!', size: 200 }, opts || {});
    const bubble = o.bubble
      ? `<g class="ting-bubble"><path d="M148 18h56a12 12 0 0 1 12 12v22a12 12 0 0 1-12 12h-30l-12 12 2-12h-16a12 12 0 0 1-12-12V30a12 12 0 0 1 12-12z" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/><text x="176" y="49" text-anchor="middle" font-family="Baloo 2, sans-serif" font-weight="800" font-size="${o.bubble.length <= 5 ? 20 : 15}" fill="${INK}">${o.bubble}</text></g>`
      : '';
    return `<svg class="mascot" viewBox="0 0 230 230" width="${o.size}" height="${o.size}" role="img" aria-label="Nhân vật Ting">
      <ellipse cx="106" cy="214" rx="56" ry="9" fill="${INK}" opacity=".12"/>
      <path d="M40 120q-22 6-22 26" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M172 120q24-4 26-30" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <circle cx="198" cy="86" r="9" fill="${ORANGE}" stroke="${INK}" stroke-width="4"/>
      <rect x="44" y="38" width="124" height="166" rx="26" fill="${INK}"/>
      <rect x="54" y="52" width="104" height="138" rx="16" fill="${CREAM}"/>
      <rect x="92" y="43" width="28" height="5" rx="2.5" fill="#4B4570"/>
      <path d="M54 68a16 16 0 0 1 16-16h72a16 16 0 0 1 16 16v4H54z" fill="${ORANGE}"/>
      ${face(o.mood)}
      <rect x="74" y="146" width="64" height="26" rx="13" fill="${MINT}"/>
      <text x="106" y="165" text-anchor="middle" font-family="Baloo 2, sans-serif" font-weight="800" font-size="16" fill="#fff">TÍNH</text>
      ${bubble}
    </svg>`;
  }

  const wrap = (inner, label) => `<svg class="round-art" viewBox="0 0 320 170" role="img" aria-label="${label}">${inner}</svg>`;

  const ROUND = {
    need: () => wrap(`
      <rect x="0" y="0" width="320" height="170" rx="22" fill="#FFE7D6"/>
      <g transform="translate(70 30)">
        <path d="M10 80V62a50 50 0 0 1 100 0v18" stroke="${INK}" stroke-width="10" fill="none" stroke-linecap="round"/>
        <rect x="0" y="70" width="30" height="50" rx="12" fill="${ORANGE}" stroke="${INK}" stroke-width="5"/>
        <rect x="90" y="70" width="30" height="50" rx="12" fill="${ORANGE}" stroke="${INK}" stroke-width="5"/>
      </g>
      <g transform="translate(200 26) rotate(10)">
        <path d="M0 14L14 0h62a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H14L0 42z" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/>
        <circle cx="16" cy="28" r="5" fill="${INK}"/>
        <text x="50" y="37" text-anchor="middle" font-family="Baloo 2, sans-serif" font-weight="800" font-size="24" fill="${INK}">-30%</text>
      </g>
      <g transform="translate(30 112)"><circle r="18" fill="#fff" stroke="${INK}" stroke-width="4"/><text y="7" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="22" fill="${ORANGE}">?</text></g>`, 'Tai nghe đang giảm giá 30%'),

    total_cost: () => wrap(`
      <rect x="0" y="0" width="320" height="170" rx="22" fill="#E3F6F1"/>
      ${[0, 1, 2].map((i) => `<g transform="translate(${28 + i * 74} 50)"><rect width="62" height="56" rx="12" fill="#fff" stroke="${INK}" stroke-width="4"/><text x="31" y="26" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="700" font-size="11" fill="#6B6688">KỲ ${i + 1}</text><text x="31" y="46" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="19" fill="${INK}">200K</text></g>${i < 2 ? `<text x="${97 + i * 74}" y="86" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="20" fill="${INK}">+</text>` : ''}`).join('')}
      <text x="250" y="86" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="22" fill="${INK}">=</text>
      <g transform="translate(262 52)"><circle cx="24" cy="26" r="26" fill="${ORANGE}" stroke="${INK}" stroke-width="4"/><text x="24" y="36" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="28" fill="#fff">?</text></g>
      <text x="160" y="140" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="600" font-size="13" fill="#4B4570">+ phí phát sinh (nếu có)</text>`, 'Ba kỳ thanh toán 200 nghìn đồng'),

    affordability: () => wrap(`
      <rect x="0" y="0" width="320" height="170" rx="22" fill="#FFF3CC"/>
      <g transform="translate(40 40)">
        <rect width="120" height="86" rx="16" fill="${ORANGE}" stroke="${INK}" stroke-width="5"/>
        <rect x="70" y="28" width="58" height="32" rx="10" fill="${YELLOW}" stroke="${INK}" stroke-width="5"/>
        <circle cx="90" cy="44" r="6" fill="${INK}"/>
        <text x="14" y="76" font-family="Baloo 2" font-weight="800" font-size="15" fill="#fff">5.000.000đ</text>
      </g>
      ${[['Ăn uống', 18], ['Đi lại', 50], ['Học tập', 82], ['BNPL', 114]].map(([t, y]) => `<g transform="translate(188 ${y})"><rect width="104" height="26" rx="13" fill="${t === 'BNPL' ? MINT : '#fff'}" stroke="${INK}" stroke-width="3"/><text x="52" y="18" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="700" font-size="12" fill="${t === 'BNPL' ? '#fff' : INK}">− ${t}</text></g>`).join('')}`, 'Thu nhập 5 triệu và các khoản chi'),

    repayment: () => wrap(`
      <rect x="0" y="0" width="320" height="170" rx="22" fill="#ECE8FF"/>
      <g transform="translate(46 24)">
        <rect width="150" height="124" rx="16" fill="#fff" stroke="${INK}" stroke-width="5"/>
        <path d="M0 16a16 16 0 0 1 16-16h118a16 16 0 0 1 16 16v20H0z" fill="${ORANGE}"/>
        <rect x="30" y="-10" width="10" height="22" rx="5" fill="${INK}"/><rect x="110" y="-10" width="10" height="22" rx="5" fill="${INK}"/>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${16 + (i % 4) * 32}" y="${50 + Math.floor(i / 4) * 34}" width="22" height="22" rx="6" fill="${i === 2 || i === 6 ? YELLOW : '#F1EEF9'}" stroke="${i === 2 || i === 6 ? INK : 'none'}" stroke-width="3"/>`).join('')}
      </g>
      <g transform="translate(226 44)"><path d="M10 0h56l-6 20h-50z" fill="${MINT}" stroke="${INK}" stroke-width="4"/><text x="36" y="58" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="34" fill="${INK}">✈</text><text x="36" y="98" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="700" font-size="12" fill="#4B4570">tháng tới</text></g>`, 'Lịch thanh toán và chuyến đi tháng tới')
  };

  window.ART = { mascot, round: (key) => (ROUND[key] ? ROUND[key]() : '') };
})();
