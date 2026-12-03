/*
 * NỘI DUNG KHẢO SÁT "TÍNH TRƯỚC KHI TING"
 * File này dùng chung cho cả giao diện (trình duyệt) và máy chủ (Cloudflare Worker).
 * Muốn sửa câu chữ, phương án, phản hồi hay lời nhận xét kết quả: sửa tại đây.
 * LƯU Ý: không đổi giá trị `v` (mã lưu trong dữ liệu) sau khi đã thu thập phản hồi.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SURVEY = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIKERT7 = [
    'Hoàn toàn không đồng ý', 'Không đồng ý', 'Hơi không đồng ý', 'Trung lập',
    'Hơi đồng ý', 'Đồng ý', 'Hoàn toàn đồng ý'
  ];

  const CHANNELS = [
    { v: 'facebook', key: 'Facebook', l: 'Facebook' },
    { v: 'tiktok', key: 'TikTok', l: 'TikTok' },
    { v: 'threads', key: 'Threads', l: 'Threads' },
    { v: 'event', key: 'Event', l: 'Sự kiện trực tiếp' },
    { v: 'friends', key: 'Friends', l: 'Bạn bè/người quen chia sẻ' },
    { v: 'other', key: 'Other', l: 'Kênh khác' },
    { v: 'dontremember', key: 'DontRemember', l: 'Không nhớ rõ' }
  ];

  const CONTENT = [
    { v: 'film', key: 'Animation_Film', l: 'Animation Film - Phim hoạt hình' },
    { v: 'ost', key: 'OST', l: 'OST “Tính Tịch Tình Ting”' },
    { v: 'post', key: 'Fanpage_Post', l: 'Bài đăng hình ảnh/bài viết trên Fanpage' },
    { v: 'video', key: 'Short_Video', l: 'Video ngắn/nội dung truyền thông trên mạng xã hội' },
    { v: 'event', key: 'Event_Content', l: 'Nội dung truyền thông tại sự kiện trực tiếp' },
    { v: 'other', key: 'Other', l: 'Nội dung khác' },
    { v: 'dontremember', key: 'DontRemember', l: 'Không nhớ rõ' }
  ];

  const YES_NO_UNSURE = [
    { v: 'yes', l: 'Đã từng' },
    { v: 'no', l: 'Chưa từng' },
    { v: 'unsure', l: 'Không chắc/Không nhớ' }
  ];

  const scale = (labels) => labels.map((l, i) => ({ v: i + 1, l }));
  const UNSURE = { v: 'E', l: 'Tôi không chắc.', fixed: true }; // luôn ở cuối, không đảo

  /* ================= DECISION CHECK: 4 Round chính + Final Round =================
   * - factor / factorName: yếu tố đánh giá nội bộ (KHÔNG hiển thị trước khi trả lời).
   * - best: mã phương án được 1 điểm (chấm theo mã, không theo vị trí sau khi đảo).
   * - feedback: lời giải thích chỉ hiển thị ở màn hình Kết quả.
   * - character / say: nhân vật và lời thoại minh họa (có thể đổi).
   */
  const ROUNDS = [
    {
      key: 'r1', num: 1, title: 'DEAL HỜI TRONG 15 PHÚT',
      factor: 'need', factorName: 'Nhu cầu thực tế', exportName: 'Actual_Need',
      cardQuestion: 'Mình có thực sự cần?',
      character: 'em-trai', say: 'Đẹp quá, lại còn đang sale nữa!',
      product: {
        art: 'headphones', name: 'Tai nghe Bluetooth chống ồn',
        price: '840.000đ', oldPrice: '1.200.000đ',
        flash: 'Flash Sale −30% · Còn 15 phút',
        installment: '280.000đ × 3 kỳ',
        meta: 'Đánh giá 4.9/5 · Đã bán 2.300 sản phẩm'
      },
      context: [
        'Bạn nhìn thấy một mẫu tai nghe Bluetooth đang được giảm giá. Sản phẩm có thiết kế đẹp, tính năng chống ồn và đang được nhiều người giới thiệu trên TikTok.',
        'Chiếc tai nghe hiện tại của bạn vẫn hoạt động tốt và đáp ứng nhu cầu sử dụng hằng ngày.',
        'Nếu sử dụng Mua trước trả sau (BNPL), bạn chỉ cần thanh toán 280.000đ mỗi kỳ trong 3 kỳ, không phát sinh phí.'
      ],
      questions: ['dc1'],
      feedback: 'Một món đồ đang giảm giá chưa chắc là món đồ bạn thực sự cần. Hãy xem xét giá trị mà sản phẩm mang lại đối với nhu cầu hiện tại của mình.'
    },
    {
      key: 'r2', num: 2, title: 'ƯU ĐÃI DÀNH RIÊNG CHO BẠN',
      factor: 'total_cost', factorName: 'Tổng chi phí', exportName: 'Total_Payment_Cost',
      cardQuestion: 'Cuối cùng mình phải trả bao nhiêu?',
      character: 'em-ut', say: 'Có voucher 100K nè, vậy là hời rồi ha?',
      product: {
        art: 'sneaker', name: 'Giày sneaker', price: '1.200.000đ',
        tags: ['Lãi suất 0%', 'Voucher giảm 100.000đ khi sử dụng Mua trước trả sau (BNPL)']
      },
      table: {
        head: ['Thông tin thanh toán', 'Giá trị'],
        rows: [
          ['Giá thanh toán trực tiếp', '1.200.000đ'],
          ['Voucher khi sử dụng Mua trước trả sau (BNPL)', '100.000đ'],
          ['Số kỳ thanh toán', '4 kỳ'],
          ['Tiền hàng mỗi kỳ', '275.000đ'],
          ['Phí dịch vụ', '30.000đ/kỳ'],
          ['Lãi suất', '0%']
        ]
      },
      context: ['Bạn đang có nhu cầu mua một đôi giày sneaker và cân nhắc giữa thanh toán toàn bộ ngay hoặc sử dụng Mua trước trả sau (BNPL) để nhận ưu đãi.'],
      questions: ['dc2', 'dc2b'],
      formula: '1.200.000 − 100.000 + (30.000 × 4) = 1.220.000đ',
      feedback: 'Lãi suất 0% không đồng nghĩa với việc không phát sinh chi phí. Hãy kiểm tra tổng số tiền phải trả thay vì chỉ nhìn vào voucher hoặc khoản thanh toán từng kỳ.'
    },
    {
      key: 'r3', num: 3, title: 'MÓN ĐỒ TRONG WISHLIST',
      factor: 'affordability', factorName: 'Khả năng chi trả', exportName: 'Affordability',
      cardQuestion: 'Ngân sách của mình có đủ?',
      character: 'chi-ba-can', say: 'Hạn mức còn tận 4 triệu lận!',
      product: {
        art: 'speaker', name: 'Loa Bluetooth', price: '1.800.000đ',
        installment: '600.000đ/tháng × 3 tháng',
        tags: ['Hạn mức còn khả dụng: 4.000.000đ', 'Lãi suất 0% · Không phí dịch vụ']
      },
      table: {
        title: 'Thông tin tài chính cá nhân',
        head: ['Khoản mục', 'Số tiền'],
        rows: [
          ['Thu nhập cố định mỗi tháng', '5.000.000đ'],
          ['Chi phí sinh hoạt mỗi tháng', '3.500.000đ'],
          ['Khoản trả góp hiện có mỗi tháng', '700.000đ'],
          ['Thu nhập làm thêm dự kiến tháng tới', '1.000.000đ'],
          ['Hạn mức Mua trước trả sau còn lại', '4.000.000đ']
        ]
      },
      context: [
        'Bạn đang cân nhắc mua một chiếc loa Bluetooth bằng hình thức Mua trước trả sau (BNPL).',
        'Khoản trả góp hiện tại của bạn còn kéo dài ít nhất 3 tháng. Khoản thu nhập làm thêm dự kiến 1.000.000đ chưa được xác nhận.'
      ],
      questions: ['dc3', 'dc3b'],
      formula: '5.000.000 − 3.500.000 − 700.000 − 600.000 = 200.000đ',
      feedback: 'Hạn mức Mua trước trả sau (BNPL) không đồng nghĩa với khả năng chi trả thực tế. Hãy cân nhắc ngân sách trong suốt thời gian thanh toán.'
    },
    {
      key: 'r4', num: 4, title: 'ĐƠN HÀNG MỚI CỦA BẠN',
      factor: 'repayment', factorName: 'Nghĩa vụ thanh toán', exportName: 'Payment_Obligations',
      cardQuestion: 'Mình cần trả khi nào?',
      character: 'chi-ca-lich', say: 'Bật thanh toán tự động rồi, khỏi lo!',
      product: {
        art: 'backpack', name: 'Balo thời trang', price: '900.000đ',
        installment: '300.000đ × 3 kỳ', tags: ['Hỗ trợ thanh toán tự động']
      },
      schedule: {
        title: 'Lịch thanh toán',
        items: [
          { label: 'Kỳ 1', day: '05', amount: '300.000đ' },
          { label: 'Kỳ 2', day: '05', amount: '300.000đ' },
          { label: 'Kỳ 3', day: '05', amount: '300.000đ' }
        ],
        notes: [['Ngày nhận lương', 'Ngày 10'], ['Phí trả chậm mỗi kỳ', '50.000đ']]
      },
      context: [
        'Bạn đang cân nhắc mua một chiếc balo bằng hình thức Mua trước trả sau (BNPL). Ngày đến hạn thanh toán là ngày 05 hằng tháng, trong khi bạn thường nhận lương vào ngày 10.',
        'Dịch vụ hỗ trợ thanh toán tự động. Theo điều khoản giả định, mỗi kỳ thanh toán trễ hạn sẽ phát sinh 50.000đ phí trả chậm.'
      ],
      questions: ['dc4', 'dc4b'],
      formula: '50.000 × 3 = 150.000đ',
      feedback: 'Thanh toán tự động không bảo đảm tài khoản luôn có đủ tiền. Hãy kiểm tra ngày đến hạn, thời điểm có thu nhập và điều khoản thanh toán trước khi quyết định.'
    },
    {
      key: 'final', num: 5, title: 'ĐẾN LƯỢT BẠN QUYẾT ĐỊNH', final: true,
      exportName: 'Final',
      character: 'chi-tu', say: 'Máy hỏng rồi, giờ tính sao đây ta?',
      product: {
        art: 'tablet', name: 'Máy tính bảng', price: '2.400.000đ',
        installment: '600.000đ/tháng × 4 tháng', tags: ['Lãi suất 0% · Không phí dịch vụ']
      },
      table: {
        head: ['Thông tin', 'Giá trị'],
        rows: [
          ['Tổng số tiền phải trả', '2.400.000đ'],
          ['Ngân sách còn lại mỗi tháng', '1.200.000đ'],
          ['Ngày nhận thu nhập', 'Ngày 05'],
          ['Ngày đến hạn thanh toán', 'Ngày 15']
        ]
      },
      context: [
        'Thiết bị phục vụ việc học hiện tại của bạn đã bị hỏng và bạn cần một thiết bị thay thế.',
        'Bạn tìm thấy một chiếc máy tính bảng phù hợp với nhu cầu sử dụng, có giá 2.400.000đ.',
        'Sau khi trừ chi phí sinh hoạt, khoản dự phòng và các nghĩa vụ thanh toán hiện có, bạn còn 1.200.000đ mỗi tháng trong 4 tháng tới.'
      ],
      questions: ['dc5a', 'dc5b', 'dc5c'],
      feedback: 'Mua trước trả sau (BNPL) có thể là một phương án phù hợp khi bạn đã cân nhắc nhu cầu thực tế, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán.'
    }
  ];
  const MAIN_ROUNDS = ROUNDS.filter((r) => !r.final);

  /* Câu hỏi Decision Check (mã phương án cố định A-E) */
  const DC_FIELDS = {
    dc1: {
      type: 'single', required: true, shuffle: true, score: 'decision', best: 'C', round: 'r1',
      label: 'Trong tình huống này, bạn sẽ ưu tiên thực hiện việc nào trước khi đưa ra quyết định?',
      options: [
        { v: 'A', l: 'Kiểm tra mức giảm giá so với những đợt khuyến mãi trước.' },
        { v: 'B', l: 'Xem đánh giá và trải nghiệm của những người đã mua sản phẩm.' },
        { v: 'C', l: 'So sánh tính năng của tai nghe mới với nhu cầu sử dụng hiện tại.' },
        { v: 'D', l: 'Kiểm tra số tiền cần thanh toán trong mỗi kỳ.' }
      ]
    },
    dc2: {
      type: 'single', required: true, shuffle: true, score: 'decision', best: 'A', round: 'r2',
      label: 'Để so sánh mức độ tiết kiệm giữa hai phương thức thanh toán, bạn sẽ ưu tiên kiểm tra thông tin nào?',
      options: [
        { v: 'A', l: 'Tổng số tiền phải trả sau khi áp dụng voucher và các khoản phí.' },
        { v: 'B', l: 'Giá trị voucher nhận được khi lựa chọn phương thức thanh toán.' },
        { v: 'C', l: 'Số tiền cần thanh toán trong kỳ đầu tiên.' },
        { v: 'D', l: 'Mức lãi suất được áp dụng trong suốt thời gian thanh toán.' }
      ]
    },
    dc2b: {
      type: 'single', required: true, shuffle: true, score: 'calc', best: 'D', round: 'r2',
      label: 'Theo thông tin trên, tổng số tiền bạn phải thanh toán nếu sử dụng Mua trước trả sau (BNPL) là bao nhiêu?',
      options: [
        { v: 'A', l: '1.100.000đ.' }, { v: 'B', l: '1.130.000đ.' }, { v: 'C', l: '1.200.000đ.' }, { v: 'D', l: '1.220.000đ.' }, UNSURE
      ]
    },
    dc3: {
      type: 'single', required: true, shuffle: true, score: 'decision', best: 'B', round: 'r3',
      label: 'Bạn sẽ ưu tiên dựa vào thông tin nào để đánh giá khả năng chi trả cho sản phẩm?',
      options: [
        { v: 'A', l: 'Hạn mức Mua trước trả sau (BNPL) hiện còn khả dụng.' },
        { v: 'B', l: 'Thu nhập chắc chắn sau khi trừ chi phí và các khoản phải trả trong từng tháng.' },
        { v: 'C', l: 'Thu nhập hiện tại kết hợp với khoản thu nhập làm thêm dự kiến.' },
        { v: 'D', l: 'Số tiền trả góp mới so với số tiền còn lại của tháng hiện tại.' }
      ]
    },
    dc3b: {
      type: 'single', required: true, shuffle: true, score: 'calc', best: 'C', round: 'r3',
      label: 'Nếu mua sản phẩm và không tính khoản thu nhập làm thêm chưa được xác nhận, bạn sẽ còn lại bao nhiêu tiền mỗi tháng sau khi thanh toán các khoản chi phí đã nêu?',
      options: [
        { v: 'A', l: '800.000đ.' }, { v: 'B', l: '1.200.000đ.' }, { v: 'C', l: '200.000đ.' }, { v: 'D', l: '1.500.000đ.' }, UNSURE
      ]
    },
    dc4: {
      type: 'single', required: true, shuffle: true, score: 'decision', best: 'D', round: 'r4',
      label: 'Trước khi xác nhận giao dịch, bạn sẽ ưu tiên thực hiện việc nào?',
      options: [
        { v: 'A', l: 'Đặt lời nhắc thanh toán vào ngày nhận lương hằng tháng.' },
        { v: 'B', l: 'Kiểm tra số dư hiện tại để bảo đảm thanh toán được kỳ đầu tiên.' },
        { v: 'C', l: 'Bật tính năng thanh toán tự động để hạn chế việc quên thanh toán.' },
        { v: 'D', l: 'Đối chiếu lịch đến hạn với thời điểm có tiền và điều khoản trả chậm.' }
      ]
    },
    dc4b: {
      type: 'single', required: true, shuffle: true, score: 'calc', best: 'B', round: 'r4',
      label: 'Giả sử bạn không có sẵn tiền trước ngày nhận lương và chỉ có thể thanh toán vào ngày 10 mỗi tháng, tổng phí trả chậm sau 3 kỳ là bao nhiêu?',
      options: [
        { v: 'A', l: '50.000đ.' }, { v: 'B', l: '150.000đ.' }, { v: 'C', l: '100.000đ.' }, { v: 'D', l: 'Không phát sinh phí vì đã bật thanh toán tự động.' }, UNSURE
      ]
    },
    dc5a: {
      type: 'single', required: true, shuffle: true, round: 'final',
      label: 'Trong tình huống này, bạn có xu hướng đưa ra quyết định nào?',
      options: [
        { v: 'A', l: 'Mua sản phẩm bằng hình thức Mua trước trả sau (BNPL).' },
        { v: 'B', l: 'Chờ đến khi có đủ tiền để thanh toán toàn bộ.' },
        { v: 'C', l: 'Tìm một sản phẩm khác có mức giá thấp hơn.' },
        { v: 'D', l: 'Chưa đưa ra quyết định và tiếp tục tìm hiểu.' }
      ]
    },
    dc5b: { type: 'text', round: 'final', label: 'Điều gì khiến bạn đưa ra quyết định trên?' },
    dc5c: {
      type: 'multi', required: true, shuffle: true, round: 'final', max: 4,
      label: 'Những thông tin nào ảnh hưởng nhiều nhất đến quyết định của bạn?',
      hint: 'Chọn từ 1 đến tối đa 4 phương án.',
      // pts: điểm Integrated Score (yếu tố gắn với 4 điều cần tính = 1)
      options: [
        { v: 'need', key: 'Study_Need', l: 'Nhu cầu sử dụng thiết bị cho việc học.', pts: 1 },
        { v: 'zero_interest', key: 'Zero_Interest', l: 'Mức lãi suất 0%.', pts: 0 },
        { v: 'budget', key: 'Monthly_Budget', l: 'Ngân sách thực tế còn lại mỗi tháng.', pts: 1 },
        { v: 'own_now', key: 'Own_Now', l: 'Khả năng sở hữu sản phẩm ngay.', pts: 0 },
        { v: 'total', key: 'Total_Payment', l: 'Tổng số tiền phải thanh toán.', pts: 1 },
        { v: 'brand', key: 'Brand_Design', l: 'Thương hiệu và mẫu mã sản phẩm.', pts: 0 },
        { v: 'schedule', key: 'Payment_Schedule', l: 'Thời hạn và lịch thanh toán.', pts: 1 },
        { v: 'split', key: 'Split_Payments', l: 'Số tiền được chia nhỏ thành nhiều kỳ.', pts: 0 }
      ]
    }
  };

  /* Lời nhận xét theo Decision Score (0-4) */
  const RESULTS = {
    4: { title: 'BẠN ĐÃ TÍNH ĐỦ 4 ĐIỀU!', comment: 'Bạn đã thể hiện sự cân nhắc ở cả 4 tình huống. Trước khi đưa ra quyết định mua sắm, hãy tiếp tục duy trì thói quen xem xét nhu cầu, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán.' },
    3: { title: 'CHỈ CÒN MỘT ĐIỀU CẦN TÍNH!', comment: 'Bạn đã thể hiện sự cân nhắc ở phần lớn tình huống. Tuy nhiên, vẫn còn một yếu tố cần chú ý hơn trước khi quyết định mua sắm.' },
    2: { title: 'ĐÃ TÍNH, NHƯNG CHƯA ĐỦ!', comment: 'Bạn đã bắt đầu xem xét một số yếu tố quan trọng, nhưng vẫn còn những điểm cần kiểm tra kỹ hơn trước khi lựa chọn Mua trước trả sau (BNPL).' },
    1: { title: 'CÒN KHÁ NHIỀU ĐIỀU CẦN TÍNH!', comment: 'Một quyết định mua sắm không chỉ dừng lại ở việc có thể sở hữu món đồ ngay lúc này. Hãy dành thêm thời gian để xem xét những yếu tố liên quan.' },
    0: { title: 'KHOAN TING, MÌNH TÍNH LẠI NHÉ!', comment: 'Trước khi quyết định mua, hãy thử nhìn lại nhu cầu, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán của mình.' }
  };

  const EVAL_ITEMS = [
    'Nội dung chiến dịch gần gũi với trải nghiệm và mối quan tâm của Gen Z.',
    'Hình ảnh và cách thể hiện của chiến dịch thu hút sự chú ý của tôi.',
    'Nội dung chiến dịch dễ hiểu và dễ tiếp nhận.',
    'Cách truyền tải thông điệp tạo được sự khác biệt và khiến tôi ghi nhớ.',
    'Chiến dịch truyền tải vấn đề một cách gần gũi, không tạo cảm giác áp đặt.',
    'Nội dung chiến dịch khiến tôi suy nghĩ nhiều hơn về quyết định mua sắm bằng BNPL.'
  ];

  const INT_ITEMS = [
    { key: 'int1', code: 'INT1', l: 'Trong những lần mua sắm tiếp theo, tôi có ý định cân nhắc kỹ trước khi quyết định chi tiêu bằng Mua trước trả sau (BNPL).' },
    { key: 'int2', code: 'INT2', l: 'Trong những lần sử dụng Mua trước trả sau (BNPL) tiếp theo, tôi dự định kiểm tra tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán trước khi quyết định mua.' },
    { key: 'int3', code: 'INT3', l: 'Trong tương lai, tôi có ý định chủ động cân nhắc các yếu tố liên quan trước khi quyết định chi tiêu bằng Mua trước trả sau (BNPL).' }
  ];

  /* ---------- Định nghĩa toàn bộ trường dữ liệu ----------
   * aware: true = chỉ hỏi người đã tiếp cận chiến dịch (Câu 2 = "Đã từng")
   */
  const fields = {
    consent: { type: 'bool', required: true },
    age: {
      type: 'single', required: true, label: 'Bạn thuộc nhóm tuổi nào?',
      options: [{ v: 'under18', l: 'Dưới 18 tuổi' }, { v: '18-24', l: '18-24 tuổi' }, { v: 'over24', l: 'Trên 24 tuổi' }]
    },
    location: {
      type: 'single', required: true, label: 'Bạn hiện đang sinh sống, học tập hoặc làm việc tại TP.HCM không?',
      options: [{ v: 'yes', l: 'Có' }, { v: 'no', l: 'Không' }]
    },
    bnpl: {
      type: 'single', required: true, label: 'Bạn đã từng sử dụng hình thức Mua trước - Trả sau (BNPL) chưa?',
      options: [{ v: 'yes', l: 'Đã từng/Đang sử dụng' }, { v: 'no', l: 'Chưa từng sử dụng' }]
    },
    q1: { type: 'text', label: 'Trong khoảng 2-3 tháng gần đây, bạn có nhớ đã từng bắt gặp chiến dịch truyền thông nào liên quan đến việc sử dụng BNPL không? Nếu có, hãy ghi tên hoặc mô tả những gì bạn nhớ.' },
    q2: { type: 'single', required: true, label: 'Trước khi tham gia khảo sát, bạn đã từng nhìn thấy hoặc nghe đến chiến dịch Con Nhà “Lính”, Tính Rồi Mua chưa?', options: YES_NO_UNSURE },
    q3: { type: 'multi', required: true, aware: true, label: 'Bạn đã biết đến hoặc tiếp cận chiến dịch thông qua những kênh nào?', hint: 'Có thể chọn nhiều phương án.', options: CHANNELS, exclusive: ['dontremember'] },
    q4: { type: 'single', required: true, aware: true, label: 'Kênh nào giúp bạn biết đến chiến dịch lần đầu tiên?', options: CHANNELS },
    q5: { type: 'multi', required: true, aware: true, label: 'Bạn đã từng xem hoặc nghe những nội dung nào thuộc chiến dịch?', hint: 'Có thể chọn nhiều phương án.', options: CONTENT, exclusive: ['dontremember'] },
    q6: { type: 'single', required: true, aware: true, label: 'Nội dung nào để lại ấn tượng hoặc khiến bạn ghi nhớ nhiều nhất?', options: CONTENT.concat([{ v: 'none', key: 'None', l: 'Không có nội dung nào đặc biệt ấn tượng' }]) },
    q7: { type: 'single', numeric: true, required: true, aware: true, label: 'Bạn đánh giá mức độ yêu thích tổng thể đối với chiến dịch như thế nào?', options: scale(['Hoàn toàn không yêu thích', 'Không yêu thích', 'Bình thường', 'Yêu thích', 'Rất yêu thích']) },
    q8: { type: 'grid', required: true, aware: true, label: 'Bạn đánh giá mức độ đồng ý với những nhận định sau:', items: EVAL_ITEMS, options: scale(LIKERT7) },
    q9: { type: 'text', aware: true, label: 'Điều gì ở chiến dịch khiến bạn ấn tượng hoặc ghi nhớ nhất?' },
    q10: { type: 'text', aware: true, label: 'Bạn có nhớ thông điệp hoặc câu tagline chính của chiến dịch không? Nếu có, hãy ghi lại theo trí nhớ của bạn.' },
    q11: { type: 'single', required: true, aware: true, label: 'Bạn đã từng nhìn thấy hoặc nghe đến thông điệp “Sau tiếng TING, bạn đã TÍNH gì chưa” chưa?', options: YES_NO_UNSURE },
    q12: {
      type: 'single', required: true, aware: true, best: 'B',
      label: 'Theo bạn, chiến dịch Con Nhà “Lính”, Tính Rồi Mua muốn truyền tải thông điệp nào sau đây?',
      options: [
        { v: 'A', l: 'Khuyến khích người trẻ ưu tiên tiết kiệm và hạn chế sử dụng Mua trước trả sau (BNPL) trong các hoạt động mua sắm.' },
        { v: 'B', l: 'Khuyến khích người trẻ cân nhắc nhu cầu, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán trước khi quyết định mua.' },
        { v: 'C', l: 'Khuyến khích người trẻ tận dụng các ưu đãi và phương thức thanh toán linh hoạt để tối ưu hóa chi tiêu.' },
        { v: 'D', l: 'Khuyến khích người trẻ xây dựng thói quen theo dõi và thanh toán đúng hạn các khoản mua trước trả sau.' }
      ]
    },
    q13: {
      type: 'single', numeric: true, required: true, aware: true,
      label: 'Sau khi tiếp cận chiến dịch, bạn nhận thấy thông điệp về việc cân nhắc trước khi sử dụng BNPL có ý nghĩa như thế nào đối với bản thân?',
      // Mã 5 = Rất có ý nghĩa ... 1 = Hoàn toàn không có ý nghĩa
      options: [{ v: 5, l: 'Rất có ý nghĩa' }, { v: 4, l: 'Có ý nghĩa' }, { v: 3, l: 'Bình thường' }, { v: 2, l: 'Ít có ý nghĩa' }, { v: 1, l: 'Hoàn toàn không có ý nghĩa' }]
    },
    wf1: {
      type: 'single', numeric: true, label: 'Bạn đánh giá trải nghiệm Tính Trước Khi Ting như thế nào?',
      options: scale(['Rất không hài lòng', 'Không hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'])
    },
    wf2: { type: 'text', label: 'Bạn có góp ý nào để cải thiện trải nghiệm Tính Trước Khi Ting không?' }
  };
  Object.assign(fields, DC_FIELDS);
  INT_ITEMS.forEach((it) => { fields[it.key] = { type: 'single', numeric: true, required: true, options: scale(LIKERT7), label: it.l }; });

  return {
    TEXT_MAX: 2000,
    fields,
    ROUNDS,
    MAIN_ROUNDS,
    RESULTS,
    EVAL_ITEMS,
    INT_ITEMS,
    CHANNELS,
    CONTENT,
    LIKERT7,
    POSITIVE_INTENTION_MIN: 5, // INT_Mean >= 5: Positive Intention
    STRONG_INTENTION_MIN: 6,   // INT_Mean >= 6: Strong Intention
    KPI: { toolCompletions: 400, fullDecisionCheck: 200 },
    // Từ khóa nhận diện chiến dịch trong câu trả lời mở (Câu 1 - Unaided Awareness, Câu 10 - Message Recall)
    CAMPAIGN_KEYWORDS: ['con nhà lính', 'con nha linh', 'tính rồi mua', 'tinh roi mua', 'tính trước khi ting', 'tinh truoc khi ting', 'tính tịch tình ting', 'tinh tich tinh ting', 'lính'],
    MESSAGE_KEYWORDS: ['ting'],
    LINKS: {
      fanpage: '' // Dán link Fanpage chiến dịch vào đây, ví dụ 'https://www.facebook.com/...'
    },
    texts: {
      title: 'TÍNH TRƯỚC KHI TING',
      tagline: 'Trước khi TING, bạn đã TÍNH chưa?',
      // Nhân vật xuất hiện ở màn giới thiệu (theo thứ tự trái → phải; nhân vật ở giữa to nhất)
      cast: ['em-ut', 'chi-ca', 'chi-tu', 'chi-ba', 'em-trai'],
      // Nhân vật dẫn đường + lời thoại ở đầu từng màn (xóa dòng nào thì màn đó không có nhân vật)
      guides: {
        privacy: { c: 'chi-ba', say: 'Thông tin của bạn được giữ kín nha!' },
        screening: { c: 'em-trai', say: 'Làm quen chút nè!' },
        campaign_awareness: { c: 'chi-ca', say: 'Bạn gặp tụi mình chưa ta?' },
        campaign_channels: { c: 'em-ut', say: 'Thấy tụi mình ở đâu vậy?' },
        campaign_content: { c: 'chi-tu', say: 'Nội dung nào bạn nhớ nhất?' },
        campaign_eval: { c: 'chi-ba-can', say: 'Chấm điểm giúp tụi mình nha!' },
        campaign_recall: { c: 'em-trai-nhay', say: 'Còn nhớ gì không nè?' },
        intention: { c: 'chi-ca', say: 'Lần sau mua sắm thì sao ta?' },
        campaign_message: { c: 'chi-ca-lich', say: 'Sắp xong rồi đó!' }
      },
      intro: [
        'Mua trước, trả sau giúp bạn linh hoạt hơn trong chi tiêu, nhưng trước khi quyết định mua, bạn đã thực sự cân nhắc những gì?',
        'Hãy dành khoảng 7-10 phút để tham gia hành trình Tính Trước Khi Ting và thử xem bạn sẽ đưa ra lựa chọn như thế nào nhé!'
      ],
      privacy: 'Thông tin bạn cung cấp được sử dụng cho mục đích khảo sát và đánh giá hiệu quả chiến dịch ‘Con Nhà “Lính”, Tính Rồi Mua’. Khảo sát không yêu cầu cung cấp thông tin nhận dạng cá nhân. Dữ liệu sẽ được tổng hợp và phân tích phục vụ mục đích nghiên cứu của dự án.',
      consent: 'Tôi đã đọc và đồng ý tham gia khảo sát.',
      ineligibleTitle: 'Cảm ơn bạn đã quan tâm!',
      ineligible: 'Khảo sát này dành cho bạn trẻ từ 18-24 tuổi, đang sinh sống, học tập hoặc làm việc tại TP.HCM và đã từng hoặc đang sử dụng BNPL. Rất tiếc bạn chưa thuộc nhóm đối tượng của khảo sát lần này. Chúc bạn luôn chi tiêu thông thái!',
      dcIntro: 'Bạn sắp trải qua một số tình huống mua sắm thường gặp trong cuộc sống. Hãy tưởng tượng mình đang thực sự ở trong những tình huống đó và lựa chọn phương án gần nhất với cách bạn sẽ đưa ra quyết định.',
      dcRules: [
        'Mỗi Round là một tình huống, hãy đọc kỹ thông tin trước khi chọn.',
        'Khi đã sang Round tiếp theo, bạn không thể quay lại sửa lựa chọn.',
        'Kết quả sẽ được hiển thị sau khi bạn hoàn thành toàn bộ khảo sát.'
      ],
      intTitle: 'CÒN NHỮNG LẦN MUA SẮM TIẾP THEO?',
      intIntro: 'Hãy cho biết mức độ đồng ý của bạn với những nhận định dưới đây dựa trên suy nghĩ và dự định thực tế của bản thân. Không có câu trả lời đúng hay sai.',
      resultTitle: 'BẠN ĐÃ TÍNH NHỮNG GÌ TRƯỚC KHI TING?',
      statusOk: 'Đã ưu tiên cân nhắc',
      statusMore: 'Có thể cân nhắc thêm',
      closingTitle: 'TÍNH ĐỦ RỒI HẴNG TING!',
      closing: 'Không phải không mua, mà là tính rồi mới mua.',
      slogan: 'TÍNH TỊCH TÌNH TING - MUA GÌ CŨNG TÍNH!',
      scoreNote: 'Kết quả phản ánh lựa chọn của bạn trong các tình huống giả định, không phải đánh giá hành vi thực tế.',
      doneTitle: 'Cảm ơn bạn đã tham gia!',
      done: 'Câu trả lời của bạn đã được ghi nhận. Lần tới trước khi TING, nhớ TÍNH đủ 4 điều nhé!',
      shareText: 'Trước khi TING, bạn đã TÍNH chưa? Thử hành trình Tính Trước Khi Ting nhé!'
    }
  };
});
