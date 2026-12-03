/* Hình minh họa: nhân vật chiến dịch (ảnh trong assets/characters) và hình sản phẩm dạng SVG cho từng Round.
 * Muốn dùng ảnh sản phẩm thật: đặt ảnh vào public/assets/products/ và thêm `image: 'assets/products/ten-anh.webp'`
 * vào `product` của Round tương ứng trong survey-config.js.
 */
(function () {
  'use strict';
  const NAVY = '#1A1D33', PINK = '#F662DC', YELLOW = '#FFC24B', MINT = '#96FEB3', WHITE = '#FFFFFF';

  const CHARACTERS = {
    'chi-ba': 'Chị Ba', 'chi-ba-can': 'Chị Ba', 'chi-ca': 'Chị Cả', 'chi-ca-lich': 'Chị Cả',
    'chi-tu': 'Chị Tư', 'em-trai': 'Em Trai', 'em-trai-nhay': 'Em Trai', 'em-ut': 'Em Út'
  };
  function character(name, cls) {
    return `<img class="char ${cls || ''}" src="assets/characters/${name}.webp" alt="Nhân vật ${CHARACTERS[name] || ''}" decoding="async">`;
  }

  const s = `stroke="${NAVY}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
  const PRODUCTS = {
    headphones: `
      <path d="M52 92V76a48 48 0 0 1 96 0v16" fill="none" ${s} stroke-width="11"/>
      <path d="M52 92V76a48 48 0 0 1 96 0v16" fill="none" stroke="${PINK}" stroke-width="4"/>
      <rect x="34" y="82" width="34" height="50" rx="14" fill="${PINK}" ${s}/>
      <rect x="132" y="82" width="34" height="50" rx="14" fill="${PINK}" ${s}/>
      <rect x="44" y="94" width="12" height="26" rx="6" fill="${YELLOW}"/>
      <rect x="144" y="94" width="12" height="26" rx="6" fill="${YELLOW}"/>
      <path d="M100 52v-8M86 56l-4-7M114 56l4-7" ${s} stroke-width="4"/>`,
    sneaker: `
      <path d="M26 112c0-14 6-30 14-38 6 6 18 9 30 6l14-18c10 10 30 26 58 32 18 4 32 10 32 22v8H26z" fill="${WHITE}" ${s}/>
      <path d="M26 112h148v10a6 6 0 0 1-6 6H32a6 6 0 0 1-6-6z" fill="${MINT}" ${s}/>
      <path d="M84 62c8 10 22 22 38 28" fill="none" ${s} stroke-width="4"/>
      <path d="M78 74l10 4M86 66l10 4M70 82l10 4" ${s} stroke-width="4"/>
      <path d="M118 92c12 4 26 6 38 6" fill="none" stroke="${PINK}" stroke-width="7" stroke-linecap="round"/>`,
    speaker: `
      <rect x="48" y="30" width="104" height="104" rx="22" fill="${NAVY}" ${s}/>
      <circle cx="100" cy="92" r="28" fill="${PINK}" ${s}/>
      <circle cx="100" cy="92" r="11" fill="${YELLOW}" ${s} stroke-width="4"/>
      <circle cx="100" cy="50" r="8" fill="${MINT}"/>
      <path d="M164 64q10 14 0 28M174 56q16 22 0 44" fill="none" stroke="${PINK}" stroke-width="5" stroke-linecap="round"/>
      <path d="M36 64q-10 14 0 28M26 56q-16 22 0 44" fill="none" stroke="${PINK}" stroke-width="5" stroke-linecap="round"/>`,
    backpack: `
      <path d="M82 32a18 18 0 0 1 36 0" fill="none" ${s} stroke-width="7"/>
      <rect x="52" y="34" width="96" height="108" rx="30" fill="${YELLOW}" ${s}/>
      <path d="M52 70a30 30 0 0 1 30-30h36a30 30 0 0 1 30 30v6H52z" fill="${PINK}" ${s}/>
      <rect x="72" y="96" width="56" height="34" rx="10" fill="${WHITE}" ${s}/>
      <path d="M72 108h56" ${s} stroke-width="4"/>
      <rect x="94" y="72" width="12" height="14" rx="4" fill="${NAVY}"/>`,
    tablet: `
      <rect x="40" y="24" width="120" height="116" rx="16" fill="${NAVY}" ${s}/>
      <rect x="50" y="36" width="100" height="90" rx="8" fill="${MINT}"/>
      <rect x="60" y="48" width="48" height="8" rx="4" fill="${NAVY}" opacity=".7"/>
      <rect x="60" y="64" width="80" height="6" rx="3" fill="${WHITE}"/>
      <rect x="60" y="76" width="64" height="6" rx="3" fill="${WHITE}"/>
      <rect x="60" y="92" width="34" height="24" rx="6" fill="${PINK}"/>
      <rect x="100" y="92" width="40" height="24" rx="6" fill="${YELLOW}"/>
      <circle cx="100" cy="132" r="3" fill="${WHITE}"/>`
  };
  function product(p) {
    if (p.image) return `<img class="product-img" src="${p.image}" alt="${p.name}" decoding="async">`;
    return `<svg class="product-art" viewBox="0 0 200 160" role="img" aria-label="${p.name}">
      <circle cx="100" cy="84" r="70" fill="${WHITE}" opacity=".55"/>${PRODUCTS[p.art] || ''}</svg>`;
  }

  window.ART = { character, product };
})();
